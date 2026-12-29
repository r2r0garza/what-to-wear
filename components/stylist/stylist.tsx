"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { ChevronDownIcon } from "lucide-react"
import { askForIdeas, rememberStyle, stopAsking } from "@/app/actions"
import { pieceName, type AnyPiece } from "@/components/closet/piece-art"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { DARES, type Dare } from "@/lib/categories"
import { today } from "@/lib/dates"
import type { IdeasView } from "@/lib/ideas"
import { strings } from "@/lib/strings"
import { cn, smooth, whereabouts } from "@/lib/utils"
import { IdeaCard } from "./idea-card"
import { StyleOffer, StyleSummary } from "./style-offer"
import { TripDates } from "./trip-dates"

const t = strings.stylist

type Question =
  | {
      kind: "new"
      event: string
      dates?: { from: string; to: string } | null
    }
  | { kind: "more" }
  | { kind: "change"; ideaId: string; change: string }

/** Problems that asking again may solve. */
const WORTH_RETRYING = [
  "busy",
  "failed",
  "invalid",
  "clash",
  "noTop",
  "noShoes",
  "noPin",
]

/** Why the last request came to nothing, if something went wrong. */
function failureOf(request: IdeasView["request"]) {
  switch (request?.status) {
    case undefined:
    case "idle":
    case "pending":
    case "stopped":
    case "dates":
    case "exhausted":
      return null
    case "invalid":
    case "clash":
    case "noTop":
    case "noShoes":
    case "noPin":
      return t.failed[request.status]
    default:
      return strings.aiErrors[request!.status]
  }
}

function Seconds({ since }: { since: number }) {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  // Hidden from screen readers, which would read out every second.
  return (
    <span aria-hidden className="tabular-nums">
      {" "}
      {t.seconds(Math.max(0, Math.round((now - since) / 1000)))}
    </span>
  )
}

export function Stylist({
  view,
  all,
  pinned,
  canDress,
  weather,
  onWeather,
  onClearPins,
  formRef,
}: {
  view: IdeasView
  all: AnyPiece[]
  pinned: AnyPiece[]
  /** Whether looks can be shown on a mannequin. */
  canDress: boolean
  weather: string
  onWeather: (weather: string) => void
  onClearPins: () => void
  formRef: React.RefObject<HTMLTextAreaElement | null>
}) {
  const { request } = view
  const [event, setEventText] = useState(request?.event ?? "")
  const [dare, setDare] = useState<Dare>(request?.dare ?? "fresh")
  const [showOptions, setShowOptions] = useState(false)
  const [styleNote, setStyleNote] = useState(t.styleRemembered)
  const [problem, setProblem] = useState("")
  // News appears next to what was pressed: a card, "more", or the form.
  const [askedAt, setAskedAt] = useState(
    request?.kind === "change" ? request.ideaId : request?.kind
  )
  const [arrived, setArrived] = useState(false)
  const [locating, setLocating] = useState(false)
  const [sending, startTransition] = useTransition()
  const setEvent = (text: string) => {
    setEventText(text)
    setProblem("")
  }
  const working = request?.status === "pending"
  const busy = working || sending

  // Sample outfits go once there are real clothes.
  const ideas = view.ideas.filter((idea) =>
    idea.pieces.some((id) => all.some((p) => p.id === id))
  )

  // What "more ideas" keeps to.
  const builtAround = all.filter(
    (p) => p.available && view.brief?.pins.includes(p.id)
  )

  // Goes to the first new idea when an answer comes in.
  const known = useRef(new Set(ideas.map((idea) => idea.id)))
  const ids = ideas.map((idea) => idea.id).join(" ")
  useEffect(() => {
    const now = ids.split(" ").filter(Boolean)
    const first = now.find((id) => !known.current.has(id))
    known.current = new Set(now)
    if (!first) return
    document
      .getElementById(first === now[0] ? "ideas" : first)
      ?.scrollIntoView({ block: "start", behavior: smooth() })
  }, [ids])

  // Pops up once per failure, and not again for an old one after a reload.
  const failure = failureOf(request)
  const [seenFailure, setSeenFailure] = useState(failure && request?.startedAt)
  const [question, setQuestion] = useState<Question>()

  const ask = (what: Question) =>
    startTransition(async () => {
      setProblem("")
      setQuestion(what)
      setArrived(true)
      setAskedAt(what.kind === "change" ? what.ideaId : what.kind)
      let input: object = what
      if (what.kind === "new") {
        setLocating(true)
        input = {
          ...what,
          weather,
          pins: pinned.map((p) => p.id),
          today: today(),
          near: await whereabouts(),
        }
        setLocating(false)
      }
      const refusal = await askForIdeas({ ...input, dare }).catch(
        () => "failed" as const
      )
      if (refusal === "failed") setProblem(strings.aiErrors.failed)
      else if (refusal) setProblem(t.refusals[refusal])
    })

  const statusText = () => {
    if (locating) return t.locating
    if (problem) return problem
    if (!request) return ""
    const { status, kind, startedAt } = request
    if (status === "pending")
      return (
        <>
          {t.working[kind]}
          <Seconds key={startedAt} since={startedAt} />
        </>
      )
    // A trip's dates have their own card.
    if (status === "dates" || status === "stopped") return ""
    if (status === "exhausted") return t.exhausted[kind]
    if (failure) return failure
    return arrived && !sending && ideas.length ? t.ready : ""
  }

  const elsewhere =
    ideas.length > 0 &&
    (askedAt === "more" || ideas.some((idea) => idea.id === askedAt))

  return (
    <main>
      {request && (
        <AlertDialog
          open={!!failure && !sending && seenFailure !== request.startedAt}
          onOpenChange={(open) => !open && setSeenFailure(request.startedAt)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t.failed.title[request.kind]}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {failure} {t.failed.safe}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t.failed.close}</AlertDialogCancel>
              {question && WORTH_RETRYING.includes(request.status) && (
                <AlertDialogAction
                  onClick={() => {
                    setSeenFailure(request.startedAt)
                    ask(question)
                  }}
                >
                  {t.failed.retry}
                </AlertDialogAction>
              )}
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <section className="page-width pt-9 pb-10">
        {!view.styleAnswers && <StyleOffer />}
        <h2 className="text-[clamp(26px,4vw,34px)]">{t.title}</h2>
        <form
          className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-y-3.5"
          onSubmit={(e) => {
            e.preventDefault()
            if (event.trim()) return ask({ kind: "new", event })
            setAskedAt("new")
            setProblem(t.refusals.invalid)
            formRef.current?.focus()
          }}
        >
          <div className="grid content-start gap-3.5">
            <Textarea
              ref={formRef}
              aria-label={t.event}
              className="min-h-28 text-[19px] md:text-[19px]"
              maxLength={1500}
              placeholder={t.eventHint}
              value={event}
              onChange={(e) => setEvent(e.target.value)}
            />
            <div
              role="group"
              aria-label={t.examplesLabel}
              className="flex flex-wrap gap-1.5 md:gap-2"
            >
              {t.examples.map((example) => (
                <Button
                  key={example}
                  type="button"
                  variant="outline"
                  // Sized to the screen, so all of them fit on one line on phones.
                  className="h-10 border-input px-[7px] text-[clamp(11.5px,3.4vw,15px)] font-medium sm:px-3.5"
                  onClick={() => {
                    setEvent(example)
                    formRef.current?.focus()
                  }}
                >
                  {example}
                </Button>
              ))}
            </div>
            {pinned.length > 0 && (
              <p>
                <strong>{t.mustInclude}</strong>{" "}
                {pinned.map(pieceName).join(", ")}
                <Button type="button" variant="link" onClick={onClearPins}>
                  {t.clearPins}
                </Button>
              </p>
            )}
          </div>
          <div className="grid content-start gap-3.5 md:col-start-2 md:row-span-2 md:row-start-1">
            {/* Only phones fold these away. Elsewhere they sit beside the event. */}
            <Button
              type="button"
              variant="outline"
              className="justify-between gap-3 border-input md:hidden"
              aria-expanded={showOptions}
              aria-controls="options"
              onClick={() => setShowOptions(!showOptions)}
            >
              {t.options}
              {/* The last choices are remembered, so they show while folded. */}
              <span className="min-w-0 flex-1 truncate text-right text-[15px] font-normal text-muted-foreground">
                {[t.dares[dare], weather.trim()].filter(Boolean).join(" · ")}
              </span>
              <ChevronDownIcon
                aria-hidden
                className={cn(showOptions && "rotate-180")}
              />
            </Button>
            <div
              id="options"
              className={cn("grid gap-3.5", !showOptions && "max-md:hidden")}
            >
              <Field>
                <FieldTitle id="dare">{t.dare}</FieldTitle>
                <ToggleGroup
                  aria-labelledby="dare"
                  className="grid w-full grid-cols-3"
                  value={[dare]}
                  onValueChange={([value]) => value && setDare(value as Dare)}
                >
                  {DARES.map((d) => (
                    <ToggleGroupItem
                      key={d}
                      value={d}
                      variant="outline"
                      className="px-1"
                    >
                      {t.dares[d]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>
              <Field>
                <FieldLabel htmlFor="weather">{t.weather}</FieldLabel>
                <Input
                  id="weather"
                  maxLength={200}
                  placeholder={t.weatherHint}
                  value={weather}
                  onChange={(e) => onWeather(e.target.value)}
                />
                <FieldDescription>{t.weatherNote}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="style">{t.style}</FieldLabel>
                <Textarea
                  id="style"
                  rows={2}
                  maxLength={1500}
                  placeholder={t.styleHint}
                  defaultValue={view.styleNotes}
                  onBlur={(e) => {
                    if (e.target.value === e.target.defaultValue) return
                    rememberStyle(e.target.value).then(
                      () => setStyleNote(t.styleSaved),
                      () => setStyleNote(t.styleNotSaved)
                    )
                  }}
                />
                <FieldDescription role="status">{styleNote}</FieldDescription>
              </Field>
              {view.styleAnswers && (
                <StyleSummary answers={view.styleAnswers} />
              )}
            </div>
          </div>
          {/* Last, so phones show it below the options. */}
          <div className="grid content-start gap-3.5">
            <div className="flex flex-wrap gap-2.5">
              <Button type="submit" disabled={busy}>
                {t.ask}
              </Button>
              {working && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={sending}
                  onClick={() =>
                    startTransition(async () => {
                      setArrived(false)
                      await stopAsking().catch(() =>
                        setProblem(strings.aiErrors.failed)
                      )
                    })
                  }
                >
                  {t.stop}
                </Button>
              )}
            </div>
            <p role="status" className="min-h-6 text-[15px]">
              {!elsewhere && statusText()}
            </p>
          </div>
        </form>
        {request?.trip && (
          <TripDates
            key={request.startedAt}
            trip={request.trip}
            busy={busy}
            arrived={arrived}
            onDates={(dates) =>
              ask({ kind: "new", event: request.event, dates })
            }
          />
        )}
      </section>

      {ideas.length > 0 && (
        <section
          id="ideas"
          aria-labelledby="ideas-title"
          className="page-width grid scroll-mt-5 gap-6 pb-12"
        >
          <h2 id="ideas-title" className="text-[clamp(26px,4vw,34px)]">
            {t.ideas}
          </h2>
          {(builtAround.length > 0 || view.brief?.weather) && (
            <ul className="-mt-3 max-w-2xl wrap-anywhere">
              {builtAround.length > 0 && (
                <li>
                  <strong>{t.builtAround}</strong>{" "}
                  {builtAround.map(pieceName).join(", ")}
                </li>
              )}
              {view.brief?.weather && (
                <li>
                  <strong>{t.weather}:</strong> {view.brief.weather}
                </li>
              )}
            </ul>
          )}
          {ideas.some((idea) => idea.day?.missing === "location") && (
            <p className="-mt-3 max-w-2xl">{t.noLocation}</p>
          )}
          {ideas.some((idea) => idea.day?.usual) && (
            <p className="-mt-3 max-w-2xl">{t.usualWeather}</p>
          )}
          {ideas.map((idea) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              all={all}
              // Only when a look brought back was for something else.
              showEvent={ideas.some((other) => other.event !== idea.event)}
              canDress={canDress}
              canKeep={!all.some((p) => "drawing" in p)}
              busy={busy}
              news={askedAt === idea.id && statusText()}
              changing={working && request.ideaId === idea.id}
              onChange={(change) =>
                ask({ kind: "change", ideaId: idea.id, change })
              }
            />
          ))}
          <div>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => ask({ kind: "more" })}
            >
              {t.more}
            </Button>
            <p role="status" className="mt-2 min-h-6 text-[15px]">
              {askedAt === "more" && statusText()}
            </p>
            {ideas.some((idea) => idea.day?.weather) && (
              <p className="mt-3 text-sm text-muted-foreground">
                <a className="underline" href="https://open-meteo.com/">
                  {t.weatherBy}
                </a>
                {" ("}
                <a
                  className="underline"
                  href="https://creativecommons.org/licenses/by/4.0/"
                >
                  CC BY 4.0
                </a>
                )
              </p>
            )}
          </div>
        </section>
      )}
    </main>
  )
}
