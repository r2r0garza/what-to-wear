import { db } from "@/lib/db"
import { ideas } from "@/lib/db/schema"

export const dynamic = "force-dynamic"

/** For the server or container to check on the app. Says nothing private. */
export function GET() {
  try {
    // Names every column, so it also fails when migrations have not been run.
    db().select().from(ideas).limit(1).all()
    return new Response("ok")
  } catch (error) {
    console.error("Health check failed:", error)
    return new Response("unavailable", { status: 503 })
  }
}
