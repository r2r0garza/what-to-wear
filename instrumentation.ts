export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Fail at startup, not on the first visit, when the configuration is wrong.
    const { dataDir } = await import("./lib/env")
    try {
      dataDir()
    } catch (error) {
      if (process.env.NODE_ENV !== "production") throw error
      // Next.js would keep running without being able to answer anything.
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    }
  }
}
