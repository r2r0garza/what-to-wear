import path from "node:path"
import Database from "better-sqlite3"
import { drizzle } from "drizzle-orm/better-sqlite3"
import { dataDir } from "../env.ts"
import * as schema from "./schema.ts"

export function openDb(file = path.join(dataDir(), "app.db")) {
  const sqlite = new Database(file)
  sqlite.pragma("journal_mode = WAL")
  sqlite.pragma("busy_timeout = 5000")
  sqlite.pragma("foreign_keys = ON")
  return drizzle(sqlite, { schema, casing: "snake_case" })
}

type Db = ReturnType<typeof openDb>

// Kept on globalThis so hot reload does not open a new connection each time.
const cache = globalThis as { __db?: Db }

export const db = () => (cache.__db ??= openDb())
