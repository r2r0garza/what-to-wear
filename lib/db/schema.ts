import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { AI_ERRORS, CLEANERS, PROVIDERS } from "../ai/types.ts"
import {
  CATEGORIES,
  DARES,
  FORMALITIES,
  OUTFIT_PROBLEMS,
  RATINGS,
  WARMTHS,
} from "../categories.ts"
import type { Asked, Day, Occasion, Reading } from "../occasion.ts"
import type { StyleAnswers } from "../style-questions.ts"

const createdAt = () =>
  integer({ mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())

export const users = sqliteTable("users", {
  id: text().primaryKey(),
  name: text().notNull().unique(),
  passwordHash: text().notNull(),
  isAdmin: integer({ mode: "boolean" }).notNull().default(false),
  // What every outfit idea should keep in mind, such as "no high heels".
  styleNotes: text().notNull().default(""),
  // Null until they answer the style questions or say "not now".
  styleAnswers: text({ mode: "json" }).$type<StyleAnswers>(),
  createdAt: createdAt(),
})

export const sessions = sqliteTable("sessions", {
  // SHA-256 of the cookie, so a leaked database holds no usable session.
  id: text().primaryKey(),
  userId: text()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer({ mode: "timestamp_ms" }).notNull(),
})

export const pieces = sqliteTable(
  "pieces",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Empty until someone, or the AI, names it.
    name: text().notNull().default(""),
    category: text({ enum: CATEGORIES }).notNull().default("Other"),
    details: text().notNull().default(""),
    // What they said it really is, when the AI got it wrong.
    correction: text().notNull().default(""),
    formality: text({ enum: FORMALITIES }),
    // Only for jackets and knitwear. Null until it is known.
    warmth: text({ enum: WARMTHS }),
    available: integer({ mode: "boolean" }).notNull().default(true),
    // Waiting for the AI, settled, or the reason the AI could not describe it.
    describeStatus: text({ enum: ["pending", "done", ...AI_ERRORS] })
      .notNull()
      .default("done"),
    // Waiting to be cleaned up, or why the last try failed.
    cleanStatus: text({ enum: ["idle", "pending", ...AI_ERRORS] })
      .notNull()
      .default("idle"),
    // Names the cleaned-up picture's files. The real photo is always kept.
    cleanId: text(),
    showClean: integer({ mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("pieces_user").on(t.userId)]
)

/** An outfit with something they may buy. Becomes a saved look if they do. */
export type TryoutLook = {
  id: string
  event: string
  title: string
  pieces: string[]
  why: string
  twist: string
  how: string
  gap: string
}

/** Pieces someone is thinking of buying. Without a row here, it is theirs. */
export const tryouts = sqliteTable("tryouts", {
  pieceId: text()
    .primaryKey()
    .references(() => pieces.id, { onDelete: "cascade" }),
  // What they want it for. Empty for a bit of everything.
  event: text().notNull().default(""),
  // "incomplete" means the closet can't make an outfit, even with it.
  status: text({ enum: ["pending", "done", "incomplete", ...AI_ERRORS] })
    .notNull()
    .default("pending"),
  // Null until it has been judged, and on those from before there was one.
  rating: text({ enum: RATINGS }),
  verdict: text().notNull().default(""),
  // Ids of the closest pieces they own. Some may be removed later.
  similar: text({ mode: "json" }).$type<string[]>().notNull().default([]),
  looks: text({ mode: "json" }).$type<TryoutLook[]>().notNull().default([]),
  startedAt: createdAt(),
})

/** What someone last asked the stylist, and how far it is. One row each. */
export const ideaRequests = sqliteTable("idea_requests", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  // New for every run, so a stopped one can tell it is no longer wanted.
  runId: text().notNull(),
  kind: text({ enum: ["new", "more", "change"] }).notNull(),
  event: text().notNull(),
  weather: text().notNull(),
  dare: text({ enum: DARES }).notNull(),
  // Ids of the pieces every idea must include.
  pins: text({ mode: "json" }).$type<string[]>().notNull(),
  // For "change": which idea, and what to do differently.
  ideaId: text(),
  change: text().notNull().default(""),
  // Only kept while the request is waiting, since it says where they are.
  asked: text({ mode: "json" }).$type<Asked>(),
  // What the AI understood of the event, kept while it needs their dates.
  reading: text({ mode: "json" }).$type<Reading>(),
  // What the ideas on screen are for. A newer request may still fail.
  occasion: text({ mode: "json" }).$type<Occasion>(),
  // "dates" means a trip's dates are needed first, and "exhausted" that the AI
  // found no further outfit worth showing.
  status: text({
    enum: [
      "idle",
      "pending",
      "stopped",
      "dates",
      "exhausted",
      ...AI_ERRORS,
      ...OUTFIT_PROBLEMS,
    ],
  }).notNull(),
  startedAt: integer({ mode: "timestamp_ms" }).notNull(),
})

export const ideas = sqliteTable(
  "ideas",
  {
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    event: text().notNull(),
    // What else was asked, for "more ideas". Null on ideas from before that.
    brief: text({ mode: "json" }).$type<{ weather: string; pins: string[] }>(),
    // The day it is for, with its weather. Null on ideas from before that.
    day: text({ mode: "json" }).$type<Day>(),
    // Main garment first. Not a foreign key: ideas outlive removed pieces.
    pieces: text({ mode: "json" }).$type<string[]>().notNull(),
    title: text().notNull(),
    why: text().notNull(),
    twist: text().notNull(),
    how: text().notNull(),
    gap: text().notNull(),
    position: integer().notNull(),
    // Replaced ideas stay, so the stylist knows not to repeat them.
    shown: integer({ mode: "boolean" }).notNull().default(true),
    savedAt: integer({ mode: "timestamp_ms" }),
    // "Not for me". The stylist learns from these.
    rejectedAt: integer({ mode: "timestamp_ms" }),
    // A plain day such as 2026-12-31, so time zones can't shift it.
    wornOn: text(),
    // Names the files of its picture on a mannequin, if there is one.
    mannequinId: text(),
    // Waiting for that picture, or why the last try failed.
    mannequinStatus: text({ enum: ["idle", "pending", ...AI_ERRORS] })
      .notNull()
      .default("idle"),
    createdAt: createdAt(),
  },
  (t) => [index("ideas_user").on(t.userId, t.createdAt)]
)

/** An article or a picture they like, and the styling tips found in it. */
export const inspirations = sqliteTable(
  "inspirations",
  {
    // Also names the files of the picture, if it is one.
    id: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isPicture: integer({ mode: "boolean" }).notNull().default(false),
    // The article, only until the AI has read it.
    text: text().notNull().default(""),
    title: text().notNull().default(""),
    tips: text({ mode: "json" }).$type<string[]>().notNull().default([]),
    status: text({ enum: ["pending", "done", ...AI_ERRORS] })
      .notNull()
      .default("pending"),
    // The stylist goes by the tips from then on, until they are too old.
    approvedAt: integer({ mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("inspirations_user").on(t.userId)]
)

/** A single row, always with id 1. */
export const aiSettings = sqliteTable("ai_settings", {
  id: integer().primaryKey(),
  provider: text({ enum: PROVIDERS }).notNull(),
  dailyLimit: integer().notNull(),
  cleanUp: text({ enum: CLEANERS }).notNull().default("off"),
})

export const aiProviders = sqliteTable("ai_providers", {
  id: text({ enum: PROVIDERS }).primaryKey(),
  encryptedKey: text(),
  baseUrl: text().notNull().default(""),
  describeModel: text().notNull().default(""),
  outfitModel: text().notNull().default(""),
  imageModel: text().notNull().default(""),
})

/** Every call to an AI: enforces the daily limit and records token use. */
export const aiCalls = sqliteTable(
  "ai_calls",
  {
    id: integer().primaryKey(),
    userId: text().references(() => users.id, { onDelete: "set null" }),
    task: text({
      enum: ["describe", "read", "outfit", "clean", "dress", "learn"],
    }).notNull(),
    provider: text({ enum: PROVIDERS }).notNull(),
    model: text().notNull(),
    inputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("ai_calls_created").on(t.createdAt)]
)
