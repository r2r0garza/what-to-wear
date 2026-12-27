// pnpm user <name> [--admin]        creates an account
// pnpm user <name> --reset-password  sets a new password and signs them out
import { randomUUID } from "node:crypto"
import { createInterface } from "node:readline"
import { Writable } from "node:stream"
import { parseArgs } from "node:util"
import { eq } from "drizzle-orm"
import { runMigrations } from "../lib/db/migrate.ts"
import { sessions, users } from "../lib/db/schema.ts"
import { hashPassword } from "../lib/password.ts"

const MIN_LENGTH = 8

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** Reads a password without echoing it. Also accepts one piped in. */
async function readPassword() {
  if (process.stdin.isTTY) {
    process.stdout.write(`Password (at least ${MIN_LENGTH} characters): `)
  }
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() })
  const input = createInterface({
    input: process.stdin,
    output: muted,
    terminal: process.stdin.isTTY,
  })
  const password = await new Promise<string>((resolve) => {
    input.once("line", resolve)
    input.once("close", () => resolve(""))
  })
  input.close()
  if (process.stdin.isTTY) process.stdout.write("\n")
  return password
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    admin: { type: "boolean", default: false },
    "reset-password": { type: "boolean", default: false },
  },
})
const name = positionals[0]?.trim().toLowerCase()
if (!name || positionals.length > 1) {
  fail("Usage: pnpm user <name> [--admin] [--reset-password]")
}

const db = runMigrations()
const existing = db.select().from(users).where(eq(users.name, name)).get()
const reset = values["reset-password"]
if (reset && !existing) fail(`There is no account called "${name}".`)
if (!reset && existing) {
  fail(`"${name}" already exists. Add --reset-password to change it.`)
}

const password = await readPassword()
if (password.length < MIN_LENGTH) {
  fail(`The password needs at least ${MIN_LENGTH} characters.`)
}
const passwordHash = await hashPassword(password)

if (existing) {
  db.transaction((tx) => {
    tx.update(users)
      .set({ passwordHash })
      .where(eq(users.id, existing.id))
      .run()
    tx.delete(sessions).where(eq(sessions.userId, existing.id)).run()
  })
  console.log(`New password set for ${name}.`)
} else {
  db.insert(users)
    .values({ id: randomUUID(), name, passwordHash, isAdmin: values.admin })
    .run()
  console.log(`Created ${name}${values.admin ? " (admin)" : ""}.`)
}
