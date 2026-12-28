import { after } from "next/server"
import { Home } from "@/components/home"
import { activeCleaner } from "@/lib/ai/settings"
import { ideasView } from "@/lib/ideas"
import { canDress } from "@/lib/mannequin"
import { runPending } from "@/lib/pending"
import { listPieces } from "@/lib/pieces"
import { requireUser } from "@/lib/session"
import { listTryouts } from "@/lib/tryouts"

export default async function Page() {
  const user = await requireUser()
  const pieces = listPieces(user.id)
  const stylist = ideasView(user.id)
  // Picks up anything a restart interrupted. Does nothing if already running.
  if (
    stylist.request?.status === "pending" ||
    stylist.ideas.some((idea) => idea.mannequinStatus === "pending") ||
    pieces.some((p) => [p.describeStatus, p.cleanStatus].includes("pending"))
  ) {
    after(() => runPending(user.id))
  }
  return (
    <Home
      pieces={pieces}
      stylist={stylist}
      buyingCount={listTryouts(user.id).length}
      isAdmin={user.isAdmin}
      canClean={!!activeCleaner()}
      canDress={canDress()}
    />
  )
}
