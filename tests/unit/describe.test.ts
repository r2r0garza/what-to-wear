import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const photo = readFileSync(new URL("../fixtures/sideways.jpg", import.meta.url))

type Sent = {
  url: string
  headers: Headers
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
}
let sent: Sent[]
let answers: (() => Response | Promise<Response>)[]

const item = (n: number, name = `Thing ${n}`) => ({
  photo: n,
  name,
  category: "Tops",
  details: "blue cotton",
  formality: "casual",
  warmth: null,
})
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "x-should-retry": "false" },
  })
const claude = (items: unknown, stop_reason = "end_turn") =>
  json({
    content: [
      { type: "thinking", thinking: "", signature: "x" },
      { type: "text", text: JSON.stringify({ items }) },
    ],
    stop_reason,
    usage: { input_tokens: 1000, output_tokens: 50 },
  })
const chat = (content: string) =>
  json({
    choices: [{ finish_reason: "stop", message: { content } }],
    usage: { prompt_tokens: 700, completion_tokens: 30 },
  })

async function load() {
  const { runMigrations } = await import("../../lib/db/migrate")
  runMigrations()
  const { db } = await import("../../lib/db")
  const { users, aiProviders } = await import("../../lib/db/schema")
  db().insert(users).values({ id: "ana", name: "ana", passwordHash: "x" }).run()
  return {
    db,
    aiProviders,
    ...(await import("../../lib/pieces")),
    ...(await import("../../lib/describe")),
    ...(await import("../../lib/ai/settings")),
    ...(await import("../../lib/ai")),
  }
}
let app: Awaited<ReturnType<typeof load>>

const settings = {
  provider: "anthropic" as const,
  dailyLimit: 100,
  apiKey: "sk-test-key",
  forgetKey: false,
  baseUrl: "",
  describeModel: "",
  outfitModel: "",
  cleanUp: "off" as const,
  imageModel: "",
  cleanUpKey: "",
}

beforeEach(async () => {
  delete (globalThis as { __db?: unknown }).__db
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "wear-ai-"))
  sent = []
  answers = []
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit) => {
    sent.push({
      url: String(url),
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(String(init.body)) : null,
    })
    const answer = answers.shift()
    if (!answer) throw new Error("Unexpected call")
    return answer()
  })
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  app = await load()
})
afterEach(() => vi.restoreAllMocks())

const states = () => app.listPieces("ana").map((p) => p.describeStatus)

describe("describing photos", () => {
  it("sends one batch to Claude and fills in every piece", async () => {
    app.saveSettings(settings)
    const first = await app.addPiece("ana", photo)
    const second = await app.addPiece("ana", photo)
    answers = [() => claude([item(1, "Blue shirt"), item(2)])]
    await app.describePending("ana")

    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe("https://api.anthropic.com/v1/messages")
    expect(sent[0].headers.get("authorization")).toBe("Bearer sk-test-key")
    const { model, output_config, messages } = sent[0].body
    expect(model).toBe("claude-sonnet-5-6")
    expect(output_config.format.type).toBe("json_schema")
    expect(
      messages[0].content.filter((c: { type: string }) => c.type === "image")
    ).toHaveLength(2)

    const pieces = app.listPieces("ana")
    expect(pieces.find((p) => p.id === first)).toMatchObject({
      name: "Blue shirt",
      details: "blue cotton",
      describeStatus: "done",
    })
    expect(pieces.find((p) => p.id === second)?.name).toBe("Thing 2")
    expect(app.usageToday()).toEqual({
      calls: 1,
      inputTokens: 1000,
      outputTokens: 50,
    })
  })

  it("asks once more after an unusable answer, and only once", async () => {
    app.saveSettings(settings)
    await app.addPiece("ana", photo)
    answers = [() => claude([item(2)]), () => claude([item(1)])]
    await app.describePending("ana")
    expect(states()).toEqual(["done"])

    await app.addPiece("ana", photo)
    answers = [() => claude([]), () => claude([item(1)], "max_tokens")]
    await app.describePending("ana")
    expect(states()).toContain("invalid")
    expect(sent).toHaveLength(4)
  })

  it("keeps photos when the AI fails, and retries on request", async () => {
    await app.addPiece("ana", photo)
    await app.describePending("ana")
    expect(states()).toEqual(["setup"])
    expect(sent).toHaveLength(0)

    app.saveSettings(settings)
    for (const [status, code] of [
      [401, "badKey"],
      [404, "badModel"],
      [529, "busy"],
    ] as const) {
      app.requestDescription("ana")
      answers = [() => json({ error: { message: "no" } }, status)]
      await app.describePending("ana")
      expect(states()).toEqual([code])
    }

    app.requestDescription("ana")
    answers = [() => claude([item(1)])]
    await app.describePending("ana")
    expect(states()).toEqual(["done"])
  })

  it("tries photos one by one when a batch is refused", async () => {
    app.saveSettings(settings)
    await app.addPiece("ana", photo)
    await app.addPiece("ana", photo)
    answers = [
      () => claude([], "refusal"),
      () => claude([item(1)]),
      () => claude([], "refusal"),
    ]
    await app.describePending("ana")
    expect(states().sort()).toEqual(["done", "refused"])
  })

  it("never writes over an edit made while the AI was looking", async () => {
    app.saveSettings(settings)
    const id = await app.addPiece("ana", photo)
    answers = [
      () => {
        app.updatePiece("ana", id, {
          name: "My own name",
          category: "Bags",
          details: "",
          formality: null,
          warmth: null,
          available: true,
        })
        return claude([item(1)])
      },
    ]
    await app.describePending("ana")
    expect(app.listPieces("ana")[0].name).toBe("My own name")
  })

  it("keeps the warmth of jackets and knitwear only", async () => {
    app.saveSettings(settings)
    await app.addPiece("ana", photo)
    await app.addPiece("ana", photo)
    const warm = { warmth: "warm" }
    answers = [
      () =>
        claude([
          { ...item(1), ...warm, category: "Jackets" },
          { ...item(2), ...warm },
        ]),
    ]
    await app.describePending("ana")
    expect(app.listPieces("ana").map((p) => [p.category, p.warmth])).toEqual([
      ["Tops", null],
      ["Jackets", "warm"],
    ])
  })

  it("stops at the daily limit", async () => {
    app.saveSettings({ ...settings, dailyLimit: 1 })
    await app.addPiece("ana", photo)
    answers = [() => claude([])]
    await app.describePending("ana")
    expect(states()).toEqual(["limit"])
    expect(sent).toHaveLength(1)
  })
})

describe("other providers", () => {
  it("uses strict schemas with OpenAI", async () => {
    app.saveSettings({
      ...settings,
      provider: "openai",
      describeModel: "some-model",
    })
    await app.addPiece("ana", photo)
    answers = [() => chat(JSON.stringify({ items: [item(1)] }))]
    await app.describePending("ana")
    expect(states()).toEqual(["done"])
    expect(sent[0].url).toBe("https://api.openai.com/v1/chat/completions")
    expect(sent[0].headers.get("authorization")).toBe("Bearer sk-test-key")
    expect(sent[0].body).toMatchObject({
      model: "some-model",
      store: false,
      response_format: { type: "json_schema", json_schema: { strict: true } },
    })
    expect(sent[0].body.messages[1].content[1].image_url.url).toMatch(
      /^data:image\/jpeg;base64,/
    )
  })

  it("explains the schema in words to other servers, and digs out the JSON", async () => {
    app.saveSettings({
      ...settings,
      provider: "compatible",
      apiKey: "",
      baseUrl: "http://localhost:11434/v1",
      describeModel: "local",
    })
    await app.addPiece("ana", photo)
    answers = [
      () =>
        chat(
          "Sure!\n```json\n" + JSON.stringify({ items: [item(1)] }) + "\n```"
        ),
    ]
    await app.describePending("ana")
    expect(states()).toEqual(["done"])
    expect(sent[0].url).toBe("http://localhost:11434/v1/chat/completions")
    expect(sent[0].body.response_format).toBeUndefined()
    expect(sent[0].body.messages[0].content).toContain("JSON Schema")
  })
})

describe("settings", () => {
  it("offers the models OpenAI has that fit, newest first", async () => {
    app.saveSettings({ ...settings, provider: "openai" })
    const ids = [
      "gpt-3.5-turbo",
      "gpt-6",
      "text-embedding-3",
      "gpt-image-2",
      "gpt-7",
      "gpt-audio-2",
      "gpt-image-3",
    ]
    answers = [
      () => json({ data: ids.map((id, i) => ({ id, created: i })) }),
      () => json({}, 401),
    ]
    expect(await app.listModels("openai")).toEqual({
      chat: ["gpt-7", "gpt-6"],
      image: ["gpt-image-3", "gpt-image-2"],
    })
    expect(await app.listModels("openai")).toEqual({ error: "badKey" })
    expect(await app.listModels("anthropic")).toEqual({ error: "setup" })
  })

  it("stores keys encrypted and never shows them", () => {
    app.saveSettings(settings)
    const stored = JSON.stringify(app.db().select().from(app.aiProviders).all())
    expect(stored).not.toContain("sk-test-key")
    expect(JSON.stringify(app.settingsView())).not.toContain("sk-test-key")
    expect(app.settingsView().providers[0].hasKey).toBe(true)

    // Empty keeps the key, and forgetting removes it.
    app.saveSettings({ ...settings, apiKey: "" })
    expect(app.activeProvider().apiKey).toBe("sk-test-key")
    app.saveSettings({ ...settings, apiKey: "", forgetKey: true })
    expect(app.activeProvider().apiKey).toBe("")
  })

  it("refuses addresses that are not web addresses", () => {
    const check = (baseUrl: string) =>
      app.settingsEdit.safeParse({ ...settings, baseUrl }).success
    expect(check("http://localhost:11434/v1")).toBe(true)
    expect(check("file:///etc/passwd")).toBe(false)
    expect(check("not a url")).toBe(false)
  })
})
