import type { z } from "zod"

export const PROVIDERS = [
  "anthropic",
  "openai",
  "compatible",
  "codex",
  "fake",
] as const
export type ProviderId = (typeof PROVIDERS)[number]

/** Who can clean up photos. Not every provider can edit pictures. */
export const CLEANERS = ["off", "codex", "openai", "fake"] as const
export type CleanerId = (typeof CLEANERS)[number]

export const AI_ERRORS = [
  "setup", // no key, model or address yet
  "badKey",
  "signIn", // the ChatGPT sign-in ended
  "badModel",
  "limit", // our own daily limit
  "busy", // rate limited, overloaded, out of credit or too slow
  "refused",
  "invalid", // answered, but not with something usable
  "failed",
] as const
export type AiErrorCode = (typeof AI_ERRORS)[number]

export class AiError extends Error {
  code: AiErrorCode
  constructor(code: AiErrorCode, options?: ErrorOptions) {
    super(`AI error: ${code}`, options)
    this.code = code
  }
}

export type Connection = { apiKey: string; baseUrl: string }

export type AiRequest = {
  model: string
  system: string
  content: ({ text: string } | { jpeg: Buffer })[]
  schema: z.ZodType
  signal?: AbortSignal
  /** What the pretend provider answers. */
  fake: () => unknown
}

export type AiReply = {
  /** The JSON answer, not yet checked. Null when the model stopped early. */
  json: string | null
  refused: boolean
  tokens: { input: number; output: number }
}

export type CleanRequest = { model: string; prompt: string; jpegs: Buffer[] }

export type CleanReply = {
  /** The edited picture, not yet checked. */
  image: Buffer
  tokens: { input: number; output: number }
}

/** What a provider offers right now. */
export type ModelList = {
  /** Models that can read text and, as far as we can tell, see pictures. */
  chat: string[]
  /** Models that can edit photos, or null when the provider doesn't say. */
  image: string[] | null
}

export type Provider = {
  ask(connection: Connection, request: AiRequest): Promise<AiReply>
  models(connection: Connection): Promise<ModelList>
  /** Makes one picture out of photos, for the providers that can. */
  clean?(connection: Connection, request: CleanRequest): Promise<CleanReply>
}
