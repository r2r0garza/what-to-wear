import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { beforeEach, expect, it, vi } from "vitest"
import type { Category } from "../../lib/categories"

const photo = readFileSync(new URL("../fixtures/sideways.jpg", import.meta.url))
let dir: string

async function load() {
  const { runMigrations } = await import("../../lib/db/migrate")
  runMigrations()
  const { db } = await import("../../lib/db")
  const { users } = await import("../../lib/db/schema")
  for (const name of ["ana", "ben"]) {
    db().insert(users).values({ id: name, name, passwordHash: "x" }).run()
  }
  const { saveSettings } = await import("../../lib/ai/settings")
  const choose = (provider: "fake" | "anthropic", apiKey = "") =>
    saveSettings({
      provider,
      dailyLimit: 100,
      apiKey,
      forgetKey: false,
      baseUrl: "",
      describeModel: "",
      outfitModel: "",
      cleanUp: "fake",
      imageModel: "",
      cleanUpKey: "",
    })
  choose("fake")
  return {
    choose,
    ...(await import("../../lib/pending")),
    ...(await import("../../lib/ideas")),
    ...(await import("../../lib/pieces")),
    ...(await import("../../lib/tryouts")),
  }
}
let app: Awaited<ReturnType<typeof load>>

async function own(name: string, category: Category, available = true) {
  const id = await app.addPiece("ana", photo)
  const edit = {
    name,
    category,
    details: "",
    formality: null,
    warmth: null,
    available,
  }
  app.updatePiece("ana", id, edit)
  return id
}
const tryout = () => app.listTryouts("ana")[0].tryout
const names = () => app.listPieces("ana").map((p) => p.name)

beforeEach(async () => {
  vi.resetModules()
  delete (globalThis as { __db?: unknown }).__db
  dir = mkdtempSync(path.join(tmpdir(), "wear-tryouts-"))
  process.env.DATA_DIR = dir
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  app = await load()
})

it("tries something on without it joining the closet, then buys it", async () => {
  // In the laundry, but still something it goes with.
  const jeans = await own("Jeans", "Bottoms", false)
  const boots = await own("Boots", "Shoes")
  const shirt = await app.addPiece("ana", photo, true)
  await app.runPending("ana")

  expect(names()).toEqual(["Jeans", "Boots"])
  expect(app.listTryouts("ben")).toEqual([])
  expect(tryout()).toMatchObject({ status: "done", event: "" })
  expect(tryout().verdict).toContain("pretend AI")
  expect(tryout()).toMatchObject({ rating: "consider", similar: [jeans] })
  expect(tryout().looks.map((l) => l.pieces)).toEqual([[shirt, jeans, boots]])
  expect(tryout().looks[0].event).toBe("Pretend party")
  // Normal ideas can't use it, not even when asked to.
  expect(
    app.requestIdeas("ana", {
      kind: "new",
      event: "Party",
      today: "2026-12-28",
      near: null,
      weather: "",
      dare: "easy",
      pins: [shirt],
    })
  ).toBe("incomplete")

  app.buy("ben", shirt, true)
  expect(names()).toHaveLength(2)
  app.buy("ana", shirt, true)
  expect(app.listTryouts("ana")).toEqual([])
  expect(names()).toContain("Pretend blue shirt")
  expect(app.savedLooks("ana").map((l) => l.pieces)).toEqual([
    [shirt, jeans, boots],
  ])
  // Cleaning up the photo waits until now.
  const bought = () => app.listPieces("ana").find((p) => p.id === shirt)!
  expect(bought()).toMatchObject({ cleanStatus: "pending", cleanId: null })
  await app.runPending("ana")
  expect(bought().cleanId).not.toBeNull()
})

it("says when the closet can't make an outfit, and looks again", async () => {
  const shirt = await app.addPiece("ana", photo, true)
  await app.runPending("ana")
  expect(tryout().status).toBe("incomplete")

  await own("Jeans", "Bottoms")
  app.tryAgain("ana", shirt, "a wedding")
  expect(tryout()).toMatchObject({ status: "pending", event: "a wedding" })
  await app.runPending("ana")
  expect(tryout().looks).toHaveLength(1)

  // The outfits it had stay when looking again fails.
  app.choose("anthropic")
  app.tryAgain("ana", shirt, "")
  await app.runPending("ana")
  expect(tryout()).toMatchObject({ status: "setup" })
  expect(tryout().looks).toHaveLength(1)
})

it("takes their word for what it is, and starts over", async () => {
  await own("Jeans", "Bottoms")
  const shirt = await app.addPiece("ana", photo, true)
  app.tryAgain("ana", shirt, "")
  await app.runPending("ana")
  app.tryAgain("ana", shirt, "a wedding")
  await app.runPending("ana")
  const piece = () => app.listTryouts("ana")[0].piece

  app.correct("ben", shirt, "A hat")
  expect(tryout().status).toBe("done")

  // Kept when the AI fails, so looking again still goes by it.
  app.choose("anthropic")
  app.correct("ana", shirt, "A henley")
  expect(tryout()).toMatchObject({ status: "pending", looks: [] })
  await app.runPending("ana")
  expect(tryout().status).toBe("setup")

  app.choose("anthropic", "sk-test")
  const sent: string[] = []
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(String(init.body))
    return Response.json({}, { status: 401 })
  })
  app.tryAgain("ana", shirt, "a wedding")
  await app.runPending("ana")
  vi.unstubAllGlobals()
  expect(sent[0]).toContain("The person says about photo 1: A henley")

  app.choose("fake")
  app.tryAgain("ana", shirt, "a wedding")
  await app.runPending("ana")
  expect(piece().name).toBe("A henley")
  expect(tryout()).toMatchObject({ status: "done", event: "a wedding" })
  expect(tryout().looks).toHaveLength(1)
})

it("retries the description, and leaves nothing behind when dropped", async () => {
  await own("Jeans", "Bottoms")
  await app.runPending("ana") // cleans up its photo
  const before = readdirSync(path.join(dir, "photos"))
  app.choose("anthropic")
  const shirt = await app.addPiece("ana", photo, true)
  await app.runPending("ana")
  expect(tryout().status).toBe("setup")

  app.choose("fake")
  app.tryAgain("ana", shirt, "")
  await app.runPending("ana")
  expect(tryout().status).toBe("done")

  await app.removePiece("ana", shirt)
  expect(app.listTryouts("ana")).toEqual([])
  expect(readdirSync(path.join(dir, "photos")).sort()).toEqual(before.sort())
})

it("shows what is similar, never as numbers, and no red without it", async () => {
  const jeans = await own("Jeans", "Bottoms")
  const tee = await own("Tee", "Tops")
  const shirt = await app.addPiece("ana", photo, true)
  await app.runPending("ana")
  app.choose("anthropic", "sk-test")

  const judged = async (...answers: object[]) => {
    const sent: string[] = []
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(String(init.body))
      const text = JSON.stringify({ outfits: [], ...answers.shift()! })
      return Response.json({
        content: [{ type: "text", text }],
        stop_reason: "end_turn",
        usage: { input_tokens: 1, output_tokens: 1 },
      })
    })
    app.tryAgain("ana", shirt, "")
    await app.runPending("ana")
    vi.unstubAllGlobals()
    expect(answers).toEqual([])
    expect(tryout().status).toBe("done")
    return sent
  }
  // The new piece is 1, and what they own follows: the tee, then the jeans.
  const leaky = {
    verdict: "Pieces 2 and 3 already do the job.",
    rating: "similar",
    similar: [2, 1, 99, 2, 3],
  }
  const sent = await judged(leaky, { ...leaky, verdict: "Same cut." })
  expect(sent[1]).toContain("called pieces by their numbers")
  expect(tryout()).toMatchObject({
    rating: "similar",
    verdict: "Same cut.",
    similar: [tee, jeans],
  })

  await judged(leaky, leaky)
  expect(tryout().verdict).toBe("You already own 2 pieces like this.")

  const unproven = { verdict: "Seen it.", rating: "similar", similar: [99] }
  await judged(unproven, unproven)
  expect(tryout()).toMatchObject({ rating: "consider", similar: [] })
})
