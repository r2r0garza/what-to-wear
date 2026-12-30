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

const outfit = (
  pieces: number[],
  title = "A look",
  day: number | null = null
) => ({
  pieces,
  day,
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
    warmth: null,
    available,
  })
  return id
}

const brief = { weather: "", dare: "fresh" as const, pins: [] as string[] }
const party = {
  kind: "new" as const,
  event: "Party",
  today: "2026-12-27",
  near: null,
  ...brief,
}
/** What the AI notes down about the event, before it builds outfits. */
const PLAIN = {
  trip: false,
  city: null as string | null,
  country: null as string | null,
  start: null as string | null,
  days: null as number | null,
  ideas: null as number | null,
}
let said: typeof PLAIN
let read: number
/** What was looked up. Forecasts start on December 27 and last 16 days. */
let lookups: URL[]
let weatherWorks: boolean
let archiveWorks: boolean
function weatherService(url: URL) {
  lookups.push(url)
  if (!weatherWorks) return new Response("", { status: 503 })
  if (url.pathname === "/v1/search") {
    return Response.json({
      results: ["US", "FR"].map((country_code, i) => ({
        name: "Paris",
        latitude: 30 + i,
        longitude: i,
        country_code,
      })),
    })
  }
  if (url.host.startsWith("archive")) {
    if (!archiveWorks) return new Response("", { status: 503 })
    const start = url.searchParams.get("start_date")!
    const end = url.searchParams.get("end_date")!
    const length = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1
    // A degree warmer every year. It snowed in 2022 and 2023.
    const year = Number(start.slice(0, 4))
    const each = <T>(value: T) => Array<T>(length).fill(value)
    return Response.json({
      daily: {
        time: each(start),
        weather_code: each(year < 2024 ? 73 : 3),
        temperature_2m_min: each(year - 2024),
        temperature_2m_max: each(year - 2014),
        precipitation_sum: each(year < 2024 ? 4 : 0.2),
      },
      hourly: { apparent_temperature: Array(length * 24).fill(year - 2020) },
    })
  }
  const all = <T>(value: T) => Array<T>(16).fill(value)
  return Response.json({
    daily: {
      time: all(0).map((_, i) =>
        new Date(Date.UTC(2026, 11, 27 + i)).toISOString().slice(0, 10)
      ),
      weather_code: all(61),
      temperature_2m_min: all(1.6),
      temperature_2m_max: all(8.2),
      precipitation_probability_max: all(70),
    },
    hourly: {
      apparent_temperature: Array.from({ length: 16 * 24 }, (_, i) => i % 24),
    },
  })
}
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
  said = PLAIN
  read = 0
  lookups = []
  weatherWorks = true
  archiveWorks = true
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (String(url).includes("open-meteo.com")) {
      return weatherService(new URL(url))
    }
    const { messages } = JSON.parse(String(init.body))
    const { content } = messages[0]
    if (content[0].text?.startsWith("TODAY: Sunday 2026-12-27\nREQUEST: ")) {
      read++
      return Response.json({
        content: [{ type: "text", text: JSON.stringify(said) }],
        stop_reason: "end_turn",
        usage: { input_tokens: 1, output_tokens: 1 },
      })
    }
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

    answers = [() => reply(outfit([DRESS, 4]), outfit([TOP, JEANS, 4]))]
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
      [ids.top, ids.jeans, expect.any(String)],
    ])
    expect(app.ideasView("ben").ideas).toEqual([])
  })

  it("refuses outfits that break a rule, and asks once more", async () => {
    for (const [bad, reason] of [
      [[DRESS, 99], "invalid"], // not a piece
      [[DRESS, 0], "invalid"],
      [[DRESS, DRESS], "invalid"],
      [[DRESS, 4, 5], "invalid"], // two pairs of shoes
      [[DRESS], "noShoes"], // though the closet has some
      [[TOP, JEANS, 4], "noPin"], // without the pinned dress
    ] as const) {
      app.requestIdeas("ana", { ...party, pins: [ids.dress] })
      answers = [() => reply(outfit([...bad])), () => reply(outfit([...bad]))]
      sent = []
      await app.runIdeas("ana")
      expect(view().request?.status, String(bad)).toBe(reason)
      expect(sent).toHaveLength(2)
      expect(sent[1].text).toContain("could not be used: an outfit")
      expect(sent[0].text).toContain("MUST INCLUDE in every outfit: 1\n")
    }
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([TOP, 4])), () => reply(outfit([TOP, 4]))]
    await app.runIdeas("ana")
    expect(view().request?.status).toBe("invalid") // no bottom

    app.requestIdeas("ana", { ...party, pins: [ids.dress] })
    answers = [() => reply(outfit([TOP, 4])), () => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")
    expect(view().ideas).toHaveLength(1)
  })

  it("counts outfits with pieces of the same name as one", async () => {
    await add("top", "Tops") // Sorted by newest first, so this becomes 2.
    app.requestIdeas("ana", party)
    answers = [
      () =>
        reply(
          outfit([2, 4, 5], "One"),
          outfit([3, 4, 5], "Twin"),
          outfit([DRESS, 5], "Other")
        ),
    ]
    await app.runIdeas("ana")
    expect(view().ideas.map((i) => i.title)).toEqual(["One", "Other"])
  })

  it("puts names where the AI uses numbers", async () => {
    app.requestIdeas("ana", party)
    answers = [
      () =>
        reply({
          ...outfit([TOP, JEANS, 4]),
          why: "Pieces 2 and 3 match, unlike item 99.",
          how: "Wear 2 pieces, and tuck in piece 2.",
        }),
    ]
    await app.runIdeas("ana")
    expect(view().ideas[0]).toMatchObject({
      why: "Top and Jeans match, unlike item 99.",
      how: "Wear 2 pieces, and tuck in Top.",
    })
  })

  it("tells the stylist how warm a jacket is", async () => {
    const id = await add("Bomber", "Jackets")
    app.updatePiece("ana", id, {
      name: "Bomber",
      category: "Jackets",
      details: "thin",
      formality: "casual",
      warmth: "light",
      available: true,
    })
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([DRESS, 5]))]
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("| Bomber | thin | casual | light\n")
    expect(sent[0].text).toMatch(/\| Jeans \|  \| \n/)
  })

  it("asks again after repeats, and shows them when there is nothing else", async () => {
    const ask = async (...replies: ReturnType<typeof outfit>[]) => {
      sent = []
      app.requestIdeas("ana", party)
      answers = replies.map((look) => () => reply(look))
      await app.runIdeas("ana")
      expect(sent).toHaveLength(replies.length)
      return view().request?.status
    }
    await ask(outfit([DRESS, 4], "First"))
    await ask(outfit([DRESS, 4]), outfit([DRESS, 5], "New"))
    expect(sent[1].text).toContain("already suggested")
    expect(view().ideas.map((i) => i.title)).toEqual(["New"])

    expect(await ask(outfit([5, DRESS]), outfit([DRESS, 5], "Again"))).toBe(
      "idle"
    )
    expect(view().ideas.map((i) => i.title)).toEqual(["Again"])

    app.rejectIdea("ana", view().ideas[0].id)
    expect(await ask(outfit([DRESS, 5]), outfit([DRESS, 5]))).toBe("exhausted")
  })

  it("keeps the good ideas when only some break a rule twice", async () => {
    app.requestIdeas("ana", party)
    answers = [
      () => reply(outfit([DRESS, 4], "Good"), outfit([TOP, JEANS], "Bad")),
      () => reply(outfit([TOP, JEANS], "Bad")),
    ]
    await app.runIdeas("ana")
    expect(view().request?.status).toBe("idle")
    expect(view().ideas.map((i) => i.title)).toEqual(["Good"])
  })

  it("never stacks a dress, trousers or a skirt, unless asked to", async () => {
    await add("Skirt", "Bottoms")
    // The newest of a type comes first, and the shoes move to 5 and 6.
    const SKIRT = 3
    const JEANS = 4
    const ask = async (pieces: number[], pins: string[] = []) => {
      app.requestIdeas("ana", { ...party, pins })
      answers = [() => reply(outfit(pieces)), () => reply(outfit(pieces))]
      sent = []
      await app.runIdeas("ana")
      return view().request?.status
    }
    for (const stacked of [
      [DRESS, JEANS, SKIRT, 5],
      [DRESS, JEANS, 5],
      [DRESS, SKIRT, 5],
      [TOP, JEANS, SKIRT, 5],
    ]) {
      expect(await ask(stacked), String(stacked)).toBe("clash")
      expect(sent[1].text).toContain("Use only one of them")
    }
    expect(await ask([DRESS, 5])).toBe("idle")
    expect(await ask([TOP, SKIRT, 5])).toBe("idle")
    await add("Black tights", "Accessories")
    const TIGHTS = 7
    expect(await ask([DRESS, TIGHTS, 5])).toBe("idle")
    expect(await ask([TOP, SKIRT, TIGHTS, 5])).toBe("idle")
    expect(await ask([DRESS, JEANS, 5], [ids.dress, ids.jeans])).toBe("idle")
    app.requestIdeas("ana", {
      kind: "change",
      ideaId: view().ideas[0].id,
      change: "Skirt over the jeans",
      dare: "easy",
    })
    answers = [() => reply(outfit([TOP, JEANS, SKIRT, 5]))]
    await app.runIdeas("ana")
    expect(view().request?.status).toBe("idle")
  })

  it("wants a top under a jacket, unless a change takes it off", async () => {
    await add("Suit jacket", "Jackets")
    const JACKET = 4 // The shoes move to 5 and 6.
    const ask = async (...pieces: number[]) => {
      app.requestIdeas("ana", party)
      answers = [() => reply(outfit(pieces)), () => reply(outfit(pieces))]
      await app.runIdeas("ana")
      return view().request?.status
    }
    expect(await ask(JACKET, JEANS, 5)).toBe("noTop")
    expect(await ask(DRESS, JACKET, 5)).toBe("idle")
    app.requestIdeas("ana", {
      kind: "change",
      ideaId: view().ideas[0].id,
      change: "Pants, and no shirt",
      dare: "easy",
    })
    answers = [() => reply(outfit([JACKET, JEANS, 5]))]
    await app.runIdeas("ana")
    expect(view().request?.status).toBe("idle")
    expect(await ask(JACKET, TOP, JEANS, 5)).toBe("idle")

    app.updatePiece("ana", ids.top, {
      name: "Top",
      category: "Tops",
      details: "",
      formality: null,
      warmth: null,
      available: false,
    })
    // Without the top, the others move up one.
    expect(await ask(JACKET - 1, JEANS - 1, 5)).toBe("idle")
  })

  it("keeps to what the ideas on screen were built around", async () => {
    const pinsLine = "MUST INCLUDE in every outfit: 1\n"
    const more = async (...pieces: number[]) => {
      sent = []
      expect(app.requestIdeas("ana", { kind: "more", dare: "easy" })).toBeNull()
      answers = [() => reply(outfit(pieces))]
      await app.runIdeas("ana")
      expect(view().request?.status).toBe("idle")
      expect(sent[0].text).toContain(pinsLine)
      expect(sent[0].text).toContain("WEATHER OR SETTING: Snow")
    }
    app.requestIdeas("ana", { ...party, weather: "Snow", pins: [ids.dress] })
    answers = [() => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")
    expect(view().brief).toEqual({ weather: "Snow", pins: [ids.dress] })

    // A newer request that came to nothing doesn't count.
    app.requestIdeas("ana", { ...party, event: "Gym", pins: [ids.top] })
    app.stopIdeas("ana")
    await more(DRESS, 5)

    // A change may take the piece off, and more ideas still have it.
    sent = []
    app.requestIdeas("ana", {
      kind: "change",
      ideaId: view().ideas[0].id,
      change: "No dress",
      dare: "easy",
    })
    answers = [() => reply(outfit([TOP, JEANS]))]
    await app.runIdeas("ana")
    expect(sent[0].text).not.toContain("MUST INCLUDE")
    expect(sent[0].text).toContain("It was built around 1, so that stays")
    expect(view().ideas[0].pieces).toEqual([ids.top, ids.jeans])
    await more(DRESS, TOP, 4)

    // The next event starts afresh.
    app.requestIdeas("ana", { ...party, event: "Lunch" })
    answers = [() => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")
    expect(view().brief).toEqual({ weather: "", pins: [] })
  })

  it("adds more, drops repeats, and says when there is nothing new", async () => {
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")

    app.requestIdeas("ana", { kind: "more", ...brief })
    answers = [
      () => reply(outfit([DRESS, 4]), outfit([JEANS, TOP, 4], "Second")),
    ]
    sent = []
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("do not repeat: 1 + 4\n")
    expect(view().ideas.map((i) => i.title)).toEqual(["A look", "Second"])

    app.requestIdeas("ana", { kind: "more", ...brief })
    answers = Array(2).fill(() => reply(outfit([TOP, JEANS, 4])))
    await app.runIdeas("ana")
    expect(view().request?.status).toBe("exhausted")
    expect(view().ideas).toHaveLength(2)
  })

  it("changes one look in its place and keeps the others", async () => {
    app.requestIdeas("ana", party)
    answers = [
      () => reply(outfit([DRESS, 4], "One"), outfit([TOP, JEANS, 4], "Two")),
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
      answers = Array(2).fill(() => reply(outfit(pieces)))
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
          outfit([TOP, JEANS, 4], "Refused"),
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
      warmth: null,
      available: false,
    })
    app.requestIdeas("ana", { ...party, event: "Dinner" })
    sent = []
    answers = Array(2).fill(() => reply(outfit([1, 2, 3])))
    await app.runIdeas("ana")
    expect(sent[0].text).toMatch(/SAVED.*\n- Loved, for "Party": Dress \+ /)
    expect(sent[0].text).toMatch(
      /TURNED DOWN.*\n- Refused, for "Party": Top \+ Jeans \+ /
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
    answers = [() => reply(outfit([1, 2, 4], "Fresh"))]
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
    expect(view().request?.status).toBe("stopped")
    expect(view().ideas).toEqual([])
    // Not tried a second time, and nothing alarming in the log.
    expect(sent).toHaveLength(1)
    expect(console.error).not.toHaveBeenCalled()
  })

  it("picks a request up again after a restart, without running it twice", async () => {
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([DRESS, 4]))]
    await Promise.all([app.runIdeas("ana"), app.runIdeas("ana")])
    expect(sent).toHaveLength(1)
    expect(view().ideas).toHaveLength(1)
  })

  it("gives as many ideas as asked for, with today's weather nearby", async () => {
    said = { ...PLAIN, ideas: 5 }
    const near = { lat: 25.68661, lon: -100.31611 }
    const parsed = app.ideaInput.parse({ ...party, near })
    app.requestIdeas("ana", parsed)
    answers = [() => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("Build 5 clearly different outfits")
    expect(sent[0].text).toContain(
      "- Sunday 2026-12-27, rain, feels like 9°C in the morning, 15°C in the afternoon, 21°C in the evening, 70% chance of rain or snow\n"
    )
    // Only roughly where they are leaves the server, and it is not kept.
    expect(lookups).toHaveLength(1)
    expect(lookups[0].searchParams.get("latitude")).toBe("25.69")
    expect(lookups[0].searchParams.get("longitude")).toBe("-100.32")
    const { db } = await import("../../lib/db")
    const { ideaRequests } = await import("../../lib/db/schema")
    const kept = JSON.stringify(db().select().from(ideaRequests).all())
    expect(kept).not.toContain("25.6")
    expect(view().ideas[0].day).toMatchObject({
      number: null,
      date: "2026-12-27",
      weather: { sky: "rain", low: 2, high: 8, rain: 70 },
    })

    // More, or a change, is for the same day. Neither reads the event again.
    app.requestIdeas("ana", {
      kind: "change",
      ideaId: view().ideas[0].id,
      change: "flats",
      ...brief,
    })
    sent = []
    answers = [() => reply(outfit([DRESS, 5]))]
    await app.runIdeas("ana")
    app.requestIdeas("ana", { kind: "more", ...brief })
    answers = [() => reply(outfit([TOP, JEANS, 4]))]
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("Sunday 2026-12-27, rain")
    expect(sent[1].text).toContain("Sunday 2026-12-27, rain")
    expect(sent[1].text).toContain("Build 3 clearly")
    expect(view().ideas.map((i) => i.day?.date)).toEqual([
      "2026-12-27",
      "2026-12-27",
    ])
    expect([read, lookups.length]).toEqual([1, 1])
  })

  it("still gives ideas without a location or a working forecast", async () => {
    for (const [near, works, missing] of [
      [null, true, "location"],
      [{ lat: 1, lon: 1 }, false, "failed"],
    ] as const) {
      weatherWorks = works
      app.requestIdeas("ana", { ...party, event: missing, near })
      answers = [() => reply(outfit([DRESS, 4]))]
      await app.runIdeas("ana")
      expect(view().ideas[0].day).toMatchObject({ weather: null, missing })
      expect(sent.at(-1)!.text).toContain("Sunday 2026-12-27, no forecast\n")
    }
  })

  it("asks when a trip is, then plans an outfit for each day", async () => {
    said = { ...PLAIN, trip: true, city: "Paris", country: "FR", days: 3 }
    const trip = { ...party, event: "3 day trip to Paris" }
    app.requestIdeas("ana", { ...trip, near: { lat: 1, lon: 1 } })
    await app.runIdeas("ana")
    expect(view().request).toMatchObject({
      status: "dates",
      trip: { start: null, days: 3 },
    })
    expect([sent.length, lookups.length]).toEqual([0, 0])

    // The last two days are too far ahead, so they go by past years.
    const dates = { from: "2027-01-11", to: "2027-01-13" }
    const badDates = { from: dates.to, to: dates.from }
    expect(app.ideaInput.safeParse({ ...trip, dates: badDates }).success).toBe(
      false
    )
    app.requestIdeas("ana", { ...trip, dates })
    const looks = (...days: number[]) =>
      reply(
        ...[
          [DRESS, 5],
          [TOP, JEANS, 4],
          [DRESS, 4],
        ].map((pieces, i) => outfit(pieces, `Look ${i}`, days[i]))
      )
    // Two outfits for one day and none for another is not a plan.
    answers = [() => looks(1, 1, 3), () => looks(3, 1, 2)]
    await app.runIdeas("ana")
    expect(read).toBe(1)
    expect(lookups[1].searchParams.get("latitude")).toBe("31") // not Texas
    expect(sent).toHaveLength(2)
    expect(sent[0].text).toContain("for each of these days: 1, 2, 3.")
    expect(sent[0].text).toContain("- Day 1, Monday 2027-01-11, Paris, rain")
    expect(sent[0].text).toContain(
      "- Day 2, Tuesday 2027-01-12, Paris, usually cloudy, feels like 4°C in the morning, 4°C in the afternoon, 4°C in the evening, 40% of past years had rain or snow\n"
    )
    expect(
      lookups.slice(2).map((url) => url.searchParams.get("start_date"))
    ).toEqual([2026, 2025, 2024, 2023, 2022].map((year) => `${year}-01-12`))
    expect(view().ideas[0].day?.usual).toBeUndefined()
    expect(view().ideas[2].day?.weather).toMatchObject({ low: 0, high: 10 })
    expect(
      view().ideas.map(({ title, day }) => [title, day?.number, day?.usual])
    ).toEqual([
      ["Look 1", 1, undefined],
      ["Look 2", 2, true],
      ["Look 0", 3, true],
    ])

    // More ideas start with days that have nothing to wear.
    app.rejectIdea("ana", view().ideas[1].id)
    app.requestIdeas("ana", { kind: "more", ...brief })
    sent = []
    answers = [() => reply(outfit([DRESS, TOP, 5], "Extra", 2))]
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("no outfit yet, so start there: 2.")
    expect(view().ideas.at(-1)).toMatchObject({
      title: "Extra",
      day: { number: 2, date: "2027-01-12" },
    })
  })

  it("averages the last five years on record, even for February 29", async () => {
    said = { ...PLAIN, city: "Paris", country: "FR", start: "2028-02-29" }
    app.requestIdeas("ana", party)
    answers = [() => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")
    expect(
      lookups.slice(2).map((url) => url.searchParams.get("end_date"))
    ).toEqual([2026, 2025, 2024, 2023, 2022].map((year) => `${year}-02-28`))
    expect(view().ideas[0].day).toMatchObject({
      date: "2028-02-29",
      usual: true,
    })

    // This year's December 25 is too recent to be on record.
    said = { ...said, start: "2027-12-25" }
    lookups = []
    app.requestIdeas("ana", { ...party, event: "Christmas" })
    answers = [() => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")
    expect(lookups[2].searchParams.get("start_date")).toBe("2025-12-25")

    archiveWorks = false
    app.requestIdeas("ana", { ...party, event: "Christmas dinner" })
    answers = [() => reply(outfit([DRESS, 4]))]
    await app.runIdeas("ana")
    expect(view().ideas[0].day).toMatchObject({
      weather: null,
      missing: "tooFar",
    })
  })

  it("plans a trip without dates, and no longer than two weeks", async () => {
    said = { ...PLAIN, trip: true, city: "Paris", days: 30 }
    app.requestIdeas("ana", { ...party, dates: null })
    answers = [() => reply(outfit([DRESS, 4], "Look", 14))]
    await app.runIdeas("ana")
    expect(sent[0].text).toContain("Build 14 clearly")
    expect(sent[0].text).toContain("- Day 14, Paris, date not known\n")
    expect(lookups).toEqual([])
    expect(view().ideas[0].day).toMatchObject({ number: 14, date: null })

    // Said outright, there is nothing to ask.
    said = { ...said, days: 2, start: "2026-12-28" }
    app.requestIdeas("ana", { ...party, event: "Two days from tomorrow" })
    answers = [() => reply(outfit([TOP, JEANS, 4], "Look", 1))]
    await app.runIdeas("ana")
    expect(view().ideas[0].day?.date).toBe("2026-12-28")
  })

  it("tells the stylist what they answered, and nothing they skipped", async () => {
    const ask = async (event: string) => {
      sent = []
      app.requestIdeas("ana", { ...party, event })
      answers = [() => reply(outfit([DRESS, 4]))]
      await app.runIdeas("ana")
      return sent[0].text
    }
    expect(view().styleAnswers).toBeNull()
    expect(await ask("One")).not.toContain("ABOUT THE PERSON")

    app.saveStyleAnswers("ana", {
      clothes: ["womens"],
      sweater: ["22"],
      taste: ["classic", "other:Like a 70s film"],
      heels: ["low"],
      // From when they had chosen men's clothes.
      shorts: ["28"],
    })
    expect(await ask("Two")).toContain(
      `ABOUT THE PERSON:
- Whose clothes do you mostly wear? Women's
- Below what temperature do you put on a sweater? 22 °C
- How do you like to dress? Classic, Like a 70s film
- How do you feel about heels? Low or block heels only
KEEP IN MIND ALWAYS: `
    )

    app.saveStyleAnswers("ana", {})
    expect(await ask("Three")).not.toContain("ABOUT THE PERSON")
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

it("points out pieces that seldom come up, compared with their kind", async () => {
  await add("Jeans", "Bottoms")
  await add("Bag", "Bags")
  await add("Unseen", "Tops")
  await add("Usual", "Tops")
  // In the order the stylist sees them.
  const [USUAL, UNSEEN, JEANS] = [1, 2, 3]

  app.requestIdeas("ana", party)
  answers = [() => reply(outfit([USUAL, JEANS]))]
  await app.runIdeas("ana")
  expect([USUAL, UNSEEN, JEANS]).toEqual(
    ["Usual", "Unseen", "Jeans"].map(numberOf)
  )
  // Nothing to compare yet.
  expect(sent[0].text).not.toContain("SELDOM SUGGESTED")

  // For another event too. The only bag has nothing to be compared with.
  sent = []
  app.requestIdeas("ana", { ...party, event: "Office" })
  answers = [() => reply(outfit([USUAL, JEANS]))]
  await app.runIdeas("ana")
  expect(sent[0].text).toContain(`SELDOM SUGGESTED SO FAR: ${UNSEEN}. `)

  // A change follows what was asked instead.
  sent = []
  app.requestIdeas("ana", {
    kind: "change",
    ideaId: view().ideas[0].id,
    change: "Another top",
    dare: "fresh",
  })
  answers = [() => reply(outfit([UNSEEN, JEANS]))]
  await app.runIdeas("ana")
  expect(sent[0].text).not.toContain("SELDOM SUGGESTED")

  // It has caught up.
  sent = []
  app.requestIdeas("ana", { ...party, event: "Dinner" })
  answers = [() => reply(outfit([USUAL, JEANS]))]
  await app.runIdeas("ana")
  expect(sent[0].text).not.toContain("SELDOM SUGGESTED")
})

it("plays with the sample clothes while the closet is empty", async () => {
  app.requestIdeas("ana", party)
  answers = [() => reply(outfit([1, numberOf("Gold block heels")]))]
  await app.runIdeas("ana")
  expect(sent[0].images).toBe(0)
  expect(view().ideas[0].pieces).toEqual([
    "sample-emerald-satin-slip-dress",
    "sample-gold-block-heels",
  ])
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
