import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { Category } from "../../lib/categories"

const photo = readFileSync(new URL("../fixtures/sideways.jpg", import.meta.url))
let sent: { text: string; images: number }[]
let answers: (() => Response)[]

const reply = (answer: object) => () =>
  Response.json({
    content: [{ type: "text", text: JSON.stringify(answer) }],
    stop_reason: "end_turn",
    usage: { input_tokens: 10, output_tokens: 5 },
  })
const TIPS = { title: "Fall colors", tips: ["Brown with navy", "Cuff jeans"] }

async function load() {
  const { runMigrations } = await import("../../lib/db/migrate")
  runMigrations()
  const { db } = await import("../../lib/db")
  const { inspirations, users } = await import("../../lib/db/schema")
  for (const name of ["ana", "ben"]) {
    db().insert(users).values({ id: name, name, passwordHash: "x" }).run()
  }
  const { saveSettings } = await import("../../lib/ai/settings")
  saveSettings({
    provider: "anthropic",
    dailyLimit: 100,
    apiKey: "sk-test",
    forgetKey: false,
    baseUrl: "",
    describeModel: "",
    outfitModel: "",
    cleanUp: "off",
    imageModel: "",
    cleanUpKey: "",
  })
  return {
    db,
    inspirations,
    ...(await import("../../lib/ideas")),
    ...(await import("../../lib/pieces")),
    ...(await import("../../lib/inspiration")),
  }
}
let app: Awaited<ReturnType<typeof load>>
const first = () => app.listInspirations("ana")[0]
const files = () => readdirSync(path.join(process.env.DATA_DIR!, "photos"))

beforeEach(async () => {
  vi.resetModules()
  delete (globalThis as { __db?: unknown }).__db
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "wear-inspiration-"))
  sent = []
  answers = []
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { content } = JSON.parse(String(init.body)).messages[0] as {
      content: { type: string; text?: string }[]
    }
    sent.push({
      text: content.map((part) => part.text ?? "").join("\n"),
      images: content.filter((part) => part.type === "image").length,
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

it("gives the stylist only their own tips, once approved and while current", async () => {
  app.addArticle("ana", "Brown is back.")
  answers = [reply(TIPS)]
  await app.learnPending("ana")
  expect(sent[0].text).toContain("ARTICLE:\nBrown is back.")
  expect(first()).toMatchObject({ ...TIPS, status: "done", approvedAt: null })
  // The article itself is not kept.
  expect(app.db().select().from(app.inspirations).get()!.text).toBe("")
  expect(app.currentTips("ana")).toEqual([])

  const { id } = first()
  app.approveTips("ben", id, ["Not theirs"])
  expect(first().approvedAt).toBeNull()
  app.approveTips("ana", id, ["Brown with navy, always", ""])
  expect(app.currentTips("ana")).toEqual(["Brown with navy, always"])
  expect(app.currentTips("ben")).toEqual([])

  for (const [name, category] of [
    ["Top", "Tops"],
    ["Jeans", "Bottoms"],
  ] as [string, Category][]) {
    app.updatePiece("ana", await app.addPiece("ana", photo), {
      name,
      category,
      details: "",
      formality: null,
      warmth: null,
      available: true,
    })
  }
  const stylistSees = async () => {
    app.requestIdeas("ana", {
      kind: "new",
      event: "Party",
      weather: "",
      dare: "bold",
      pins: [],
      today: "2026-12-28",
      near: null,
    })
    sent = []
    // The second answer is of no use, but what was asked is what counts.
    answers = [
      reply({
        trip: false,
        city: null,
        country: null,
        start: null,
        days: null,
        ideas: null,
      }),
      reply({ outfits: [] }),
    ]
    await app.runIdeas("ana")
    return sent.at(-1)!.text
  }
  const asked = await stylistSees()
  expect(asked).toContain("INSPIRATION (lean on them")
  expect(asked).toContain("- Brown with navy, always\n")

  const longAgo = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000)
  app.db().update(app.inspirations).set({ approvedAt: longAgo }).run()
  expect(first().isOld).toBe(true)
  expect(await stylistSees()).not.toContain("INSPIRATION")
})

it("reads a picture, for their eyes only, and deletes it when removed", async () => {
  const id = await app.addPicture("ana", photo)
  answers = [() => new Response("{}", { status: 401 })]
  await app.learnPending("ana")
  expect(first().status).toBe("badKey")

  app.readAgain("ana", id)
  answers = [
    reply({ title: "Too many", tips: Array(6).fill("A tip") }),
    reply(TIPS),
  ]
  await app.learnPending("ana")
  expect(sent.at(-1)!.images).toBe(1)
  expect(first().tips).toEqual(TIPS.tips)
  expect(app.ownsPicture("ana", id)).toBe(true)
  expect(app.ownsPicture("ben", id)).toBe(false)

  await app.removeInspiration("ben", id)
  expect(files()).toHaveLength(2)
  await app.removeInspiration("ana", id)
  expect(app.listInspirations("ana")).toEqual([])
  expect(files()).toEqual([])
  await expect(app.addPicture("ana", Buffer.from("no"))).rejects.toThrow()
})

it("stops at 50", async () => {
  for (let i = 0; i < 50; i++) app.addArticle("ana", "Text")
  expect(() => app.addArticle("ana", "Text")).toThrow(
    app.TooManyInspirationsError
  )
  app.addArticle("ben", "Text")
})
