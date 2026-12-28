import { mkdirSync } from "node:fs"
import path from "node:path"
import { z } from "zod"

const schema = z.object({
  DATA_DIR: z.string().trim().min(1).default("./data"),
  // Encrypts the AI keys kept in the database.
  APP_SECRET: z
    .string("Missing. Make one with: openssl rand -base64 32")
    .min(32, "Needs 32 characters. Make one with: openssl rand -base64 32"),
  // Pictures of looks on a mannequin. Off, since each takes a slow AI call.
  MANNEQUIN: z.enum(["on", "off"]).default("off"),
})

export function readEnv(source: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(source)
  if (!parsed.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(parsed.error)}`
    )
  }
  const env = parsed.data
  if (source.NODE_ENV === "production" && !path.isAbsolute(env.DATA_DIR)) {
    // The server runs inside the build folder, which every build replaces.
    throw new Error(
      `DATA_DIR must be a full path in production, not "${env.DATA_DIR}"`
    )
  }
  return env
}

/** The one folder that holds everything worth backing up. */
export function dataDir() {
  const dir = path.resolve(/* turbopackIgnore: true */ readEnv().DATA_DIR)
  try {
    mkdirSync(path.join(dir, "photos"), { recursive: true, mode: 0o700 })
  } catch (cause) {
    throw new Error(`DATA_DIR is not writable: ${dir}`, { cause })
  }
  return dir
}
