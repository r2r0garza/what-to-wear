import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, isNotNull, or } from "drizzle-orm"
import { z } from "zod"
import { AiError } from "./ai/types.ts"
import { DARES } from "./categories.ts"
import { db } from "./db/index.ts"
import { ideaRequests, ideas, users } from "./db/schema.ts"
import { currentTips } from "./inspiration.ts"
import {
  needsDates,
  planOccasion,
  readRequest,
  type Occasion,
  type Reading,
} from "./occasion.ts"
import { readPhoto } from "./photos.ts"
import { listPieces, type Piece } from "./pieces.ts"
import { SAMPLE_CLOTHES, type SamplePiece } from "./sample-clothes.ts"
import type { StyleAnswers } from "./style-questions.ts"
import {
  countShoes,
  isComplete,
  OutfitError,
  suggestOutfits,
  type WardrobePiece,
} from "./stylist.ts"

// For "more ideas". How many there are at first depends on what was asked.
const AT_A_TIME = 3
// How many earlier outfits the stylist is told not to repeat.
const REMEMBERED = 40
// How many saved and rejected looks show the stylist their taste.
const LIKED = 8
const DISLIKED = 12
// How many looks back show which pieces the stylist overlooks.
const COUNTED = 100

const dare = z.enum(DARES)

const rounded = (degrees: number) => Math.round(degrees * 100) / 100

export const ideaInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("new"),
    event: z.string().trim().min(1).max(1500),
    today: z.iso.date(),
    // About a kilometer precise, which is plenty for the weather.
    near: z
      .object({
        lat: z.number().min(-90).max(90).transform(rounded),
        lon: z.number().min(-180).max(180).transform(rounded),
      })
      .nullable(),
    dates: z
      .object({ from: z.iso.date(), to: z.iso.date() })
      .refine(({ from, to }) => from <= to)
      .nullish(),
    weather: z.string().trim().max(200),
    pins: z.array(z.string().max(100)).max(20),
    dare,
  }),
  z.object({ kind: z.literal("more"), dare }),
  z.object({
    kind: z.literal("change"),
    ideaId: z.string().max(100),
    change: z.string().trim().min(1).max(300),
    dare,
  }),
])
export type IdeaInput = z.infer<typeof ideaInput>

/** Why a request can't start. No AI call is spent on these. */
export type IdeaRefusal = "busy" | "gone" | "incomplete" | "shoes"

/** What the stylist may choose from: the samples until there are photos. */
function wearable(userId: string) {
  const own = listPieces(userId)
  return (own.length ? own : SAMPLE_CLOTHES).filter((p) => p.available)
}

const requestOf = (userId: string) =>
  db().select().from(ideaRequests).where(eq(ideaRequests.userId, userId)).get()

const shownTo = (userId: string) =>
  and(eq(ideas.userId, userId), eq(ideas.shown, true))

const look = {
  id: ideas.id,
  event: ideas.event,
  day: ideas.day,
  title: ideas.title,
  pieces: ideas.pieces,
  why: ideas.why,
  twist: ideas.twist,
  how: ideas.how,
  gap: ideas.gap,
  savedAt: ideas.savedAt,
  rejectedAt: ideas.rejectedAt,
  wornOn: ideas.wornOn,
  mannequinId: ideas.mannequinId,
  mannequinStatus: ideas.mannequinStatus,
}

const savedBy = (userId: string) =>
  db()
    .select(look)
    .from(ideas)
    .where(and(eq(ideas.userId, userId), isNotNull(ideas.savedAt)))
    .orderBy(desc(ideas.savedAt))

const rejectedBy = (userId: string) =>
  db()
    .select(look)
    .from(ideas)
    .where(and(eq(ideas.userId, userId), isNotNull(ideas.rejectedAt)))
    .orderBy(desc(ideas.rejectedAt))

export const savedLooks = (userId: string) => savedBy(userId).all()
export const rejectedLooks = (userId: string) => rejectedBy(userId).all()

const latestIdea = (userId: string) =>
  db()
    .select({ event: ideas.event, brief: ideas.brief })
    .from(ideas)
    .where(eq(ideas.userId, userId))
    .orderBy(desc(ideas.createdAt))
    .limit(1)
    .get()

export function ideasView(userId: string) {
  const request = requestOf(userId)
  return {
    ...db()
      .select({
        styleNotes: users.styleNotes,
        styleAnswers: users.styleAnswers,
      })
      .from(users)
      .where(eq(users.id, userId))
      .get()!,
    request: request && {
      kind: request.kind,
      event: request.event,
      weather: request.weather,
      dare: request.dare,
      pins: request.pins,
      ideaId: request.ideaId,
      status: request.status,
      startedAt: request.startedAt.getTime(),
      // What is known of a trip whose dates are needed.
      trip:
        request.status === "dates" && request.reading
          ? { start: request.reading.start, days: request.reading.days }
          : null,
    },
    // Rejected ones too, so that can be undone until new ideas replace them.
    ideas: db()
      .select(look)
      .from(ideas)
      .where(shownTo(userId))
      .orderBy(asc(ideas.position))
      .all(),
    // What "more ideas" goes by.
    brief: latestIdea(userId)?.brief ?? null,
    savedCount: savedLooks(userId).length,
    rejectedCount: rejectedLooks(userId).length,
  }
}

export type IdeasView = ReturnType<typeof ideasView>
export type Idea = IdeasView["ideas"][number]

export const saveStyleNotes = (userId: string, styleNotes: string) =>
  db().update(users).set({ styleNotes }).where(eq(users.id, userId)).run()

export const saveStyleAnswers = (userId: string, styleAnswers: StyleAnswers) =>
  db().update(users).set({ styleAnswers }).where(eq(users.id, userId)).run()

const changeLook = (
  userId: string,
  id: string,
  set: Partial<typeof ideas.$inferInsert>
) =>
  db()
    .update(ideas)
    .set(set)
    .where(and(eq(ideas.userId, userId), eq(ideas.id, id)))
    .run()

export const saveLook = (userId: string, id: string) =>
  changeLook(userId, id, { savedAt: new Date() })

export const unsaveLook = (userId: string, id: string) =>
  changeLook(userId, id, { savedAt: null })

export const rejectIdea = (userId: string, id: string) =>
  changeLook(userId, id, { rejectedAt: new Date() })

/** Back among the ideas on screen: in its old place, or else at the end. */
export function unrejectIdea(userId: string, id: string) {
  const shown = db().select().from(ideas).where(shownTo(userId)).all()
  changeLook(userId, id, {
    rejectedAt: null,
    ...(!shown.some((idea) => idea.id === id) && {
      shown: true,
      position: Math.max(-1, ...shown.map((idea) => idea.position)) + 1,
    }),
  })
}

export const wornDate = z.iso.date().nullable()

export const wearLook = (userId: string, id: string, wornOn: string | null) =>
  changeLook(userId, id, { wornOn })

/** Notes down what was asked. runIdeas then does the work. */
export function requestIdeas(
  userId: string,
  input: IdeaInput
): IdeaRefusal | null {
  const last = requestOf(userId)
  if (last?.status === "pending") return "busy"
  // Ideas on screen keep what they were for, even if a newer request failed.
  const about =
    input.kind === "new"
      ? { event: input.event, brief: input }
      : input.kind === "more"
        ? latestIdea(userId)
        : db()
            .select({ event: ideas.event, brief: ideas.brief })
            .from(ideas)
            .where(and(shownTo(userId), eq(ideas.id, input.ideaId)))
            .get()
  if (!about) return "gone"
  const { event } = about
  const { weather, pins } = about.brief ?? { weather: "", pins: [] }

  const pieces = wearable(userId)
  const pinned = pieces.filter((p) => pins.includes(p.id))
  if (!isComplete(pieces)) return "incomplete"
  if (countShoes(pinned) > 1) return "shoes"

  const row = {
    runId: randomUUID(),
    kind: input.kind,
    event,
    weather,
    dare: input.dare,
    pins: pinned.map((p) => p.id),
    ideaId: input.kind === "change" ? input.ideaId : null,
    change: input.kind === "change" ? input.change : "",
    asked:
      input.kind === "new"
        ? { today: input.today, near: input.near, dates: input.dates }
        : null,
    // With the dates filled in, there is no need to read the event again.
    reading:
      input.kind === "new" &&
      input.dates !== undefined &&
      last?.status === "dates" &&
      last.event === event
        ? last.reading
        : null,
    status: "pending" as const,
    startedAt: new Date(),
  }
  db()
    .insert(ideaRequests)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: ideaRequests.userId, set: row })
    .run()
  return null
}

// On globalThis because Next.js may load this file once per kind of route.
const shared = globalThis as { __ideaRuns?: Map<string, AbortController> }
const running = (shared.__ideaRuns ??= new Map())

export function stopIdeas(userId: string) {
  const request = requestOf(userId)
  if (request?.status !== "pending") return
  db()
    .update(ideaRequests)
    .set({ status: "stopped", asked: null })
    .where(eq(ideaRequests.userId, userId))
    .run()
  running.get(request.runId)?.abort()
}

type Request = NonNullable<ReturnType<typeof requestOf>>

/** What the ideas are for, or what is known of a trip that needs its dates. */
async function understand(
  { userId, kind, event, asked, reading, occasion }: Request,
  signal: AbortSignal
): Promise<Occasion | { needsDates: Reading } | null> {
  // The ideas on screen may include one brought back from another event.
  if (kind !== "new" || !asked) {
    return occasion?.event === event ? occasion : null
  }
  const said =
    reading ?? (await readRequest(userId, event, asked.today, signal))
  if (needsDates(said, asked)) return { needsDates: said }
  return planOccasion(event, said, asked, signal)
}

export const withPhotos = (
  pieces: (Piece | SamplePiece)[]
): Promise<WardrobePiece[]> =>
  Promise.all(
    pieces.map(async (p) => ({
      ...p,
      // The real photo: a cleaned-up one could have the color wrong.
      photo:
        "drawing" in p
          ? null
          : await readPhoto(p.id, "thumb").catch(() => null),
    }))
  )

/** What shows the stylist their taste: past looks, and tips they approved. */
export function tasteOf(userId: string) {
  // Names, since some of these pieces may be in the laundry.
  const names = new Map(listPieces(userId).map((p) => [p.id, p.name]))
  const taste = (looks: Idea[]) =>
    looks.map(({ title, event, pieces }) => ({
      title,
      event: event.slice(0, 100),
      pieces: pieces.flatMap((id) => names.get(id) || []),
    }))
  return {
    liked: taste(savedBy(userId).limit(LIKED).all()),
    disliked: taste(rejectedBy(userId).limit(DISLIKED).all()),
    tips: currentTips(userId),
  }
}

/** Pieces in under half as many recent looks as is average for their kind. */
function overlookedOf(userId: string, wardrobe: WardrobePiece[]) {
  const looks = db()
    .select({ pieces: ideas.pieces })
    .from(ideas)
    .where(eq(ideas.userId, userId))
    .orderBy(desc(ideas.createdAt))
    .limit(COUNTED)
    .all()
  const uses = (id: string) =>
    looks.filter(({ pieces }) => pieces.includes(id)).length
  const counted = wardrobe.map((p) => ({ ...p, uses: uses(p.id) }))
  return counted
    .filter(({ category, uses }) => {
      const kind = counted.filter((p) => p.category === category)
      const total = kind.reduce((sum, p) => sum + p.uses, 0)
      return uses * 2 < total / kind.length
    })
    .map((p) => p.id)
}

async function findIdeas(
  request: Request,
  occasion: Occasion | null,
  signal: AbortSignal
) {
  const { userId, kind, event } = request
  const view = ideasView(userId)
  const wardrobe = await withPhotos(wearable(userId))
  // A change may lead back to an earlier look, since that is what was asked
  // for. It only has to differ from the look being changed.
  const changing = kind === "change"
  const seen = db()
    .select({
      id: ideas.id,
      pieces: ideas.pieces,
      title: ideas.title,
      day: ideas.day,
      rejectedAt: ideas.rejectedAt,
    })
    .from(ideas)
    .where(
      and(
        eq(ideas.userId, userId),
        changing
          ? eq(ideas.id, request.ideaId!)
          : or(eq(ideas.event, event), isNotNull(ideas.rejectedAt))
      )
    )
    .orderBy(desc(ideas.createdAt))
    .limit(REMEMBERED)
    .all()
  // One may have gone to the laundry since.
  const pins = request.pins.filter((id) => wardrobe.some((p) => p.id === id))
  const days = changing
    ? seen[0].day
      ? [seen[0].day]
      : []
    : (occasion?.days ?? [])
  const count = changing
    ? 1
    : kind === "new" && occasion
      ? occasion.count
      : AT_A_TIME
  const dayByDay = kind === "new" && occasion?.trip && count === days.length
  const dressed = view.ideas
    .filter((idea) => idea.event === event && !idea.rejectedAt)
    .map((idea) => idea.day?.number)
  const { outfits } = await suggestOutfits(
    userId,
    {
      wardrobe,
      event,
      weather: request.weather,
      days,
      daysToFill: dayByDay ? days.map((day) => day.number!) : [],
      daysLeft:
        kind === "more" && occasion?.trip
          ? days.flatMap(({ number }) =>
              number && !dressed.includes(number) ? number : []
            )
          : [],
      styleNotes: view.styleNotes,
      styleAnswers: view.styleAnswers ?? {},
      dare: request.dare,
      // A change may ask to take one off.
      pins: changing ? [] : pins,
      overlooked: changing ? [] : overlookedOf(userId, wardrobe),
      seen: seen.map((idea) => idea.pieces),
      // Asked afresh, an earlier idea is better than none. Not a rejected one.
      never: seen
        .filter((idea) => kind !== "new" || idea.rejectedAt)
        .map((idea) => idea.pieces),
      // A change follows what was asked, not what was liked before.
      ...(changing ? { liked: [], disliked: [], tips: [] } : tasteOf(userId)),
      count,
      change: changing
        ? { ...seen[0], request: request.change, builtAround: pins }
        : undefined,
    },
    signal
  )
  return outfits
    .toSorted((a, b) => (a.day ?? 0) - (b.day ?? 0))
    .map(({ day, ...outfit }) => ({
      ...outfit,
      day: days.find((d) => d.number === day) ?? days[0] ?? null,
    }))
}

/**
 * Answers the waiting request, if there is one. Safe to call at any time. What
 * was on screen stays until there is something to put in its place.
 */
export async function runIdeas(userId: string) {
  const request = requestOf(userId)
  if (request?.status !== "pending" || running.has(request.runId)) return
  const { runId, kind, event, ideaId } = request
  const controller = new AbortController()
  running.set(runId, controller)

  // Only while this run is still the one being waited for.
  const finish = (
    status: Request["status"],
    keep: Partial<Pick<Request, "reading" | "occasion">> = {},
    save?: (
      tx: Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0]
    ) => void
  ) =>
    db().transaction((tx) => {
      const { changes } = tx
        .update(ideaRequests)
        .set({ status, asked: null, ...keep })
        .where(
          and(eq(ideaRequests.runId, runId), eq(ideaRequests.status, "pending"))
        )
        .run()
      if (changes) save?.(tx)
    })

  try {
    const occasion = await understand(request, controller.signal)
    if (occasion && "needsDates" in occasion) {
      return finish("dates", { reading: occasion.needsDates })
    }
    const found = await findIdeas(request, occasion, controller.signal)
    if (!found.length) return finish("exhausted")
    finish("idle", kind === "new" ? { occasion } : {}, (tx) => {
      const shown = tx.select().from(ideas).where(shownTo(userId)).all()
      const replaced = shown.find((idea) => idea.id === ideaId)
      if (kind !== "more") {
        tx.update(ideas)
          .set({ shown: false })
          .where(
            and(
              shownTo(userId),
              kind === "change" ? eq(ideas.id, ideaId!) : undefined
            )
          )
          .run()
      }
      const first =
        kind === "new"
          ? 0
          : (replaced?.position ??
            Math.max(-1, ...shown.map((idea) => idea.position)) + 1)
      tx.insert(ideas)
        .values(
          found.map((outfit, i) => ({
            ...outfit,
            id: randomUUID(),
            userId,
            event,
            brief: { weather: request.weather, pins: request.pins },
            position: first + i,
          }))
        )
        .run()
    })
  } catch (error) {
    if (controller.signal.aborted) return
    const known = error instanceof AiError || error instanceof OutfitError
    if (!known) console.error("Ideas failed:", error)
    finish(known ? error.code : "failed")
  } finally {
    running.delete(runId)
  }
}
