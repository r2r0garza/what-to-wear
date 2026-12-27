import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    env: { APP_SECRET: "unit-secret-".repeat(4) },
  },
})
