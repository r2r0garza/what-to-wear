import { useState, useTransition } from "react"
import { dress } from "@/app/actions"
import {
  PieceArt,
  pieceName,
  type AnyPiece,
} from "@/components/closet/piece-art"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
  canDress = false,
  photosClassName,
  children,
}: {
  id?: string
  look: Idea
  all: AnyPiece[]
  /** One level below the heading the cards are under. */
  heading?: "h2" | "h3"
  showEvent?: boolean
  /** Offers and shows pictures of the look on a mannequin. */
  canDress?: boolean
  photosClassName: string
  children?: React.ReactNode
}) {
  const pieces = look.pieces.flatMap((id) => all.find((p) => p.id === id) ?? [])
  const gone = look.pieces.length - pieces.length
  // With more pieces the main garment is shown twice as large.
  const many = pieces.length > 3
  const { pending, problem, run } = useCardAction()
  const [flat, setFlat] = useState(false)
  const { mannequinStatus: status } = look
  const dressing = pending || status === "pending"
  // With a piece gone, the picture would show what they no longer have.
  const mannequin = canDress && !gone && look.mannequinId
  const dressed = mannequin && !flat
  return (
    <article
      id={id}
      className="grid scroll-mt-5 overflow-hidden rounded-xl border-[1.5px] bg-card md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
    >
      <div
        className={cn(
          "grid content-center gap-3 p-4.5",
          // White clothes would vanish on a white card.
          dressed ? "bg-wall" : photosClassName,
          many ? "grid-cols-3" : "grid-cols-2"
        )}
      >
        {!pieces.length && (
          <p className="col-span-full">{strings.looks.allGone}</p>
        )}
        {dressed && (
          // A plain img: Next's image optimizer would keep copies outside the login.
          <img
            src={`/api/mannequins/${mannequin}`}
            alt={t.mannequin.alt(pieces.map(pieceName).join(", "))}
            className="col-span-full h-[460px] w-full object-contain md:h-[540px]"
          />
        )}
        {(dressed ? [] : pieces).map((piece, i) => {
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
        {!gone && canDress && (
          <div className="col-span-full flex flex-wrap items-center justify-center gap-2">
            {mannequin && (
              <ToggleGroup
                aria-label={t.mannequin.view}
                value={[flat ? "flat" : "dressed"]}
                onValueChange={([value]) => value && setFlat(value === "flat")}
              >
                <ToggleGroupItem value="dressed" variant="outline">
                  {t.mannequin.dressed}
                </ToggleGroupItem>
                <ToggleGroupItem value="flat" variant="outline">
                  {t.mannequin.flat}
                </ToggleGroupItem>
              </ToggleGroup>
            )}
            {canDress && (
              <Button
                variant={mannequin ? "link" : "outline"}
                aria-label={`${mannequin ? t.mannequin.again : t.mannequin.make}: ${look.title}`}
                disabled={dressing}
                onClick={() =>
                  run(async () => {
                    await dress(look.id)
                    setFlat(false)
                  })
                }
              >
                {mannequin ? t.mannequin.again : t.mannequin.make}
              </Button>
            )}
            <p
              role="status"
              className="basis-full text-center text-[15px] empty:hidden"
            >
              {dressing
                ? t.mannequin.working
                : problem ||
                  (canDress && status !== "idle" && strings.aiErrors[status])}
            </p>
          </div>
        )}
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
