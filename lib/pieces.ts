import { randomUUID } from "node:crypto"
import { and, count, desc, eq, isNull, ne, notInArray } from "drizzle-orm"
import { z } from "zod"
import { activeCleaner } from "./ai/settings.ts"
import { CATEGORIES, FORMALITIES, hasWarmth, WARMTHS } from "./categories.ts"
import { db } from "./db/index.ts"
import { pieces, tryouts } from "./db/schema.ts"
import { deletePhoto, processPhoto, savePhoto } from "./photos.ts"

export const MAX_PIECES = 1000

export class ClosetFullError extends Error {}

const owned = (userId: string, id: string) =>
  and(eq(pieces.id, id), eq(pieces.userId, userId))

export const pieceColumns = {
  id: pieces.id,
  name: pieces.name,
  category: pieces.category,
  details: pieces.details,
  correction: pieces.correction,
  formality: pieces.formality,
  warmth: pieces.warmth,
  available: pieces.available,
  describeStatus: pieces.describeStatus,
  cleanStatus: pieces.cleanStatus,
  cleanId: pieces.cleanId,
  showClean: pieces.showClean,
}

/** What someone owns, so nothing they are only thinking of buying. */
export function listPieces(userId: string) {
  return db()
    .select(pieceColumns)
    .from(pieces)
    .leftJoin(tryouts, eq(tryouts.pieceId, pieces.id))
    .where(and(eq(pieces.userId, userId), isNull(tryouts.pieceId)))
    .orderBy(desc(pieces.createdAt))
    .all()
    .sort(
      (a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category)
    )
}

export type Piece = ReturnType<typeof listPieces>[number]

export const findPiece = (userId: string, id: string) =>
  db()
    .select({ cleanId: pieces.cleanId })
    .from(pieces)
    .where(owned(userId, id))
    .get()

/** Saves a photo as a piece of theirs, or as one they may buy. */
export async function addPiece(
  userId: string,
  upload: Buffer,
  considering = false
) {
  const total = db()
    .select({ n: count() })
    .from(pieces)
    .where(eq(pieces.userId, userId))
    .get()
  if (total && total.n >= MAX_PIECES) throw new ClosetFullError()

  const photo = await processPhoto(upload)
  const id = randomUUID()
  try {
    await savePhoto(id, photo)
    db().transaction((tx) => {
      tx.insert(pieces)
        .values({
          id,
          userId,
          describeStatus: "pending",
          // Not worth the wait or the cost before it is bought.
          cleanStatus: activeCleaner() && !considering ? "pending" : "idle",
        })
        .run()
      if (considering) tx.insert(tryouts).values({ pieceId: id }).run()
    })
  } catch (error) {
    await deletePhoto(id)
    throw error
  }
  return id
}

export const pieceEdit = z.object({
  name: z.string().trim().max(80),
  category: z.enum(CATEGORIES),
  details: z.string().trim().max(300),
  formality: z.enum(FORMALITIES).nullable(),
  warmth: z.enum(WARMTHS).nullable(),
  available: z.boolean(),
})

export type PieceEdit = z.infer<typeof pieceEdit>

export const updatePiece = (userId: string, id: string, edit: PieceEdit) =>
  db()
    .update(pieces)
    .set({
      ...edit,
      warmth: hasWarmth(edit.category) ? edit.warmth : null,
      // A name typed by hand settles it. The AI no longer needs to.
      ...(edit.name && { describeStatus: "done" }),
    })
    .where(owned(userId, id))
    .run().changes > 0

/** Queues one piece for the AI, or every piece it could not describe. */
export const requestDescription = (userId: string, id?: string) =>
  db()
    .update(pieces)
    .set({ describeStatus: "pending" })
    .where(
      id
        ? owned(userId, id)
        : and(
            eq(pieces.userId, userId),
            notInArray(pieces.describeStatus, ["pending", "done"])
          )
    )
    .run()

/** Queues one photo to be cleaned up, or every one that failed. */
export const requestCleanUp = (userId: string, id?: string) =>
  db()
    .update(pieces)
    .set({ cleanStatus: "pending" })
    .where(
      id
        ? owned(userId, id)
        : and(
            eq(pieces.userId, userId),
            notInArray(pieces.cleanStatus, ["pending", "idle"])
          )
    )
    .run()

/** Settles for the photos as they are, where cleaning up failed. */
export const dismissCleanUps = (userId: string) =>
  db()
    .update(pieces)
    .set({ cleanStatus: "idle" })
    .where(and(eq(pieces.userId, userId), ne(pieces.cleanStatus, "pending")))
    .run()

/** Chooses between the cleaned-up picture and the real photo. */
export const chooseClean = (userId: string, id: string, showClean: boolean) =>
  db().update(pieces).set({ showClean }).where(owned(userId, id)).run()

export async function removePiece(userId: string, id: string) {
  const removed = db()
    .delete(pieces)
    .where(owned(userId, id))
    .returning({ cleanId: pieces.cleanId })
    .get()
  if (!removed) return
  await deletePhoto(id)
  if (removed.cleanId) await deletePhoto(removed.cleanId, "webp")
}
