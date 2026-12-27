// Runs the production build from this folder.
import path from "node:path"
import { pathToFileURL } from "node:url"

// The server changes into its own folder, which the next build replaces, so a
// relative DATA_DIR has to be settled first.
process.env.DATA_DIR = path.resolve(process.env.DATA_DIR || "./data")
await import(pathToFileURL(path.resolve(".next/standalone/server.js")).href)
