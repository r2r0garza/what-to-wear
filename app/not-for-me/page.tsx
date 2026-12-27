import { LooksPage } from "@/components/stylist/looks-page"
import { RejectedLooks } from "@/components/stylist/rejected-looks"
import { rejectedLooks } from "@/lib/ideas"
import { listPieces } from "@/lib/pieces"
import { requireUser } from "@/lib/session"
import { strings } from "@/lib/strings"

export default async function NotForMePage() {
  const user = await requireUser()
  return (
    <LooksPage title={strings.looks.rejectedTitle}>
      <RejectedLooks looks={rejectedLooks(user.id)} all={listPieces(user.id)} />
    </LooksPage>
  )
}
