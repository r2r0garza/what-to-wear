import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { defineConfig, devices } from "@playwright/test"

// Workers load this file again, so these are shared through the environment.
process.env.E2E_DATA ??= mkdtempSync(path.join(tmpdir(), "wear-e2e-"))
// Only for these throwaway databases.
process.env.APP_SECRET = "e2e-secret-".repeat(4)

// Each size gets its own server and data, so both can run at the same time.
const sizes = [
  {
    name: "phone",
    port: 3123,
    use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
  },
  { name: "desktop", port: 3125, use: devices["Desktop Chrome"] },
].map((size) => ({
  ...size,
  url: `http://localhost:${size.port}`,
  dataDir: path.join(process.env.E2E_DATA!, size.name),
}))

export default defineConfig({
  testDir: "tests/e2e",
  // One per size: tests of the same size share the AI settings.
  workers: sizes.length,
  use: { trace: "retain-on-failure" },
  projects: sizes.map(({ name, url, dataDir, use }) => ({
    name,
    metadata: { dataDir },
    use: { ...use, baseURL: url },
  })),
  webServer: sizes.map(({ port, url, dataDir }) => ({
    command: `node scripts/migrate.ts && node scripts/start.ts`,
    url: `${url}/healthz`,
    env: {
      PORT: String(port),
      DATA_DIR: dataDir,
      APP_SECRET: process.env.APP_SECRET!,
      MANNEQUIN: "on",
      NODE_OPTIONS: `--import=${path.resolve("tests/e2e/fake-openai.mjs")}`,
    },
  })),
})
