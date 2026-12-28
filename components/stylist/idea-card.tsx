import { useEffect, useRef } from "react"
import { keepLook, passOnIdea, undoPass } from "@/app/actions"
import type { AnyPiece } from "@/components/closet/piece-art"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Idea } from "@/lib/ideas"
import { strings } from "@/lib/strings"
import { LookCard, useCardAction } from "./look-card"

const t = strings.stylist

export function IdeaCard({
  idea,
  all,
  showEvent,
  canKeep,
  canDress,
  busy,
  news,
  changing,
  onChange,
}: {
  idea: Idea
  all: AnyPiece[]
  showEvent: boolean
  /** Not for looks made of sample clothes, which go away. */
  canKeep: boolean
  canDress: boolean
  busy: boolean
  /** How a change to this look is going, or why it did not work. */
  news: React.ReactNode
  changing: boolean
  onChange: (change: string) => void
}) {
  const { pending, problem, run } = useCardAction()
  const rejected = !!idea.rejectedAt

  // "Not for me" and "Undo" take each other's place, so the keyboard follows.
  const toggle = useRef<HTMLButtonElement>(null)
  const toggled = useRef(false)
  useEffect(() => {
    if (toggled.current) toggle.current?.focus()
    toggled.current = false
  }, [rejected])

  if (rejected) {
    return (
      <div
        id={idea.id}
        className="flex scroll-mt-5 flex-wrap items-center gap-x-2 rounded-xl border-[1.5px] px-5.5 py-2"
      >
        <p>{t.rejected(idea.title)}</p>
        <Button
          ref={toggle}
          variant="link"
          aria-label={t.undoLabel(idea.title)}
          disabled={pending}
          onClick={() => {
            toggled.current = true
            run(() => undoPass(idea.id))
          }}
        >
          {t.undo}
        </Button>
        <p role="status" className="text-[15px]">
          {problem}
        </p>
      </div>
    )
  }

  return (
    <LookCard
      id={idea.id}
      look={idea}
      all={all}
      showEvent={showEvent}
      canDress={canKeep && canDress}
      photosClassName="bg-wall"
    >
      {canKeep && (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending || !!idea.savedAt}
            onClick={() => run(() => keepLook(idea.id))}
          >
            {idea.savedAt ? t.saved : t.save}
          </Button>
          {!idea.savedAt && (
            <Button
              ref={toggle}
              variant="outline"
              disabled={pending || changing}
              onClick={() => {
                toggled.current = true
                run(() => passOnIdea(idea.id))
              }}
            >
              {t.reject}
            </Button>
          )}
        </div>
      )}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const change = new FormData(e.currentTarget).get("change")
          if (String(change).trim()) onChange(String(change))
        }}
      >
        <Input
          name="change"
          maxLength={300}
          aria-label={t.changeLabel(idea.title)}
          placeholder={t.changeHint}
          className="min-w-0 flex-[1_1_170px]"
        />
        <Button type="submit" variant="outline" disabled={busy}>
          {changing ? t.changing : t.change}
        </Button>
      </form>
      <p role="status" className="text-[15px] empty:-mt-3">
        {problem || news}
      </p>
    </LookCard>
  )
}
