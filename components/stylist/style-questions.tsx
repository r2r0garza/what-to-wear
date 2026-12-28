"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { answerStyle } from "@/app/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { strings } from "@/lib/strings"
import {
  answerText,
  MAX_OTHER,
  mostAnswers,
  OTHER,
  QUESTIONS,
  questionsFor,
  type QuestionId,
  type StyleAnswers,
} from "@/lib/style-questions"

const t = strings.style
const labels = (id: QuestionId): Record<string, string> =>
  t.questions[id].answers

const isOther = (answer: string) => answer.startsWith(OTHER)
const isBlank = (answer: string) => answer.trim() === OTHER

const TEMPERATURES: QuestionId[] = [
  "sweater",
  "jacket",
  "layers",
  "light",
  "hot",
  "legs",
  "shorts",
]

/**
 * The style questions: one at a time at first, and later a list of the answers
 * to change any of them.
 */
export function StyleQuestions({ saved }: { saved: StyleAnswers }) {
  const router = useRouter()
  const [answers, setAnswers] = useState(saved)
  const [kept, setKept] = useState(saved)
  // Changing one answer goes back to the list, instead of to the next question.
  const [fromList, setFromList] = useState(Object.keys(saved).length > 0)
  const [asking, setAsking] = useState<QuestionId | null>(
    fromList ? null : "clothes"
  )
  const [problem, setProblem] = useState("")
  const [saving, startTransition] = useTransition()

  // Moves the focus along, so screen readers read out the new question.
  const heading = useRef<HTMLHeadingElement>(null)
  const opened = useRef(asking)
  useEffect(() => {
    if (opened.current === asking) return
    opened.current = asking
    heading.current?.focus()
  }, [asking])

  /** Saves the answers, then goes on to what is next. */
  const save = (changed: StyleAnswers) =>
    startTransition(async () => {
      setProblem("")
      // "Other" with nothing written counts as no answer.
      const given = changed[asking!]?.filter((answer) => !isBlank(answer))
      const next = {
        ...changed,
        [asking!]: given?.length ? given : undefined,
      }
      setAnswers(next)
      try {
        await answerStyle(next)
      } catch {
        return setProblem(t.notSaved)
      }
      setKept(next)
      const questions = questionsFor(next)
      const following = questions[questions.indexOf(asking!) + 1]
      if (fromList || !following) {
        setFromList(true)
        setAsking(null)
      } else setAsking(following)
    })

  if (!asking) {
    return (
      <section className="grid max-w-2xl gap-5">
        <h2 ref={heading} tabIndex={-1} className="sr-only">
          {t.title}
        </h2>
        <p>{t.intro}</p>
        <ul className="grid divide-y rounded-xl border-[1.5px] bg-card">
          {questionsFor(answers).map((id) => (
            <li key={id}>
              <button
                type="button"
                className="grid w-full gap-0.5 rounded-xl px-5 py-3.5 text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                onClick={() => setAsking(id)}
              >
                <span className="text-[15px] text-muted-foreground">
                  {t.questions[id].ask}
                </span>
                <span className="font-semibold wrap-anywhere">
                  {answerText(id, answers) || t.skipped}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div>
          <Button onClick={() => router.push("/")}>{t.done}</Button>
        </div>
      </section>
    )
  }

  const questions = questionsFor(answers)
  const at = questions.indexOf(asking)
  const most = mostAnswers(asking)
  const given = answers[asking] ?? []
  const answered = given.some((answer) => !isBlank(answer))
  const other = given.find(isOther)
  const hint =
    most > 1 ? t.upTo(most) : TEMPERATURES.includes(asking) ? t.feelsLike : ""

  return (
    <section
      aria-labelledby="question"
      className="grid max-w-2xl gap-5 rounded-xl border-[1.5px] bg-card p-5.5"
    >
      <div className="grid gap-1.5">
        {/* How many there are depends on the first answer. */}
        {!fromList && at > 0 && (
          <p className="text-[15px] text-muted-foreground">
            {t.progress(at + 1, questions.length)}
          </p>
        )}
        <h2
          id="question"
          ref={heading}
          tabIndex={-1}
          className="text-2xl outline-none"
        >
          {t.questions[asking].ask}
        </h2>
        {hint && <p className="text-[15px] text-muted-foreground">{hint}</p>}
      </div>
      <ToggleGroup
        key={asking}
        aria-labelledby="question"
        multiple={most > 1}
        className="w-full flex-wrap"
        value={given.map((answer) => (isOther(answer) ? OTHER : answer))}
        onValueChange={(pressed) => {
          const chosen = pressed.map((answer) =>
            answer === OTHER ? (other ?? OTHER) : answer
          )
          // "Other" waits for the words.
          if (most > 1 || (chosen[0] && isOther(chosen[0]))) {
            setAnswers({
              ...answers,
              [asking]: chosen.length ? chosen : undefined,
            })
          } else
            save(chosen.length ? { ...answers, [asking]: chosen } : answers)
        }}
      >
        {[...QUESTIONS[asking].answers, OTHER].map((answer) => (
          <ToggleGroupItem
            key={answer}
            value={answer}
            variant="outline"
            disabled={
              saving ||
              (most > 1 &&
                given.length >= most &&
                !given.includes(answer) &&
                !(answer === OTHER && other))
            }
          >
            {answer === OTHER ? t.other : labels(asking)[answer]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {other !== undefined && (
        <form
          className="grid gap-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            if (answered && !saving) save(answers)
          }}
        >
          <Label htmlFor="other">{t.otherLabel}</Label>
          <Input
            id="other"
            autoFocus
            autoComplete="off"
            maxLength={MAX_OTHER}
            disabled={saving}
            value={other.slice(OTHER.length)}
            onChange={(event) =>
              setAnswers({
                ...answers,
                [asking]: given.map((answer) =>
                  isOther(answer) ? OTHER + event.target.value : answer
                ),
              })
            }
          />
        </form>
      )}
      <div className="flex flex-wrap gap-2.5">
        {(fromList || at > 0) && (
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => {
              setAnswers(kept)
              setProblem("")
              setAsking(fromList ? null : questions[at - 1])
            }}
          >
            {t.previous}
          </Button>
        )}
        {answered ? (
          <>
            <Button disabled={saving} onClick={() => save(answers)}>
              {fromList ? t.done : t.next}
            </Button>
            <Button
              variant="link"
              disabled={saving}
              onClick={() => save({ ...answers, [asking]: undefined })}
            >
              {t.clear}
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => save(answers)}
          >
            {t.skip}
          </Button>
        )}
      </div>
      {problem && <p role="alert">{problem}</p>}
    </section>
  )
}
