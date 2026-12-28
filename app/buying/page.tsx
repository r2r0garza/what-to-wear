import { after } from "next/server"
import { Buying } from "@/components/buying"
import { LooksPage } from "@/components/stylist/looks-page"
import { runPending } from "@/lib/pending"
import { listPieces } from "@/lib/pieces"
import { requireUser } from "@/lib/session"
import { strings } from "@/lib/strings"
import { listTryouts } from "@/lib/tryouts"

export default async function BuyingPage() {
  const user = await requireUser()
  const tryouts = listTryouts(user.id)
  // Picks up anything a restart interrupted. Does nothing if already running.
  if (tryouts.some(({ tryout }) => tryout.status === "pending")) {
    after(() => runPending(user.id))
  }
  return (
    <LooksPage title={strings.buying.title}>
      <Buying tryouts={tryouts} closet={listPieces(user.id)} />
    </LooksPage>
  )
}
