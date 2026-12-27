import "server-only"
import { createHash, randomBytes } from "node:crypto"
import { and, eq, gt, lt } from "drizzle-orm"
import { cookies } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"
import { db } from "./db"
import { sessions, users } from "./db/schema"

const COOKIE = "session"
const LIFETIME_MS = 180 * 24 * 60 * 60 * 1000

const hash = (token: string) => createHash("sha256").update(token).digest("hex")

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url")
  const expiresAt = new Date(Date.now() + LIFETIME_MS)
  db().delete(sessions).where(lt(sessions.expiresAt, new Date())).run()
  db()
    .insert(sessions)
    .values({ id: hash(token), userId, expiresAt })
    .run()
  ;(await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  })
}

export async function endSession() {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token)
    db()
      .delete(sessions)
      .where(eq(sessions.id, hash(token)))
      .run()
  jar.delete(COOKIE)
}

export const currentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  const row = db()
    .select({ id: users.id, name: users.name, isAdmin: users.isAdmin })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(eq(sessions.id, hash(token)), gt(sessions.expiresAt, new Date()))
    )
    .get()
  return row ?? null
})

/** For pages and server actions: sends anyone signed out to the login page. */
export async function requireUser() {
  return (await currentUser()) ?? redirect("/login")
}

export async function requireAdmin() {
  const user = await requireUser()
  return user.isAdmin ? user : notFound()
}
