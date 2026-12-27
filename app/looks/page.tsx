import { LooksPage } from "@/components/stylist/looks-page"
import { SavedLooks } from "@/components/stylist/saved-looks"
import { savedLooks } from "@/lib/ideas"
import { listPieces } from "@/lib/pieces"
import { requireUser } from "@/lib/session"
import { strings } from "@/lib/strings"

export default async function SavedLooksPage() {
  const user = await requireUser()
  return (
    <LooksPage title={strings.looks.title}>
      <SavedLooks looks={savedLooks(user.id)} all={listPieces(user.id)} />
    </LooksPage>
  )
}
