import { eq } from "drizzle-orm"
import sharp from "sharp"
import type { z } from "zod"
import { db } from "../db/index.ts"
import { aiCalls } from "../db/schema.ts"
import { anthropic } from "./anthropic.ts"
import { codex } from "./codex.ts"
import { compatible, openai } from "./openai.ts"
import {
  activeCleaner,
  activeProvider,
  providerById,
  usageToday,
} from "./settings.ts"
import {
  AiError,
  type AiErrorCode,
  type AiReply,
  type AiRequest,
  type ModelList,
  type Provider,
  type ProviderId,
} from "./types.ts"

/** Answers instantly without a network, for tests and trying the app out. */
const fake: Provider = {
  ask: async (_connection, request) => ({
    json: JSON.stringify(request.fake()),
    refused: false,
    tokens: { input: 0, output: 0 },
  }),
  models: async () => ({ chat: ["pretend"], image: ["pretend"] }),
  // Cuts an oval out of the photo, so it is plain to see that it worked.
  async clean(_connection, { jpegs: [jpeg] }) {
    const { width, height } = await sharp(jpeg).metadata()
    const oval = `<svg width="${width}" height="${height}"><ellipse cx="50%" cy="50%" rx="48%" ry="48%"/></svg>`
    const image = await sharp(jpeg)
      .composite([{ input: Buffer.from(oval), blend: "dest-in" }])
      .png()
      .toBuffer()
    return { image, tokens: { input: 0, output: 0 } }
  },
}

const providers: Record<ProviderId, Provider> = {
  anthropic,
  openai,
  compatible,
  codex,
  fake,
}

type Active = ReturnType<typeof providerById>

/** Adds the provider's code, once it has everything it needs. */
function connect<T extends Active>(active: T) {
  const ready =
    active.id === "fake" ||
    (active.id === "compatible" ? active.baseUrl : active.apiKey)
  if (!ready) throw new AiError("setup")
  return { ...active, provider: providers[active.id] }
}

const BY_STATUS: Record<number, AiErrorCode> = {
  401: "badKey",
  403: "badKey",
  404: "badModel",
  402: "busy",
  408: "busy",
  429: "busy",
}

/** Both SDKs put the HTTP status on their errors, or none if unreachable. */
function translate(error: unknown): AiError {
  if (error instanceof AiError) return error
  const { status, code: reason } = error as { status?: number; code?: string }
  const message = error instanceof Error ? error.message : String(error)
  console.error(`AI call failed (${status ?? "no response"}): ${message}`)
  if (`${reason} ${message}`.includes("moderation_blocked")) {
    return new AiError("refused", { cause: error })
  }
  const code = status && status >= 500 ? "busy" : BY_STATUS[status ?? 0]
  return new AiError(code ?? "failed", { cause: error })
}

/** Lists the models the saved key can use, which also proves the key works. */
export async function listModels(
  id: ProviderId
): Promise<ModelList | { error: AiErrorCode }> {
  try {
    const { provider, ...connection } = connect(providerById(id))
    return await provider.models(connection)
  } catch (error) {
    return { error: translate(error).code }
  }
}

/** Tries the active provider, and the one that cleans up photos if another. */
export async function checkConnection(): Promise<
  { models: ModelList } | { error: AiErrorCode; cleanUp?: true }
> {
  const { id } = activeProvider()
  const models = await listModels(id)
  if ("error" in models) return models
  const cleaner = activeCleaner()
  if (cleaner && cleaner.id !== id) {
    const tried = await listModels(cleaner.id)
    if ("error" in tried) return { ...tried, cleanUp: true }
  }
  return { models }
}

/** Makes one call: counts it toward the daily limit and logs its tokens. */
async function counted<T extends { tokens: { input: number; output: number } }>(
  {
    dailyLimit,
    ...entry
  }: typeof aiCalls.$inferInsert & { dailyLimit: number },
  call: () => Promise<T>,
  signal?: AbortSignal
) {
  signal?.throwIfAborted()
  // Counted before the call, so calls running side by side cannot exceed it.
  if (usageToday().calls >= dailyLimit) throw new AiError("limit")
  const { id } = db()
    .insert(aiCalls)
    .values(entry)
    .returning({ id: aiCalls.id })
    .get()

  const started = Date.now()
  let reply: T
  try {
    reply = await call()
  } catch (error) {
    signal?.throwIfAborted() // Stopped on purpose, so not worth a log line.
    throw translate(error)
  }
  const { input, output } = reply.tokens
  db()
    .update(aiCalls)
    .set({ inputTokens: input, outputTokens: output })
    .where(eq(aiCalls.id, id))
    .run()
  console.log(
    `AI ${entry.task}: ${entry.provider} ${entry.model}, ${input} tokens in, ${output} out, ${Date.now() - started} ms`
  )
  return reply
}

/** Has a picture made out of photos, returned as it came. Never retries. */
export async function editPhoto(
  userId: string,
  jpegs: Buffer[],
  prompt: string,
  task: "clean" | "dress" = "clean"
) {
  const cleaner = activeCleaner()
  if (!cleaner) throw new AiError("setup")
  const { id, provider, dailyLimit, imageModel, ...connection } =
    connect(cleaner)
  const { image } = await counted(
    { userId, task, provider: id, model: imageModel, dailyLimit },
    () => provider.clean!(connection, { model: imageModel, prompt, jpegs })
  )
  return image
}

function parse<T>(reply: AiReply, schema: z.ZodType<T>) {
  if (!reply.json) return null
  try {
    return schema.safeParse(JSON.parse(reply.json)).data ?? null
  } catch {
    return null
  }
}

/**
 * Asks the active provider and returns a checked answer. An unusable answer is
 * asked for once more, saying what was wrong with it if known. Every try counts toward the daily limit. When stopped
 * by the signal, it throws the signal's reason instead of an AiError.
 */
export async function ask<T>({
  userId,
  task,
  schema,
  isValid,
  ...request
}: Omit<AiRequest, "model" | "schema" | "fake"> & {
  userId: string
  task: "describe" | "read" | "outfit" | "learn"
  schema: z.ZodType<T>
  /** Checks a schema cannot express, such as whether each id exists. Returns
   * true, or else what is wrong when that helps the AI do better. */
  isValid: (answer: T) => boolean | string
  fake: () => T
}): Promise<T> {
  const { id, provider, dailyLimit, ...connection } = connect(activeProvider())
  const model =
    task === "describe" ? connection.describeModel : connection.outfitModel
  if (!model) throw new AiError("setup")

  let { content } = request
  for (let attempt = 1; attempt <= 2; attempt++) {
    const reply = await counted(
      { userId, task, provider: id, model, dailyLimit },
      () => provider.ask(connection, { ...request, content, model, schema }),
      request.signal
    )
    if (reply.refused) throw new AiError("refused")
    const answer = parse(reply, schema)
    const verdict = answer ? isValid(answer) : false
    if (answer && verdict === true) return answer
    console.error(
      `AI ${task}: unusable answer, try ${attempt} of 2: ${verdict || "not in the expected form"}`
    )
    if (verdict) {
      const text = `You answered this before, and the answer could not be used: ${verdict} Answer again in full without that mistake.`
      content = [...request.content, { text }]
    }
  }
  throw new AiError("invalid")
}
