import { useState, useTransition } from "react"
import {
  PieceArt,
  pieceName,
  type AnyPiece,
} from "@/components/closet/piece-art"
import type { Idea } from "@/lib/ideas"
import { strings } from "@/lib/strings"
import { cn } from "@/lib/utils"

const t = strings.stylist

/** Runs what a button on a card does, and says when it didn't work. */
export function useCardAction() {
  const [pending, startTransition] = useTransition()
  const [failed, setFailed] = useState(false)
  return {
    pending,
    problem: failed ? t.notDone : "",
    run: (action: () => Promise<void>) =>
      startTransition(async () => {
        setFailed(false)
        await action().catch(() => setFailed(true))
      }),
  }
}

/** One outfit: its pieces, what the stylist says about it, and buttons. */
export function LookCard({
  id,
  look,
  all,
  heading: Heading = "h3",
  showEvent = false,
  photosClassName,
  children,
}: {
  id?: string
  look: Idea
  all: AnyPiece[]
  /** One level below the heading the cards are under. */
  heading?: "h2" | "h3"
  showEvent?: boolean
  photosClassName: string
  children?: React.ReactNode
}) {
  const pieces = look.pieces.flatMap((id) => all.find((p) => p.id === id) ?? [])
  const gone = look.pieces.length - pieces.length
  // With more pieces the main garment is shown twice as large.
  const many = pieces.length > 3
  return (
    <article
      id={id}
      className="grid scroll-mt-5 overflow-hidden rounded-xl border-[1.5px] bg-card md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
    >
      <div
        className={cn(
          "grid content-center gap-3 p-4.5",
          photosClassName,
          many ? "grid-cols-3" : "grid-cols-2"
        )}
      >
        {!pieces.length && (
          <p className="col-span-full">{strings.looks.allGone}</p>
        )}
        {pieces.map((piece, i) => {
          const main = many && i === 0
          return (
            <figure
              key={piece.id}
              className={cn(
                "text-center text-sm leading-tight",
                main && "col-span-2 row-span-2"
              )}
            >
              <PieceArt
                piece={piece}
                size={main ? "display" : "thumb"}
                className={cn(
                  "mb-1.5 block w-full",
                  main
                    ? "h-[250px] md:h-[326px]"
                    : many
                      ? "h-28 md:h-[150px]"
                      : "h-[180px] md:h-[220px]"
                )}
              />
              {/* The picture already says its name to screen readers. */}
              <figcaption aria-hidden>{pieceName(piece)}</figcaption>
            </figure>
          )
        })}
      </div>
      <div className="grid content-start gap-3 p-5.5">
        {showEvent && (
          <p className="line-clamp-3 text-[15px] text-muted-foreground">
            {look.event}
          </p>
        )}
        {look.day && (
          <p className="text-[15px] font-semibold">{t.day(look.day)}</p>
        )}
        <Heading className="text-2xl">{look.title}</Heading>
        <p>{look.why}</p>
        {gone > 0 && pieces.length > 0 && (
          <p className="text-[15px] font-semibold">
            {strings.looks.gone(gone)}
          </p>
        )}
        {look.twist && (
          <p>
            <strong className="block">{t.twist}</strong>
            {look.twist}
          </p>
        )}
        {look.how && (
          <p>
            <strong className="block">{t.how}</strong>
            {look.how}
          </p>
        )}
        {look.gap && (
          <p className="text-[15px] text-muted-foreground">{t.gap(look.gap)}</p>
        )}
        {children}
      </div>
    </article>
  )
}
