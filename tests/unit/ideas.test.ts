import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import sharp from "sharp"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Category } from "../../lib/categories"

const photo = readFileSync(new URL("../fixtures/sideways.jpg", import.meta.url))

type Request = { text: string; images: number }
let sent: Request[]
let answers: ((signal?: AbortSignal) => Response | Promise<Response>)[]

const outfit = (pieces: number[], title = "A look") => ({
  pieces,
  why: "It suits the event.",
  twist: "",
  how: "",
  gap: null,
  title,
})
const reply = (...outfits: ReturnType<typeof outfit>[]) =>
  Response.json({
    content: [{ type: "text", text: JSON.stringify({ outfits }) }],
    stop_reason: "end_turn",
    usage: { input_tokens: 10, output_tokens: 5 },
  })

async function load() {
  const { runMigrations } = await import("../../lib/db/migrate")
  runMigrations()
  const { db } = await import("../../lib/db")
  const { users } = await import("../../lib/db/schema")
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
    ...(await import("../../lib/ideas")),
    ...(await import("../../lib/pieces")),
  }
}
let app: Awaited<ReturnType<typeof load>>

async function add(name: string, category: Category, available = true) {
  const id = await app.addPiece("ana", photo)
  app.updatePiece("ana", id, {
    name,
    category,
    details: "",
    formality: null,
    available,
  })
  return id
}

const brief = { weather: "", dare: "fresh" as const, pins: [] as string[] }
const party = { kind: "new" as const, event: "Party", ...brief }
const view = () => app.ideasView("ana")
/** Numbers as the stylist sees them. */
const numberOf = (name: string) =>
  Number(
    new RegExp(`^(\\d+) \\| \\w+ \\| ${name} \\|`, "m").exec(sent[0].text)![1]
  )

beforeEach(async () => {
  vi.resetModules()
  delete (globalThis as { __db?: unknown }).__db
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "wear-ideas-"))
  sent = []
  answers = []
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { messages } = JSON.parse(String(init.body))
    const { content } = messages[0]
    sent.push({
      text: content.at(-1).text,
      images: content.filter((c: { type: string }) => c.type === "image")
        .length,
    })
    const answer = answers.shift()
    if (!answer) throw new Error("Unexpected call")
    return answer(init.signal ?? undefined)
  })
  vi.spyOn(console, "log").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  app = await load()
})
afterEach(() => vi.restoreAllMocks())

describe("with a small closet", () => {
  let ids: Record<"dress" | "top" | "jeans" | "heels" | "boots", string>
  // Sorted by type, as listPieces does: dress, top, jeans, then the shoes.
  const DRESS = 1
  const TOP = 2
  const JEANS = 3

  beforeEach(async () => {
    ids = {
      dress: await add("Dress", "Dresses"),
      top: await add("Top", "Tops"),
      jeans: await add("Jeans", "Bottoms"),
      heels: await add("Heels", "Shoes"),
      boots: await add("Boots", "Shoes"),
    }
    await add("Lent coat", "Jackets", false)
  })

  it("shows the ideas, with a picture of what is available", async () => {
    app.saveStyleNotes("ana", "Never tuck")
    expect(app.requestIdeas("ana", { ...party, weather: "Rain" })).toBeNull()
    expect(view().request?.status).toBe("pending")
    expect(app.requestIdeas("ana", party)).toBe("busy")

    answers = [() => reply(outfit([DRESS, 4]), outfit([TOP, JEANS]))]
    await app.runIdeas("ana")
    expect(sent[0].images).toBe(1)
    for (const text of ["EVENT: Party", "Rain", "Never tuck", "| Dress |"]) {
      expect(sent[0].text).toContain(text)
    }
    expect(sent[0].text).not.toContain("Lent coat")
    expect(numberOf("Dress")).toBe(DRESS)
    expect(view().request?.status).toBe("idle")
    expect(view().ideas.map((i) => i.pieces)).toEqual([
      [ids.dress, expect.any(String)],
      [ids.top, ids.jeans],
    ])
    expect(app.ideasView("ben").ideas).toEqual([])
  })

  it("refuses outfits that break a rule, and asks once more", async () => {
    for (const bad of [
      [DRESS, 99], // not a piece
      [DRESS, 0],
      [DRESS, DRESS],
      [DRESS, 4, 5], // two pairs of shoes
      [TOP, 4], // no bottom
      [TOP, JEANS], // without the pinned dress
    ]) {
      app.requestIdeas("ana", { ...party, pins: [ids.dress] })
      answers = [() => reply(outfit(bad)), () => reply(outfit(bad))]
      sent = []
      await app.runIdeas("ana")
      expect(view().request?.status, String(bad)).toBe("invalid")
      expect(sent).toHaveLength(2)
      expect(sent[0].text).toContain("MUST INCLUDE in every outfit: 1\n")
    }
    app.requestIdeas("ana", { ...party, pins: [ids.dress] })
    answers = [() => reply(outfit([TOP, 4])), () => reply(outfit([DRESS]))]
    await app.runIdeas("ana")
    expect(view().ideas).toHaveLength(1)
  })

  it("adds more, drops repeats, and says when there is nothing new", async () => {
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([DRESS]))]
    await app.runIdeas("ana")

    app.requestIdeas("ana", { kind: "more", ...brief })
    answers = [() => reply(outfit([DRESS]), outfit([JEANS, TOP], "Second"))]
    sent = []
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("do not repeat: 1\n")
    expect(view().ideas.map((i) => i.title)).toEqual(["A look", "Second"])

    app.requestIdeas("ana", { kind: "more", ...brief })
    answers = [() => reply(outfit([TOP, JEANS]))]
    await app.runIdeas("ana")
    expect(view().request?.status).toBe("exhausted")
    expect(view().ideas).toHaveLength(2)
  })

  it("changes one look in its place and keeps the others", async () => {
    app.requestIdeas("ana", party)
    answers = [
      () => reply(outfit([DRESS, 4], "One"), outfit([TOP, JEANS], "Two")),
    ]
    await app.runIdeas("ana")

    // A failed request for another event must not affect the ideas on screen.
    app.requestIdeas("ana", { ...party, event: "Funeral" })
    answers = [() => reply(outfit([99])), () => reply(outfit([99]))]
    await app.runIdeas("ana")
    expect(view().ideas).toHaveLength(2)

    const change = { kind: "change" as const, change: "flats please", ...brief }
    expect(app.requestIdeas("ana", { ...change, ideaId: "nope" })).toBe("gone")
    app.requestIdeas("ana", { ...change, ideaId: view().ideas[0].id })
    sent = []
    answers = [() => reply(outfit([DRESS, 5], "One changed"))]
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("EVENT: Party")
    expect(sent[0].text).toContain("CHANGE THIS OUTFIT: One (1 + 4)")
    expect(sent[0].text).toContain("flats please")
    expect(view().ideas.map((i) => i.title)).toEqual(["One changed", "Two"])
  })

  it("can change a look back into one suggested before", async () => {
    const change = async (request: string, pieces: number[]) => {
      app.requestIdeas("ana", {
        kind: "change",
        ideaId: view().ideas[0].id,
        change: request,
        ...brief,
      })
      answers = [() => reply(outfit(pieces))]
      await app.runIdeas("ana")
      return view().request?.status
    }
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([TOP, JEANS, 4]))]
    await app.runIdeas("ana")

    expect(await change("no shoes", [TOP, JEANS])).toBe("idle")
    sent = []
    expect(await change("add the shoes", [TOP, JEANS, 4])).toBe("idle")
    // The earlier look must not be ruled out in the request either.
    expect(sent[0].text).toContain("do not repeat: 2 + 3\n")
    expect(view().ideas.map((i) => i.pieces.length)).toEqual([3])
    // The same look again is no change at all.
    expect(await change("add a hat", [JEANS, TOP, 4])).toBe("exhausted")
  })

  it("learns from saved and rejected looks", async () => {
    app.requestIdeas("ana", party)
    answers = [
      () =>
        reply(
          outfit([DRESS, 4], "Loved"),
          outfit([TOP, JEANS], "Refused"),
          outfit([DRESS, 5], "Neither")
        ),
    ]
    await app.runIdeas("ana")
    const [loved, refused, neither] = view().ideas

    // Nobody can touch another person's looks.
    app.saveLook("ben", loved.id)
    app.rejectIdea("ben", loved.id)
    app.wearLook("ben", loved.id, "2026-12-24")
    expect(view().ideas[0]).toEqual(loved)

    app.saveLook("ana", loved.id)
    app.wearLook("ana", loved.id, "2026-12-24")
    app.rejectIdea("ana", refused.id)
    // Still there to undo, which makes it an ordinary idea again.
    expect(view().ideas[1].rejectedAt).not.toBeNull()
    app.unrejectIdea("ben", refused.id)
    expect(view().ideas[1].rejectedAt).not.toBeNull()
    app.unrejectIdea("ana", refused.id)
    expect(view().ideas[1]).toEqual(refused)
    app.rejectIdea("ana", refused.id)
    expect(app.savedLooks("ana")).toMatchObject([
      { title: "Loved", event: "Party", wornOn: "2026-12-24" },
    ])

    // Lent out, the dress still counts as taste. The refused look can't come
    // back, not even for another event.
    app.updatePiece("ana", ids.dress, {
      name: "Dress",
      category: "Dresses",
      details: "",
      formality: null,
      available: false,
    })
    app.requestIdeas("ana", { ...party, event: "Dinner" })
    sent = []
    answers = [() => reply(outfit([1, 2]))]
    await app.runIdeas("ana")
    expect(sent[0].text).toMatch(/SAVED.*\n- Loved, for "Party": Dress \+ /)
    expect(sent[0].text).toMatch(
      /TURNED DOWN.*\n- Refused, for "Party": Top \+ Jeans\n/
    )
    expect(sent[0].text).not.toContain("Neither")
    expect(view().request?.status).toBe("exhausted")

    // Everything turned down: more can still be asked for.
    app.rejectIdea("ana", loved.id)
    app.rejectIdea("ana", neither.id)
    expect(app.requestIdeas("ana", { kind: "more", ...brief })).toBeNull()
    app.stopIdeas("ana")

    // Brought back after it left the screen, it joins the ideas at the end.
    expect(app.rejectedLooks("ben")).toEqual([])
    app.requestIdeas("ana", { ...party, event: "Lunch" })
    answers = [() => reply(outfit([1, 2, 3], "Fresh"))]
    await app.runIdeas("ana")
    expect(view().ideas.map((i) => i.title)).toEqual(["Fresh"])
    expect(app.rejectedLooks("ana")).toHaveLength(3)
    app.unrejectIdea("ana", refused.id)
    expect(view().ideas.map((i) => i.title)).toEqual(["Fresh", "Refused"])
    expect(app.rejectedLooks("ana")).toHaveLength(2)

    app.unsaveLook("ana", loved.id)
    expect(app.savedLooks("ana")).toEqual([])
  })

  it("only takes real days as worn dates", () => {
    expect(app.wornDate.safeParse("2026-12-24").success).toBe(true)
    expect(app.wornDate.safeParse(null).success).toBe(true)
    for (const bad of ["", "2026-02-30", "yesterday"]) {
      expect(app.wornDate.safeParse(bad).success, bad).toBe(false)
    }
  })

  it("stops, and ignores an answer that still arrives", async () => {
    app.requestIdeas("ana", party)
    answers = [
      (signal) =>
        new Promise((_, reject) => {
          signal!.addEventListener("abort", () => reject(signal!.reason))
        }),
    ]
    const run = app.runIdeas("ana")
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    app.stopIdeas("ana")
    await run
    expect(view().request?.status).toBe("idle")
    expect(view().ideas).toEqual([])
    // Not tried a second time, and nothing alarming in the log.
    expect(sent).toHaveLength(1)
    expect(console.error).not.toHaveBeenCalled()
  })

  it("picks a request up again after a restart, without running it twice", async () => {
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([DRESS]))]
    await Promise.all([app.runIdeas("ana"), app.runIdeas("ana")])
    expect(sent).toHaveLength(1)
    expect(view().ideas).toHaveLength(1)
  })

  it("does not spend a call on what can't work", () => {
    expect(
      app.requestIdeas("ana", { ...party, pins: [ids.heels, ids.boots] })
    ).toBe("shoes")
    expect(app.requestIdeas("ana", { kind: "more", ...brief })).toBe("gone")
  })
})

it("needs enough clothes for a whole outfit", async () => {
  await add("Top", "Tops")
  await add("Jeans", "Bottoms", false)
  expect(app.requestIdeas("ana", party)).toBe("incomplete")
})

it("plays with the sample clothes while the closet is empty", async () => {
  app.requestIdeas("ana", party)
  answers = [() => reply(outfit([1]))]
  await app.runIdeas("ana")
  expect(sent[0].images).toBe(0)
  expect(view().ideas[0].pieces).toEqual(["sample-emerald-satin-slip-dress"])
})

it("numbers the photos on as many sheets as it takes", async () => {
  const { contactSheets } = await import("../../lib/contact-sheet")
  const colors = ["#c33", "#3a3", "#33c", "#cc3"]
  const photos = await Promise.all(
    Array.from({ length: 27 }, (_, i) =>
      i === 4
        ? null
        : sharp({
            create: {
              width: i % 2 ? 300 : 200,
              height: 400,
              channels: 3,
              background: colors[i % 4],
            },
          })
            .jpeg()
            .toBuffer()
    )
  )
  const sheets = await contactSheets(photos)
  const sizes = await Promise.all(sheets.map((s) => sharp(s).metadata()))
  expect(sizes.map(({ width, height }) => [width, height])).toEqual([
    [1080, 920],
    [1080, 230],
  ])
  if (process.env.SHEET_OUT) {
    await sharp(sheets[0]).toFile(process.env.SHEET_OUT)
  }
})
