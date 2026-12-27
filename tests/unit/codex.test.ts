import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

const AUTH = "https://auth.openai.com"
const CODEX = "https://chatgpt.com/backend-api/codex"

/** A token that expires in this many seconds. */
const token = (name: string, seconds = 3600) =>
  `head.${Buffer.from(
    JSON.stringify({
      name,
      exp: Math.floor(Date.now() / 1000) + seconds,
      "https://api.openai.com/auth.chatgpt_account_id": "account-1",
    })
  ).toString("base64url")}.sign`

type Call = { url: string; headers: Headers; body: string }
let calls: Call[]
let routes: Record<string, (call: Call) => Response | Promise<Response>>
let logged: string[]

const json = (body: unknown, status = 200) => Response.json(body, { status })
const callsTo = (url: string) => calls.filter((c) => c.url.startsWith(url))

/** Sends the text in chunks of 7 bytes, so events and letters get split. */
const stream = (...events: object[]) => {
  const bytes = new TextEncoder().encode(
    events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join("")
  )
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) {
          controller.enqueue(bytes.slice(i, i + 7))
        }
        controller.close()
      },
    })
  )
}
const delta = (text: string) => ({
  type: "response.output_text.delta",
  delta: text,
})
const completed = {
  type: "response.completed",
  response: { usage: { input_tokens: 90, output_tokens: 8 } },
}

async function load() {
  const { runMigrations } = await import("../../lib/db/migrate")
  runMigrations()
  const { db } = await import("../../lib/db")
  const { users, aiProviders } = await import("../../lib/db/schema")
  db().insert(users).values({ id: "ana", name: "ana", passwordHash: "x" }).run()
  return {
    stored: () => JSON.stringify(db().select().from(aiProviders).all()),
    ...(await import("../../lib/ai/codex-auth")),
    ...(await import("../../lib/ai/settings")),
    ...(await import("../../lib/ai")),
  }
}
let app: Awaited<ReturnType<typeof load>>

const signedInWith = (accessToken: string, refreshToken = "refresh-1") =>
  app.saveKey("codex", JSON.stringify({ accessToken, refreshToken }))

const ask = () =>
  app.ask({
    userId: "ana",
    task: "describe",
    system: "Be brief.",
    content: [{ text: "Photo 1" }, { jpeg: Buffer.from("jpeg") }],
    schema: z.object({ name: z.string() }),
    isValid: () => true,
    fake: () => ({ name: "" }),
  })

beforeEach(async () => {
  vi.resetModules()
  delete (globalThis as { __db?: unknown }).__db
  delete (globalThis as { __codex?: unknown }).__codex
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "wear-codex-"))
  calls = []
  logged = []
  routes = {
    "https://releases.openai.com/": () => json({ tag_name: "rust-v1.2.3" }),
    [`${CODEX}/models`]: () =>
      json({
        models: [
          { slug: "gpt-5-mini", visibility: "list", priority: 2 },
          {
            slug: "gpt-9",
            visibility: "list",
            priority: 1,
            supported_reasoning_levels: [{ effort: "low" }],
          },
          { slug: "gpt-8", visibility: "hide", priority: 0 },
          {
            slug: "gpt-7",
            visibility: "list",
            input_modalities: ["text"],
          },
          { slug: "internal-thing", visibility: "list", priority: 0 },
        ],
      }),
    [`${CODEX}/responses`]: () => stream(delta('{"name":"Été"}'), completed),
  }
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    const call = {
      url: String(url),
      headers: new Headers(init.headers),
      body: String(init.body ?? ""),
    }
    calls.push(call)
    const route = Object.keys(routes).find((r) => call.url.startsWith(r))
    if (!route) throw new Error(`Unexpected call to ${call.url}`)
    return routes[route](call)
  })
  for (const method of ["log", "error"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      logged.push(args.join(" "))
    })
  }
  app = await load()
  app.saveSettings({
    provider: "codex",
    dailyLimit: 100,
    apiKey: "",
    forgetKey: false,
    baseUrl: "",
    describeModel: "gpt-9",
    outfitModel: "gpt-9",
    cleanUp: "off" as const,
    imageModel: "",
    cleanUpKey: "",
  })
})
afterEach(() => vi.restoreAllMocks())

describe("signing in with ChatGPT", () => {
  it("waits for approval, then stores the sign-in encrypted", async () => {
    let approved = false
    const access = token("first")
    routes[`${AUTH}/api/accounts/deviceauth/usercode`] = () =>
      json({ user_code: "ABCD-1234", device_auth_id: "dev", interval: "5" })
    routes[`${AUTH}/api/accounts/deviceauth/token`] = () =>
      approved
        ? json({ authorization_code: "code-1", code_verifier: "verifier-1" })
        : json({}, 403)
    routes[`${AUTH}/oauth/token`] = () =>
      json({ access_token: access, refresh_token: "refresh-1" })

    expect(await app.checkSignIn()).toBe("expired")
    expect(await app.startSignIn()).toEqual({
      url: `${AUTH}/codex/device`,
      code: "ABCD-1234",
      intervalMs: 5000,
    })
    expect(await app.checkSignIn()).toBe("waiting")
    approved = true
    expect(await app.checkSignIn()).toBe("done")

    const exchange = new URLSearchParams(callsTo(`${AUTH}/oauth`)[0].body)
    expect(exchange.get("grant_type")).toBe("authorization_code")
    expect(exchange.get("code")).toBe("code-1")
    expect(exchange.get("code_verifier")).toBe("verifier-1")

    expect(await app.accessToken()).toBe(access)
    for (const shown of [app.stored(), JSON.stringify(app.settingsView())]) {
      expect(shown).not.toContain(access)
      expect(shown).not.toContain("refresh-1")
    }
  })

  it("gives up on a code after 15 minutes", async () => {
    routes[`${AUTH}/api/accounts/deviceauth/usercode`] = () =>
      json({ user_code: "ABCD-1234", device_auth_id: "dev", interval: "5" })
    await app.startSignIn()
    const later = Date.now() + 16 * 60_000
    vi.spyOn(Date, "now").mockReturnValue(later)
    expect(await app.checkSignIn()).toBe("expired")
  })
})

describe("keeping the sign-in fresh", () => {
  it("refreshes once for calls made together, and keeps the new tokens", async () => {
    signedInWith(token("old", 60))
    const fresh = token("fresh")
    routes[`${AUTH}/oauth/token`] = () =>
      json({ access_token: fresh, refresh_token: "refresh-2" })
    expect(await Promise.all([app.accessToken(), app.accessToken()])).toEqual([
      fresh,
      fresh,
    ])
    expect(callsTo(`${AUTH}/oauth`)).toHaveLength(1)

    // The next refresh uses the replaced refresh token.
    await app.accessToken(fresh)
    const second = new URLSearchParams(callsTo(`${AUTH}/oauth`)[1].body)
    expect(second.get("refresh_token")).toBe("refresh-2")
  })

  it("refreshes and tries once more when the service says no", async () => {
    const old = token("old")
    const fresh = token("fresh")
    signedInWith(old)
    routes[`${AUTH}/oauth/token`] = () => json({ access_token: fresh })
    const models = routes[`${CODEX}/models`]
    routes[`${CODEX}/models`] = (call) =>
      call.headers.get("authorization") === `Bearer ${fresh}`
        ? models(call)
        : json({}, 401)
    expect(await ask()).toEqual({ name: "Été" })
    // No replacement was sent, so the refresh token is still the first one.
    expect(JSON.parse(app.savedKey("codex")!)).toEqual({
      accessToken: fresh,
      refreshToken: "refresh-1",
    })
  })

  it("asks to sign in again when refreshing is refused", async () => {
    signedInWith(token("old", -10))
    routes[`${AUTH}/oauth/token`] = () => json({}, 400)
    await expect(ask()).rejects.toMatchObject({ code: "signIn" })

    routes[`${AUTH}/oauth/token`] = () => json({}, 429)
    await expect(ask()).rejects.toMatchObject({ code: "busy" })
  })

  it("does not undo a sign-out that happens during a refresh", async () => {
    signedInWith(token("old", -10))
    routes[`${AUTH}/oauth/token`] = () => {
      app.saveSettings({
        provider: "codex",
        dailyLimit: 100,
        apiKey: "",
        forgetKey: true,
        baseUrl: "",
        describeModel: "",
        outfitModel: "",
        cleanUp: "off" as const,
        imageModel: "",
        cleanUpKey: "",
      })
      return json({ access_token: token("fresh") })
    }
    await expect(app.accessToken()).rejects.toMatchObject({ code: "setup" })
    expect(app.savedKey("codex")).toBeNull()
  })
})

describe("asking Codex", () => {
  beforeEach(() => signedInWith(token("good")))

  it("lists only usable models, best first", async () => {
    expect(await app.checkConnection()).toEqual({
      models: { chat: ["gpt-9", "gpt-5-mini"], image: null },
    })
    expect(callsTo(`${CODEX}/models`)[0].url).toContain("client_version=1.2.3")
  })

  it("streams an answer and counts its tokens", async () => {
    expect(await ask()).toEqual({ name: "Été" })
    const { headers, body } = callsTo(`${CODEX}/responses`)[0]
    expect(headers.get("accept")).toBe("text/event-stream")
    expect(headers.get("chatgpt-account-id")).toBe("account-1")
    const sent = JSON.parse(body)
    expect(sent).toMatchObject({
      model: "gpt-9",
      stream: true,
      store: false,
      reasoning: { effort: "low" },
    })
    expect(sent.instructions).toContain("Be brief.")
    expect(sent.instructions).toContain("JSON Schema")
    expect(sent.input[0].content).toMatchObject([
      { type: "input_text", text: "Photo 1" },
      { type: "input_image", image_url: "data:image/jpeg;base64,anBlZw==" },
    ])
    expect(app.usageToday()).toMatchObject({
      inputTokens: 90,
      outputTokens: 8,
    })
  })

  it("does not trust an answer that was cut off", async () => {
    routes[`${CODEX}/responses`] = () => stream(delta('{"name":"Half"}'))
    await expect(ask()).rejects.toMatchObject({ code: "invalid" })
    expect(callsTo(`${CODEX}/responses`)).toHaveLength(2)
  })

  it("explains failures without using another provider", async () => {
    routes[`${CODEX}/responses`] = () =>
      stream({
        type: "response.failed",
        response: { error: { code: "usage_limit_reached", message: "full" } },
      })
    await expect(ask()).rejects.toMatchObject({ code: "busy" })

    app.saveSettings({
      provider: "codex",
      dailyLimit: 100,
      apiKey: "",
      forgetKey: false,
      baseUrl: "",
      describeModel: "gpt-gone",
      outfitModel: "",
      cleanUp: "off" as const,
      imageModel: "",
      cleanUpKey: "",
    })
    await expect(ask()).rejects.toMatchObject({ code: "badModel" })
    expect(calls.every((c) => !c.url.includes("api.openai.com"))).toBe(true)
  })

  it("never logs a token", async () => {
    await ask()
    routes[`${CODEX}/responses`] = () => json({}, 403)
    routes[`${AUTH}/oauth/token`] = () => json({}, 400)
    await expect(ask()).rejects.toMatchObject({ code: "signIn" })
    expect(logged.join("\n")).not.toMatch(/head\.|refresh-1|Bearer/)
  })
})
