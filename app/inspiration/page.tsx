import { after } from "next/server"
import { Inspirations } from "@/components/inspirations"
import { LooksPage } from "@/components/stylist/looks-page"
import { listInspirations } from "@/lib/inspiration"
import { runPending } from "@/lib/pending"
import { requireUser } from "@/lib/session"
import { strings } from "@/lib/strings"

export default async function InspirationPage() {
  const user = await requireUser()
  const inspirations = listInspirations(user.id)
  // Picks up anything a restart interrupted. Does nothing if already running.
  if (inspirations.some((one) => one.status === "pending")) {
    after(() => runPending(user.id))
  }
  return (
    <LooksPage title={strings.inspiration.title}>
      <Inspirations inspirations={inspirations} />
    </LooksPage>
  )
}
