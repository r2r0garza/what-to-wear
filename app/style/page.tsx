import { LooksPage } from "@/components/stylist/looks-page"
import { StyleQuestions } from "@/components/stylist/style-questions"
import { ideasView } from "@/lib/ideas"
import { requireUser } from "@/lib/session"
import { strings } from "@/lib/strings"

export default async function StylePage() {
  const user = await requireUser()
  return (
    <LooksPage title={strings.style.title}>
      <StyleQuestions saved={ideasView(user.id).styleAnswers ?? {}} />
    </LooksPage>
  )
}
