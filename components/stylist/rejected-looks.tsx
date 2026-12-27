"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { undoPass } from "@/app/actions"
import type { AnyPiece } from "@/components/closet/piece-art"
import { Button, buttonVariants } from "@/components/ui/button"
import type { Idea } from "@/lib/ideas"
import { strings } from "@/lib/strings"
import { LookCard, useCardAction } from "./look-card"

const t = strings.looks

function RejectedLook({
  look,
  all,
  onUndone,
}: {
  look: Idea
  all: AnyPiece[]
  onUndone: () => void
}) {
  const { pending, problem, run } = useCardAction()
  return (
    <LookCard
      look={look}
      all={all}
      heading="h2"
      showEvent
      photosClassName="bg-background"
    >
      <div>
        <Button
          variant="outline"
          aria-label={strings.stylist.undoLabel(look.title)}
          disabled={pending}
          onClick={() =>
            run(async () => {
              await undoPass(look.id)
              onUndone()
            })
          }
        >
          {strings.stylist.undo}
        </Button>
      </div>
      <p role="status" className="text-[15px] empty:-mt-3">
        {problem}
      </p>
    </LookCard>
  )
}

export function RejectedLooks({
  looks,
  all,
}: {
  looks: Idea[]
  all: AnyPiece[]
}) {
  const [restored, setRestored] = useState("")
  const news = useRef<HTMLDivElement>(null)
  return (
    <>
      {/* Takes the focus, since the button that was pressed goes away. */}
      <div
        ref={news}
        role="status"
        tabIndex={-1}
        className="flex flex-wrap items-center outline-none empty:-mt-6"
      >
        {restored && (
          <>
            {t.restored(restored)}
            <Link
              href="/#ideas"
              className={buttonVariants({ variant: "link" })}
            >
              {t.seeIdeas}
            </Link>
          </>
        )}
      </div>
      {!looks.length && <p>{t.rejectedEmpty}</p>}
      {looks.map((look) => (
        <RejectedLook
          key={look.id}
          look={look}
          all={all}
          onUndone={() => {
            setRestored(look.title)
            news.current?.focus()
          }}
        />
      ))}
    </>
  )
}
