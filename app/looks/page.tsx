import { after } from "next/server"
import { LooksPage } from "@/components/stylist/looks-page"
import { SavedLooks } from "@/components/stylist/saved-looks"
import { activeCleaner } from "@/lib/ai/settings"
import { savedLooks } from "@/lib/ideas"
import { runPending } from "@/lib/pending"
import { listPieces } from "@/lib/pieces"
import { requireUser } from "@/lib/session"
import { strings } from "@/lib/strings"

export default async function SavedLooksPage() {
  const user = await requireUser()
  const looks = savedLooks(user.id)
  // Picks up anything a restart interrupted. Does nothing if already running.
  if (looks.some((look) => look.mannequinStatus === "pending")) {
    after(() => runPending(user.id))
  }
  return (
    <LooksPage title={strings.looks.title}>
      <SavedLooks
        looks={looks}
        all={listPieces(user.id)}
        canDress={!!activeCleaner()}
      />
    </LooksPage>
  )
}
