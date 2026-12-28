import { after } from "next/server"
import { runPending } from "@/lib/pending"
import { BadPhotoError, MAX_PHOTO_BYTES } from "@/lib/photos"
import { addPiece, ClosetFullError } from "@/lib/pieces"
import { isSameOrigin } from "@/lib/same-origin"
import { currentUser } from "@/lib/session"
import type { UploadError } from "@/lib/strings"

const refuse = (status: number, error: UploadError) =>
  Response.json({ error }, { status })

/** Reads the body, giving up as soon as it passes the limit. */
async function readBody(request: Request) {
  const chunks: Uint8Array[] = []
  let size = 0
  if (request.body) {
    for await (const chunk of request.body) {
      size += chunk.length
      if (size > MAX_PHOTO_BYTES) return null
      chunks.push(chunk)
    }
  }
  return Buffer.concat(chunks)
}

/** One photo per request, sent as the raw body, so one bad file fails alone. */
export async function POST(request: Request) {
  if (!isSameOrigin(request.headers)) return refuse(403, "failed")
  const user = await currentUser()
  if (!user) return refuse(401, "signedOut")

  const data = await readBody(request)
  if (!data) return refuse(413, "tooBig")
  try {
    const considering = new URL(request.url).searchParams.has("considering")
    const id = await addPiece(user.id, data, considering)
    // The photo is safe by now, whatever happens to its description.
    after(() => runPending(user.id))
    return Response.json({ id }, { status: 201 })
  } catch (error) {
    if (error instanceof BadPhotoError) return refuse(422, "unreadable")
    if (error instanceof ClosetFullError) return refuse(409, "full")
    console.error("Upload failed:", error)
    return refuse(500, "failed")
  }
}
