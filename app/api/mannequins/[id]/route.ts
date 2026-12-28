import { ownsMannequin } from "@/lib/mannequin"
import { readPhoto } from "@/lib/photos"
import { currentUser } from "@/lib/session"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const user = await currentUser()
  // The same answer for "not yours" and "not there", so ids reveal nothing.
  const picture =
    user &&
    ownsMannequin(user.id, id) &&
    (await readPhoto(id, "display", "webp").catch(() => null))
  if (!picture) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(picture), {
    headers: {
      "content-type": "image/webp",
      "cache-control": "private, max-age=31536000, immutable",
    },
  })
}
