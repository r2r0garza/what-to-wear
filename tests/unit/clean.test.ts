import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const photo = readFileSync(new URL("../fixtures/sideways.jpg", import.meta.url))

type Sent = { url: string; body: unknown }
let sent: Sent[]
let answer: () => Response | Promise<Response>

/** A 100x300 blue piece in the middle of a mostly empty picture. */
const cutOut = async (color = "#0000ff") =>
  sharp({
    create: { width: 600, height: 600, channels: 4, background: "#0000" },
  })
    .composite([
      {
        input: {
          create: { width: 100, height: 300, channels: 4, background: color },
        },
      },
    ])
    .png()
    .toBuffer()
const edited = (image: Buffer) =>
  Response.json({
    data: [{ b64_json: image.toString("base64") }],
    usage: { input_tokens: 500, output_tokens: 1132 },
  })

async function load() {
  const { runMigrations } = await import("../../lib/db/migrate")
  runMigrations()
  const { db } = await import("../../lib/db")
  const { users } = await import("../../lib/db/schema")
  db().insert(users).values({ id: "ana", name: "ana", passwordHash: "x" }).run()
  return {
    ...(await import("../../lib/pieces")),
    ...(await import("../../lib/photos")),
    ...(await import("../../lib/clean")),
    ...(await import("../../lib/ai/settings")),
  }
}
let app: Awaited<ReturnType<typeof load>>

const settings = {
  provider: "anthropic" as const,
  dailyLimit: 100,
  apiKey: "",
  forgetKey: false,
  baseUrl: "",
  describeModel: "",
  outfitModel: "",
  cleanUp: "openai" as "openai" | "codex" | "off",
  imageModel: "",
  cleanUpKey: "sk-image-key",
}
const files = () => readdirSync(path.join(process.env.DATA_DIR!, "photos"))
const piece = () => app.listPieces("ana")[0]

beforeEach(async () => {
  vi.resetModules()
  delete (globalThis as { __db?: unknown }).__db
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "wear-clean-"))
  sent = []
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    if (String(url).includes("releases.openai.com")) {
      return Response.json({ tag_name: "rust-v1.2.3" })
    }
    // The OpenAI SDK first checks locally that fetch can send forms.
    if (String(url) === "data:,") return new Response()
    sent.push({ url: String(url), body: init.body })
    return answer()
  })
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  app = await load()
})
afterEach(() => vi.restoreAllMocks())

it("keeps the real photo next to a trimmed cut-out", async () => {
  app.saveSettings(settings)
  const id = await app.addPiece("ana", photo)
  const real = await app.readPhoto(id, "display")
  const image = await cutOut()
  answer = () => edited(image)
  await app.cleanPending("ana")

  expect(sent).toHaveLength(1)
  expect(sent[0].url).toBe("https://api.openai.com/v1/images/edits")
  const form = sent[0].body as FormData
  expect(form.get("model")).toBe("gpt-image-2.6-flare")
  expect(form.get("background")).toBe("transparent")
  // One boot of a pair once went missing.
  expect(form.get("prompt")).toContain("the picture must show both")
  const upload = Buffer.from(await (form.get("image[]") as File).arrayBuffer())
  expect(upload.equals(real)).toBe(true)

  const { cleanId, cleanStatus, showClean } = piece()
  expect({ cleanStatus, showClean }).toEqual({
    cleanStatus: "idle",
    showClean: true,
  })
  const meta = await sharp(
    await app.readPhoto(cleanId!, "display", "webp")
  ).metadata()
  expect(meta).toMatchObject({ format: "webp", width: 100, height: 300 })
  expect((await app.readPhoto(id, "display")).equals(real)).toBe(true)
  expect(app.usageToday()).toEqual({
    calls: 1,
    inputTokens: 500,
    outputTokens: 1132,
  })
})

it("replaces an older cut-out, and removes every file with the piece", async () => {
  app.saveSettings(settings)
  const id = await app.addPiece("ana", photo)
  const image = await cutOut()
  answer = () => edited(image)
  await app.cleanPending("ana")
  const first = piece().cleanId
  app.chooseClean("ana", id, false)

  app.requestCleanUp("ana", id)
  await app.cleanPending("ana")
  expect(piece().cleanId).not.toBe(first)
  expect(piece().showClean).toBe(true)
  expect(files()).toHaveLength(4)

  await app.removePiece("ana", id)
  expect(files()).toEqual([])
})

it("leaves nothing behind when a piece is removed during its clean-up", async () => {
  app.saveSettings(settings)
  const id = await app.addPiece("ana", photo)
  const image = await cutOut()
  answer = async () => {
    await app.removePiece("ana", id)
    return edited(image)
  }
  await app.cleanPending("ana")
  expect(files()).toEqual([])
})

it("shows the real photo when cleaning up fails, without paying twice", async () => {
  app.saveSettings(settings)
  await app.addPiece("ana", photo)
  const empty = await cutOut("#0000")
  const error = (status: number, code: string) =>
    Response.json({ error: { code, message: "no" } }, { status })
  for (const [reply, status] of [
    [() => error(400, "moderation_blocked"), "refused"],
    [() => error(401, "invalid_api_key"), "badKey"],
    [() => error(500, "server_error"), "busy"],
    [() => edited(empty), "invalid"],
    [() => edited(Buffer.from("not a picture")), "invalid"],
  ] as const) {
    sent = []
    answer = reply
    app.requestCleanUp("ana")
    await app.cleanPending("ana")
    expect(piece()).toMatchObject({ cleanStatus: status, cleanId: null })
    expect(sent).toHaveLength(1)
  }
  app.dismissCleanUps("ana")
  expect(piece().cleanStatus).toBe("idle")
})

it("stops at the daily limit", async () => {
  app.saveSettings({ ...settings, dailyLimit: 1 })
  await app.addPiece("ana", photo)
  await app.addPiece("ana", photo)
  const image = await cutOut()
  answer = () => edited(image)
  await app.cleanPending("ana")
  expect(sent).toHaveLength(1)
  expect(
    app
      .listPieces("ana")
      .map((p) => p.cleanStatus)
      .sort()
  ).toEqual(["idle", "limit"])
})

it("does nothing unless it is turned on", async () => {
  await app.addPiece("ana", photo)
  expect(piece().cleanStatus).toBe("idle")

  app.saveSettings(settings)
  await app.addPiece("ana", photo)
  app.saveSettings({ ...settings, cleanUp: "off" })
  await app.cleanPending("ana")
  expect(app.listPieces("ana").every((p) => p.cleanStatus === "idle")).toBe(
    true
  )
  expect(sent).toEqual([])
})

it("uses the ChatGPT sign-in, whatever describes the photos", async () => {
  app.saveSettings({ ...settings, cleanUp: "codex", cleanUpKey: "" })
  app.saveKey(
    "codex",
    JSON.stringify({ accessToken: "a.b.c", refreshToken: "r" })
  )
  await app.addPiece("ana", photo)
  const image = await cutOut()
  answer = () => edited(image)
  await app.cleanPending("ana")
  expect(sent.map((s) => s.url)).toEqual([
    "https://chatgpt.com/backend-api/codex/images/edits",
  ])
  const body = JSON.parse(String(sent[0].body))
  expect(body).toMatchObject({
    model: "gpt-image-2",
    background: "transparent",
  })
  expect(body.images[0].image_url).toMatch(/^data:image\/jpeg;base64,/)
  expect(piece().cleanId).toBeTruthy()
})
