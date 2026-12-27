import { useState, useTransition } from "react"
import Link from "next/link"
import { answerStyle } from "@/app/actions"
import { Button, buttonVariants } from "@/components/ui/button"
import { strings } from "@/lib/strings"
import {
  answerText,
  questionsFor,
  type StyleAnswers,
} from "@/lib/style-questions"
import { cn } from "@/lib/utils"

const t = strings.style

/** Offers the style questions, until they are answered or turned down. */
export function StyleOffer() {
  const [problem, setProblem] = useState("")
  const [sending, startTransition] = useTransition()
  return (
    <section
      aria-labelledby="style-offer"
      className="mb-9 grid max-w-xl gap-4 rounded-xl border-[1.5px] bg-card p-5.5"
    >
      <div>
        <h2 id="style-offer" className="text-2xl">
          {t.offerTitle}
        </h2>
        <p className="mt-1 text-[15px] text-muted-foreground">{t.offer}</p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Link href="/style" className={buttonVariants()}>
          {t.start}
        </Link>
        <Button
          variant="outline"
          disabled={sending}
          onClick={() =>
            startTransition(() =>
              answerStyle({}).catch(() => setProblem(t.notSaved))
            )
          }
        >
          {t.notNow}
        </Button>
      </div>
      {problem && <p role="alert">{problem}</p>}
    </section>
  )
}

/** What the stylist knows from the answers, and the way back to them. */
export function StyleSummary({ answers }: { answers: StyleAnswers }) {
  const known = questionsFor(answers).filter(
    (id) => id !== "clothes" && answers[id]
  )
  return (
    <div className="text-sm text-muted-foreground">
      {known.length > 0 && (
        <p className="wrap-anywhere">
          {known
            .map((id) => `${t.questions[id].short}: ${answerText(id, answers)}`)
            .join(" · ")}
        </p>
      )}
      <Link
        href="/style"
        className={cn(buttonVariants({ variant: "link" }), "px-0")}
      >
        {known.length ? t.edit : t.start}
      </Link>
    </div>
  )
}
