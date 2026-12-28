import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { Category } from "../../lib/categories"

const photo = readFileSync(new URL("../fixtures/sideways.jpg", import.meta.url))
let answer: () => Response | Promise<Response>
let sent: FormData[]

async function load() {
  const { runMigrations } = await import("../../lib/db/migrate")
  runMigrations()
  const { db } = await import("../../lib/db")
  const { ideas, users } = await import("../../lib/db/schema")
  for (const name of ["ana", "ben"]) {
    db().insert(users).values({ id: name, name, passwordHash: "x" }).run()
  }
  const { saveSettings } = await import("../../lib/ai/settings")
  saveSettings({
    provider: "fake",
    dailyLimit: 100,
    apiKey: "",
    forgetKey: false,
    baseUrl: "",
    describeModel: "",
    outfitModel: "",
    cleanUp: "openai",
    imageModel: "gpt-image-2.6-flare",
    cleanUpKey: "sk-image-key",
  })
  return {
    db,
    ideas,
    ...(await import("../../lib/ideas")),
    ...(await import("../../lib/pieces")),
    ...(await import("../../lib/mannequin")),
  }
}
let app: Awaited<ReturnType<typeof load>>
let ids: string[]

const files = () =>
  readdirSync(path.join(process.env.DATA_DIR!, "photos")).filter((name) =>
    name.endsWith(".webp")
  )
const look = () => app.savedLooks("ana")[0]

beforeEach(async () => {
  vi.resetModules()
  delete (globalThis as { __db?: unknown }).__db
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "wear-mannequin-"))
  vi.stubEnv("MANNEQUIN", "on")
  sent = []
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    // The OpenAI SDK first checks locally that fetch can send forms.
    if (String(url) === "data:,") return new Response()
    sent.push(init.body as FormData)
    return answer()
  })
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  const picture = await sharp({
    create: { width: 40, height: 90, channels: 4, background: "#fff" },
  })
    .png()
    .toBuffer()
  answer = () =>
    Response.json({ data: [{ b64_json: picture.toString("base64") }] })

  app = await load()
  ids = []
  for (const [name, category] of [
    ["Navy polo", "Tops"],
    ["Blue jeans", "Bottoms"],
  ] as [string, Category][]) {
    const id = await app.addPiece("ana", photo)
    app.updatePiece("ana", id, {
      name,
      category,
      details: "",
      formality: null,
      warmth: null,
      available: true,
    })
    ids.push(id)
  }
  app
    .db()
    .insert(app.ideas)
    .values({
      id: "look",
      userId: "ana",
      event: "Dinner",
      title: "Easy",
      why: "",
      twist: "",
      how: "Tuck the polo in",
      gap: "",
      pieces: ids,
      position: 0,
      savedAt: new Date(),
    })
    .run()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it("does nothing while it is turned off", () => {
  vi.stubEnv("MANNEQUIN", undefined)
  expect(app.canDress()).toBe(false)
  app.requestMannequin("ana", "look")
  expect(look().mannequinStatus).toBe("idle")
})

it("dresses the mannequin that fits their clothes, for their eyes only", async () => {
  app.saveStyleAnswers("ana", { clothes: ["mens"] })
  app.requestMannequin("ben", "look")
  expect(look().mannequinStatus).toBe("idle")
  app.requestMannequin("ana", "look")
  await app.dressPending("ana")

  expect(sent).toHaveLength(1)
  expect(sent[0].getAll("image[]")).toHaveLength(2)
  const prompt = String(sent[0].get("prompt"))
  expect(prompt).toContain("a male shop mannequin")
  expect(prompt).toContain("Photo 2 (Bottoms): Blue jeans")
  expect(prompt).toContain("Tuck the polo in")

  const first = look().mannequinId!
  expect(look().mannequinStatus).toBe("idle")
  expect(app.ownsMannequin("ana", first)).toBe(true)
  expect(app.ownsMannequin("ben", first)).toBe(false)

  // A new picture takes the place of the old one.
  app.saveStyleAnswers("ana", { clothes: ["womens"] })
  app.requestMannequin("ana", "look")
  await app.dressPending("ana")
  expect(String(sent[1].get("prompt"))).toContain("a female shop mannequin")
  expect(look().mannequinId).not.toBe(first)
  expect(files()).toHaveLength(2)

  // It shows the piece, so it goes with it.
  await app.removePiece("ana", ids[0])
  await app.sweepMannequins("ana")
  expect(look().mannequinId).toBeNull()
  expect(files()).toEqual([])
})

it("keeps the old picture when a new one fails, without paying twice", async () => {
  app.requestMannequin("ana", "look")
  await app.dressPending("ana")
  const { mannequinId } = look()
  answer = () => new Response("{}", { status: 429 })
  app.requestMannequin("ana", "look")
  await app.dressPending("ana")
  expect(sent).toHaveLength(2)
  expect(look()).toMatchObject({ mannequinId, mannequinStatus: "busy" })
  expect(files()).toHaveLength(2)

  // Once the look is gone, so is its picture.
  app.unsaveLook("ana", "look")
  app.db().update(app.ideas).set({ shown: false }).run()
  await app.dressPending("ana")
  expect(files()).toEqual([])
})
