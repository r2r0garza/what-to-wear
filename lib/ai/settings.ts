import { eq, gte, sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "../db/index.ts"
import { aiCalls, aiProviders, aiSettings } from "../db/schema.ts"
import { decrypt, encrypt } from "../secret-box.ts"
import {
  CLEANERS,
  PROVIDERS,
  type CleanerId,
  type ProviderId,
} from "./types.ts"

const DEFAULTS = {
  provider: "anthropic" as ProviderId,
  dailyLimit: 100,
  cleanUp: "off" as CleanerId,
}

const DEFAULT_MODELS: Record<ProviderId, string> = {
  anthropic: "claude-sonnet-5-6",
  openai: "",
  compatible: "",
  codex: "",
  fake: "pretend",
}

const DEFAULT_IMAGE_MODELS: Partial<Record<ProviderId, string>> = {
  openai: "gpt-image-2.6-flare",
  codex: "gpt-image-2", // what the Codex command line itself uses
  fake: "pretend",
}

const row = () => db().select().from(aiSettings).get() ?? DEFAULTS

const savedRow = (id: ProviderId) =>
  db().select().from(aiProviders).where(eq(aiProviders.id, id)).get()

/** The saved key, or for Codex the sign-in. Only for use on the server. */
export function savedKey(id: ProviderId) {
  const box = savedRow(id)?.encryptedKey
  return box ? decrypt(box) : null
}

export function saveKey(id: ProviderId, key: string) {
  const encryptedKey = encrypt(key)
  db()
    .insert(aiProviders)
    .values({ id, encryptedKey })
    .onConflictDoUpdate({ target: aiProviders.id, set: { encryptedKey } })
    .run()
}

function providerRow(id: ProviderId) {
  const saved = savedRow(id)
  return {
    apiKey: savedKey(id) ?? "",
    baseUrl: saved?.baseUrl ?? "",
    describeModel: saved?.describeModel || DEFAULT_MODELS[id],
    outfitModel: saved?.outfitModel || DEFAULT_MODELS[id],
    imageModel: saved?.imageModel || (DEFAULT_IMAGE_MODELS[id] ?? ""),
  }
}

/** One provider with its key. Only for making calls on the server. */
export const providerById = (id: ProviderId) => ({
  id,
  dailyLimit: row().dailyLimit,
  ...providerRow(id),
})

/** The active provider with its key. Only for making calls on the server. */
export function activeProvider() {
  return providerById(row().provider)
}

/** The provider that cleans up photos, or null when that is turned off. */
export function activeCleaner() {
  const { cleanUp } = row()
  return cleanUp === "off" ? null : { ...providerById(cleanUp), id: cleanUp }
}

/** What the settings page may see: whether a key is saved, never the key. */
export function settingsView() {
  const { provider, dailyLimit, cleanUp } = row()
  const providers = PROVIDERS.map((id) => {
    const { apiKey, ...rest } = providerRow(id)
    return { id, hasKey: !!apiKey, ...rest }
  })
  return { provider, dailyLimit, cleanUp, providers, today: usageToday() }
}

export type SettingsView = ReturnType<typeof settingsView>

const model = z.string().trim().max(200)

export const settingsEdit = z.object({
  provider: z.enum(PROVIDERS),
  dailyLimit: z.coerce.number().int().min(1).max(10_000),
  /** Empty keeps the saved key. */
  apiKey: z.string().trim().max(1000),
  forgetKey: z.boolean(),
  baseUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(500)]),
  describeModel: model,
  outfitModel: model,
  cleanUp: z.enum(CLEANERS),
  imageModel: model,
  /** For a cleaner other than the provider above. Empty keeps the saved key. */
  cleanUpKey: z.string().trim().max(1000),
})

export function saveSettings(edit: z.infer<typeof settingsEdit>) {
  const {
    provider,
    dailyLimit,
    apiKey,
    forgetKey,
    cleanUp,
    imageModel,
    cleanUpKey,
    ...rest
  } = edit
  const key = apiKey
    ? { encryptedKey: encrypt(apiKey) }
    : forgetKey
      ? { encryptedKey: null }
      : {}
  db().transaction((tx) => {
    tx.insert(aiSettings)
      .values({ id: 1, provider, dailyLimit, cleanUp })
      .onConflictDoUpdate({
        target: aiSettings.id,
        set: { provider, dailyLimit, cleanUp },
      })
      .run()
    tx.insert(aiProviders)
      .values({ id: provider, ...rest, ...key })
      .onConflictDoUpdate({
        target: aiProviders.id,
        set: { ...rest, ...key },
      })
      .run()
    if (cleanUp === "off") return
    const cleaner = {
      imageModel,
      ...(cleanUpKey && { encryptedKey: encrypt(cleanUpKey) }),
    }
    tx.insert(aiProviders)
      .values({ id: cleanUp, ...cleaner })
      .onConflictDoUpdate({ target: aiProviders.id, set: cleaner })
      .run()
  })
}

/** Calls and tokens since midnight, in the server's time zone. */
export function usageToday() {
  const midnight = new Date()
  midnight.setHours(0, 0, 0, 0)
  return db()
    .select({
      calls: sql<number>`count(*)`,
      inputTokens: sql<number>`coalesce(sum(${aiCalls.inputTokens}), 0)`,
      outputTokens: sql<number>`coalesce(sum(${aiCalls.outputTokens}), 0)`,
    })
    .from(aiCalls)
    .where(gte(aiCalls.createdAt, midnight))
    .get()!
}
