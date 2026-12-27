import { runMigrations } from "../lib/db/migrate.ts"

runMigrations()
console.log("Database is up to date.")
