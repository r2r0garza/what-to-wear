import { z } from "zod"
import { savedKey, saveKey } from "./settings.ts"
import { AiError } from "./types.ts"

// Signs in to a ChatGPT plan the way the Codex command line does. Never log
// anything from this file: every value in it is a credential.

const ISSUER = "https://auth.openai.com"
const TOKEN_URL = `${ISSUER}/oauth/token`
const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"
const SIGN_IN_MS = 15 * 60_000
const REFRESH_EARLY_MS = 120_000

const credentials = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string(),
})
type Credentials = z.infer<typeof credentials>

const tokenReply = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
})

type SignIn = { deviceAuthId: string; userCode: string; expiresAt: number }

// On globalThis because Next.js may load this file once per kind of route.
const shared = globalThis as {
  __codex?: { signIn?: SignIn; refresh?: Promise<string> }
}
const state = (shared.__codex ??= {})

function current(): Credentials {
  const saved = savedKey("codex")
  if (!saved) throw new AiError("setup")
  try {
    return credentials.parse(JSON.parse(saved))
  } catch {
    throw new AiError("signIn")
  }
}

export function tokenClaims(token: string): Record<string, unknown> {
  try {
    const payload = token.split(".")[1]
    return JSON.parse(Buffer.from(payload, "base64url").toString()) ?? {}
  } catch {
    return {}
  }
}

const isExpiring = (token: string) => {
  const { exp } = tokenClaims(token)
  return typeof exp === "number" && exp * 1000 <= Date.now() + REFRESH_EARLY_MS
}

const post = (url: string, body: URLSearchParams | object) =>
  fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type":
        body instanceof URLSearchParams
          ? "application/x-www-form-urlencoded"
          : "application/json",
    },
    body: body instanceof URLSearchParams ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })

async function refresh() {
  const before = savedKey("codex")
  const { refreshToken } = current()
  if (!refreshToken) throw new AiError("signIn")
  const response = await post(
    TOKEN_URL,
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: CLIENT_ID,
    })
  )
  if (response.status === 429 || response.status >= 500) {
    throw new AiError("busy")
  }
  if (!response.ok) throw new AiError("signIn")
  const reply = tokenReply.parse(await response.json())
  // Someone may have signed out, or in again, while this was on its way.
  if (savedKey("codex") !== before) return current().accessToken
  store({ refresh_token: refreshToken, ...reply })
  return reply.access_token
}

const store = (reply: z.infer<typeof tokenReply>) =>
  saveKey(
    "codex",
    JSON.stringify({
      accessToken: reply.access_token,
      refreshToken: reply.refresh_token ?? "",
    } satisfies Credentials)
  )

/**
 * The newest access token, refreshed when it is about to expire or is the one
 * just rejected. A refresh token works once, so calls share a single refresh.
 */
export async function accessToken(rejected?: string) {
  const { accessToken } = current()
  if (accessToken !== rejected && !isExpiring(accessToken)) return accessToken
  state.refresh ??= refresh().finally(() => (state.refresh = undefined))
  return state.refresh
}

/** Asks for a code to type in on OpenAI's site. */
export async function startSignIn() {
  const response = await post(`${ISSUER}/api/accounts/deviceauth/usercode`, {
    client_id: CLIENT_ID,
  })
  if (!response.ok) {
    throw new Error(`Sign-in could not start (${response.status})`)
  }
  const reply = z
    .object({
      user_code: z.string().min(1),
      device_auth_id: z.string().min(1),
      interval: z.coerce.number().catch(5),
    })
    .parse(await response.json())
  state.signIn = {
    deviceAuthId: reply.device_auth_id,
    userCode: reply.user_code,
    expiresAt: Date.now() + SIGN_IN_MS,
  }
  return {
    url: `${ISSUER}/codex/device`,
    code: reply.user_code,
    intervalMs: Math.max(1, reply.interval) * 1000,
  }
}

/** Checks once whether the code was approved, and if so saves the sign-in. */
export async function checkSignIn(): Promise<"waiting" | "done" | "expired"> {
  const { signIn } = state
  if (!signIn || Date.now() > signIn.expiresAt) return "expired"

  const poll = await post(`${ISSUER}/api/accounts/deviceauth/token`, {
    device_auth_id: signIn.deviceAuthId,
    user_code: signIn.userCode,
  })
  // How OpenAI says "not approved yet".
  if (poll.status === 403 || poll.status === 404) return "waiting"
  if (!poll.ok) throw new Error(`Sign-in check failed (${poll.status})`)
  const approval = z
    .object({
      authorization_code: z.string().min(1),
      code_verifier: z.string().min(1),
    })
    .parse(await poll.json())

  state.signIn = undefined
  const response = await post(
    TOKEN_URL,
    new URLSearchParams({
      grant_type: "authorization_code",
      code: approval.authorization_code,
      redirect_uri: `${ISSUER}/deviceauth/callback`,
      client_id: CLIENT_ID,
      code_verifier: approval.code_verifier,
    })
  )
  if (!response.ok) throw new Error(`Sign-in failed (${response.status})`)
  store(tokenReply.parse(await response.json()))
  return "done"
}
