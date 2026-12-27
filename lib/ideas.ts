import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, isNotNull, or } from "drizzle-orm"
import { z } from "zod"
import { AiError } from "./ai/types.ts"
import { DARES } from "./categories.ts"
import { db } from "./db/index.ts"
import { ideaRequests, ideas, users } from "./db/schema.ts"
import { readPhoto } from "./photos.ts"
import { listPieces } from "./pieces.ts"
import { SAMPLE_CLOTHES } from "./sample-clothes.ts"
import {
  countShoes,
  isComplete,
  suggestOutfits,
  type WardrobePiece,
} from "./stylist.ts"

const AT_A_TIME = 3
// How many earlier outfits the stylist is told not to repeat.
const REMEMBERED = 40
// How many saved and rejected looks show the stylist their taste.
const LIKED = 8
const DISLIKED = 12

const settings = {
  weather: z.string().trim().max(200),
  dare: z.enum(DARES),
  pins: z.array(z.string().max(100)).max(20),
}

export const ideaInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("new"),
    event: z.string().trim().min(1).max(1500),
    ...settings,
  }),
  z.object({ kind: z.literal("more"), ...settings }),
  z.object({
    kind: z.literal("change"),
    ideaId: z.string().max(100),
    change: z.string().trim().min(1).max(300),
    ...settings,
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
  title: ideas.title,
  pieces: ideas.pieces,
  why: ideas.why,
  twist: ideas.twist,
  how: ideas.how,
  gap: ideas.gap,
  savedAt: ideas.savedAt,
  rejectedAt: ideas.rejectedAt,
  wornOn: ideas.wornOn,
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
    .select({ event: ideas.event })
    .from(ideas)
    .where(eq(ideas.userId, userId))
    .orderBy(desc(ideas.createdAt))
    .limit(1)
    .get()

export function ideasView(userId: string) {
  const request = requestOf(userId)
  return {
    styleNotes: db()
      .select({ notes: users.styleNotes })
      .from(users)
      .where(eq(users.id, userId))
      .get()!.notes,
    request: request && {
      kind: request.kind,
      event: request.event,
      weather: request.weather,
      dare: request.dare,
      pins: request.pins,
      ideaId: request.ideaId,
      status: request.status,
      startedAt: request.startedAt.getTime(),
    },
    // Rejected ones too, so that can be undone until new ideas replace them.
    ideas: db()
      .select(look)
      .from(ideas)
      .where(shownTo(userId))
      .orderBy(asc(ideas.position))
      .all(),
    savedCount: savedLooks(userId).length,
    rejectedCount: rejectedLooks(userId).length,
  }
}

export type IdeasView = ReturnType<typeof ideasView>
export type Idea = IdeasView["ideas"][number]

export const saveStyleNotes = (userId: string, styleNotes: string) =>
  db().update(users).set({ styleNotes }).where(eq(users.id, userId)).run()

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
  // Ideas on screen keep their own event, even if a newer request failed.
  const event =
    input.kind === "new"
      ? input.event
      : input.kind === "more"
        ? latestIdea(userId)?.event
        : db()
            .select({ event: ideas.event })
            .from(ideas)
            .where(and(shownTo(userId), eq(ideas.id, input.ideaId)))
            .get()?.event
  if (!event) return "gone"

  const pieces = wearable(userId)
  const pinned = pieces.filter((p) => input.pins.includes(p.id))
  if (!isComplete(pieces)) return "incomplete"
  if (countShoes(pinned) > 1) return "shoes"

  const row = {
    runId: randomUUID(),
    kind: input.kind,
    event,
    weather: input.weather,
    dare: input.dare,
    pins: pinned.map((p) => p.id),
    ideaId: input.kind === "change" ? input.ideaId : null,
    change: input.kind === "change" ? input.change : "",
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
    .set({ status: "idle" })
    .where(eq(ideaRequests.userId, userId))
    .run()
  running.get(request.runId)?.abort()
}

async function findIdeas(
  request: NonNullable<ReturnType<typeof requestOf>>,
  signal: AbortSignal
) {
  const { userId, kind, event, pins } = request
  const wardrobe: WardrobePiece[] = await Promise.all(
    wearable(userId).map(async (p) => ({
      ...p,
      // The real photo: a cleaned-up one could have the color wrong.
      photo:
        "drawing" in p
          ? null
          : await readPhoto(p.id, "thumb").catch(() => null),
    }))
  )
  // A change may lead back to an earlier look, since that is what was asked
  // for. It only has to differ from the look being changed.
  const changing = kind === "change"
  const seen = db()
    .select({ id: ideas.id, pieces: ideas.pieces, title: ideas.title })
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
  // Names, since some of these pieces may be in the laundry. A change follows
  // what was asked, not what was liked before.
  const names = new Map(listPieces(userId).map((p) => [p.id, p.name]))
  const taste = (
    looks: { title: string; event: string; pieces: string[] }[]
  ) =>
    changing
      ? []
      : looks.map(({ title, event, pieces }) => ({
          title,
          event: event.slice(0, 100),
          pieces: pieces.flatMap((id) => names.get(id) || []),
        }))
  return suggestOutfits(
    userId,
    {
      wardrobe,
      event,
      weather: request.weather,
      styleNotes: ideasView(userId).styleNotes,
      dare: request.dare,
      // One may have gone to the laundry since.
      pins: pins.filter((id) => wardrobe.some((p) => p.id === id)),
      seen: seen.map((idea) => idea.pieces),
      liked: taste(savedBy(userId).limit(LIKED).all()),
      disliked: taste(rejectedBy(userId).limit(DISLIKED).all()),
      count: changing ? 1 : AT_A_TIME,
      change: changing ? { ...seen[0], request: request.change } : undefined,
    },
    signal
  )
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
    status: (typeof ideaRequests.$inferSelect)["status"],
    save?: (
      tx: Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0]
    ) => void
  ) =>
    db().transaction((tx) => {
      const { changes } = tx
        .update(ideaRequests)
        .set({ status })
        .where(
          and(eq(ideaRequests.runId, runId), eq(ideaRequests.status, "pending"))
        )
        .run()
      if (changes) save?.(tx)
    })

  try {
    const found = await findIdeas(request, controller.signal)
    if (!found.length) return finish("exhausted")
    finish("idle", (tx) => {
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
            position: first + i,
          }))
        )
        .run()
    })
  } catch (error) {
    if (controller.signal.aborted) return
    if (!(error instanceof AiError)) console.error("Ideas failed:", error)
    finish(error instanceof AiError ? error.code : "failed")
  } finally {
    running.delete(runId)
  }
}
