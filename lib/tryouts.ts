// Pieces someone is thinking of buying: what they would go with, before they
// are part of the closet.
import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, ne } from "drizzle-orm"
import { activeCleaner } from "./ai/settings.ts"
import { AiError } from "./ai/types.ts"
import { db } from "./db/index.ts"
import { ideas, pieces, tryouts, users } from "./db/schema.ts"
import { tasteOf, withPhotos } from "./ideas.ts"
import { listPieces, pieceColumns } from "./pieces.ts"
import { isComplete, OutfitError, suggestOutfits } from "./stylist.ts"

const LOOKS = 10

const tryoutsOf = (userId: string) =>
  db()
    .select({ piece: pieceColumns, tryout: tryouts })
    .from(tryouts)
    .innerJoin(pieces, eq(pieces.id, tryouts.pieceId))
    .$dynamic()
    .where(eq(pieces.userId, userId))

export const listTryouts = (userId: string) =>
  tryoutsOf(userId).orderBy(desc(pieces.createdAt)).all()

export type Tryout = ReturnType<typeof listTryouts>[number]

const findTryout = (userId: string, id: string) =>
  tryoutsOf(userId)
    .where(and(eq(pieces.userId, userId), eq(pieces.id, id)))
    .get()

/** Looks for outfits again, for an event or for a bit of everything. */
export function tryAgain(userId: string, id: string, event: string) {
  const found = findTryout(userId, id)
  if (!found || found.tryout.status === "pending") return
  db().transaction((tx) => {
    tx.update(tryouts)
      .set({ event, status: "pending", startedAt: new Date() })
      .where(eq(tryouts.pieceId, id))
      .run()
    if (found.piece.describeStatus !== "done") {
      tx.update(pieces)
        .set({ describeStatus: "pending" })
        .where(eq(pieces.id, id))
        .run()
    }
  })
}

/** Describes it again from what they say it is, then looks for outfits again. */
export function correct(userId: string, id: string, correction: string) {
  const found = findTryout(userId, id)
  if (!found || found.tryout.status === "pending") return
  db().transaction((tx) => {
    tx.update(pieces)
      .set({ correction, describeStatus: "pending" })
      .where(eq(pieces.id, id))
      .run()
    tx.update(tryouts)
      // Its outfits were for something it is not.
      .set({ status: "pending", startedAt: new Date(), looks: [] })
      .where(eq(tryouts.pieceId, id))
      .run()
  })
}

/** Moves it into the closet, along with its outfits if they want those. */
export function buy(userId: string, id: string, keepLooks: boolean) {
  const found = findTryout(userId, id)
  if (!found) return
  db().transaction((tx) => {
    tx.delete(tryouts).where(eq(tryouts.pieceId, id)).run()
    if (activeCleaner()) {
      tx.update(pieces)
        .set({ cleanStatus: "pending" })
        .where(eq(pieces.id, id))
        .run()
    }
    const { looks } = found.tryout
    if (!keepLooks || !looks.length) return
    const now = Date.now()
    tx.insert(ideas)
      .values(
        looks.map((look, i) => ({
          ...look,
          id: randomUUID(),
          userId,
          shown: false,
          position: i,
          // Saved looks show the latest first, so this keeps their order.
          savedAt: new Date(now - i),
        }))
      )
      .run()
  })
}

async function judge(userId: string, { piece, tryout }: Tryout) {
  const finish = (set: Partial<typeof tryouts.$inferInsert>) =>
    db().update(tryouts).set(set).where(eq(tryouts.pieceId, piece.id)).run()
  try {
    if (piece.describeStatus !== "done" && piece.describeStatus !== "pending")
      return finish({ status: piece.describeStatus })
    // Clothes in the laundry are still theirs, so they count here.
    const own = listPieces(userId)
    if (!own.length || !isComplete([...own, piece]))
      return finish({
        status: "incomplete",
        verdict: "",
        rating: null,
        similar: [],
        looks: [],
      })

    const person = db().select().from(users).where(eq(users.id, userId)).get()!
    const { outfits, ...purchase } = await suggestOutfits(
      userId,
      {
        wardrobe: await withPhotos([piece, ...own]),
        considering: piece.id,
        pins: [piece.id],
        event: tryout.event,
        weather: "",
        days: [],
        daysToFill: [],
        daysLeft: [],
        styleNotes: person.styleNotes,
        styleAnswers: person.styleAnswers ?? {},
        dare: "fresh",
        ...tasteOf(userId),
        seen: [],
        never: [],
        count: LOOKS,
      },
      // Nobody stops these. Removing the piece leaves nothing to update.
      new AbortController().signal
    )
    finish({
      status: "done",
      ...purchase,
      looks: outfits.map(
        ({ title, occasion, pieces, why, twist, how, gap }) => ({
          id: randomUUID(),
          event: occasion || tryout.event,
          title,
          pieces,
          why,
          twist,
          how,
          gap,
        })
      ),
    })
  } catch (error) {
    const known = error instanceof AiError
    if (!known && !(error instanceof OutfitError))
      console.error("Trying on failed:", error)
    finish({
      status: known
        ? error.code
        : error instanceof OutfitError
          ? "invalid"
          : "failed",
    })
  }
}

// On globalThis because Next.js may load this file once per kind of route.
const shared = globalThis as { __judging?: Set<string> }
const running = (shared.__judging ??= new Set())

/** Tries on everything waiting for it. Does nothing while already running. */
export async function judgePending(userId: string) {
  if (running.has(userId)) return
  running.add(userId)
  try {
    for (;;) {
      const next = tryoutsOf(userId)
        .where(
          and(
            eq(pieces.userId, userId),
            eq(tryouts.status, "pending"),
            ne(pieces.describeStatus, "pending")
          )
        )
        .orderBy(asc(tryouts.startedAt))
        .limit(1)
        .get()
      if (!next) return
      await judge(userId, next)
    }
  } finally {
    running.delete(userId)
  }
}
