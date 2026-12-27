// Runs after "next build": makes .next/standalone complete, so that folder is
// all a server or container needs.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs"
import path from "node:path"

const out = ".next/standalone"

cpSync(".next/static", path.join(out, ".next/static"), { recursive: true })
if (existsSync("public")) {
  cpSync("public", path.join(out, "public"), { recursive: true })
}

// Next.js also copies in whatever the code might open, such as the secrets file
// and the closet itself. Those must not travel with the app.
const KEEP = [
  ".next",
  "drizzle",
  "lib",
  "node_modules",
  "package.json",
  "public",
  "scripts",
  "server.js",
]
for (const name of readdirSync(out)) {
  if (!KEEP.includes(name)) rmSync(path.join(out, name), { recursive: true })
}
