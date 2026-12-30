import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { beforeAll, expect, it } from "vitest"

const dir = mkdtempSync(path.join(tmpdir(), "wear-unit-"))
process.env.DATA_DIR = dir

const photo = readFileSync(new URL("../fixtures/sideways.jpg", import.meta.url))
const edit = {
  name: "Red dress",
  category: "Dresses",
  details: "",
  formality: "smart",
  warmth: null,
  available: false,
} as const

let pieces: typeof import("../../lib/pieces")

beforeAll(async () => {
  const { runMigrations } = await import("../../lib/db/migrate")
  const { users } = await import("../../lib/db/schema")
  runMigrations()
  runMigrations() // Safe to repeat.
  const { db } = await import("../../lib/db")
  for (const id of ["ana", "ben"]) {
    db().insert(users).values({ id, name: id, passwordHash: "x" }).run()
  }
  pieces = await import("../../lib/pieces")
})

it("keeps each account's closet to itself", async () => {
  const id = await pieces.addPiece("ana", photo)

  expect(pieces.listPieces("ben")).toEqual([])
  expect(pieces.findPiece("ben", id)).toBeUndefined()
  expect(pieces.updatePiece("ben", id, edit)).toBe(false)
  await pieces.removePiece("ben", id)

  expect(pieces.findPiece("ana", id)).toBeDefined()
  expect(readdirSync(path.join(dir, "photos"))).toHaveLength(2)

  expect(pieces.updatePiece("ana", id, edit)).toBe(true)
  expect(pieces.listPieces("ana")).toEqual([
    {
      id,
      ...edit,
      correction: "",
      describeStatus: "done",
      cleanStatus: "idle",
      cleanId: null,
      showClean: true,
    },
  ])

  // Only jackets and knitwear have a warmth, so it goes when the type changes.
  const warmth = () => pieces.listPieces("ana")[0].warmth
  const coat = { ...edit, category: "Jackets", warmth: "warm" } as const
  pieces.updatePiece("ana", id, coat)
  expect(warmth()).toBe("warm")
  pieces.updatePiece("ana", id, { ...coat, category: "Tops" })
  expect(warmth()).toBeNull()

  await pieces.removePiece("ana", id)
  expect(pieces.listPieces("ana")).toEqual([])
  expect(readdirSync(path.join(dir, "photos"))).toEqual([])
})

it("leaves nothing behind when an upload is refused", async () => {
  await expect(pieces.addPiece("ana", Buffer.from("nope"))).rejects.toThrow()
  expect(pieces.listPieces("ana")).toEqual([])
  expect(readdirSync(path.join(dir, "photos"))).toEqual([])
})
