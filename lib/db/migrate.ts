import { migrate } from "drizzle-orm/better-sqlite3/migrator"
import { openDb } from "./index.ts"

export function runMigrations(db = openDb()) {
  migrate(db, { migrationsFolder: "./drizzle" })
  return db
}
