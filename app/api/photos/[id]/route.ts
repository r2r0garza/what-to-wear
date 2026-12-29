import { ownsPicture } from "@/lib/inspiration"
import { readPhoto } from "@/lib/photos"
import { findPiece } from "@/lib/pieces"
import { currentUser } from "@/lib/session"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const user = await currentUser()
  // The same answer for "not yours" and "not there", so ids reveal nothing.
  const piece =
    user &&
    (findPiece(user.id, id) ??
      (ownsPicture(user.id, id) ? { cleanId: null } : null))
  if (!piece) return new Response(null, { status: 404 })

  const { searchParams } = new URL(request.url)
  const size = searchParams.get("size") === "thumb" ? "thumb" : "display"
  // In the address so a newer cut-out isn't hidden by the browser's old copy.
  const clean = searchParams.get("clean")
  if (clean && clean !== piece.cleanId)
    return new Response(null, { status: 404 })
  try {
    const photo = await (clean
      ? readPhoto(clean, size, "webp")
      : readPhoto(id, size))
    return new Response(new Uint8Array(photo), {
      headers: {
        "content-type": clean ? "image/webp" : "image/jpeg",
        "cache-control": "private, max-age=31536000, immutable",
      },
    })
  } catch (error) {
    console.error(`Photo missing for piece ${id}:`, error)
    return new Response(null, { status: 404 })
  }
}
