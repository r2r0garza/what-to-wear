"use client"

import { useRef } from "react"
import { Button } from "@/components/ui/button"
import { strings } from "@/lib/strings"
import { cn, smooth } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { PieceArt, pieceName, type AnyPiece } from "./piece-art"

function Hanger() {
  return (
    <svg
      viewBox="0 0 146 58"
      aria-hidden
      className="-mb-1.5 block h-[58px] w-full"
    >
      <path
        d="M73 34V24q10-3 9-12-2-9-10-8-6 1-7 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M73 33l44 21H29z"
        fill="none"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function statusOf(piece: AnyPiece) {
  const t = strings.closet
  if (!piece.available) return t.unavailable
  if ("drawing" in piece) return null
  if (piece.describeStatus === "pending") return t.describing
  if (piece.cleanStatus === "pending") return t.cleaning
  return piece.describeStatus === "done" ? null : t.undescribed
}

export function Rail({
  pieces,
  pins,
  onOpen,
  filters,
}: {
  pieces: AnyPiece[]
  pins: string[]
  onOpen: (id: string) => void
  filters: React.ReactNode
}) {
  const rail = useRef<HTMLDivElement>(null)
  const slide = (direction: number) => {
    const el = rail.current
    el?.scrollBy({ left: direction * el.clientWidth * 0.7, behavior: smooth() })
  }
  const t = strings.closet

  return (
    <>
      <div className="page-width mt-2 flex items-center justify-between gap-3">
        {filters}
        <div className="ml-auto hidden gap-2 md:flex">
          <Button
            variant="outline"
            size="icon"
            aria-label={t.scrollLeft}
            onClick={() => slide(-1)}
          >
            ‹
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t.scrollRight}
            onClick={() => slide(1)}
          >
            ›
          </Button>
        </div>
      </div>
      <div className="relative mt-3.5">
        <div
          aria-hidden
          className="absolute inset-x-0 top-3 h-[9px] bg-rail bg-linear-to-b from-white/40 via-transparent via-45% to-black/20 shadow-[0_7px_0_#40001518]"
        />
        <div
          ref={rail}
          role="group"
          aria-label={t.railLabel}
          className="relative flex min-h-[290px] snap-x snap-proximity [scrollbar-width:thin] [scrollbar-color:var(--foreground)_transparent] gap-1.5 overflow-x-auto px-[max(16px,4vw)] pb-5"
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
            e.preventDefault()
            slide(e.key === "ArrowLeft" ? -1 : 1)
          }}
        >
          {pieces.map((piece) => {
            const pinned = pins.includes(piece.id)
            const warmth = "warmth" in piece && piece.warmth
            const status = pinned ? t.pinned : statusOf(piece)
            return (
              <button
                key={piece.id}
                type="button"
                onClick={() => onOpen(piece.id)}
                className={cn(
                  "group flex w-[158px] shrink-0 cursor-pointer snap-center flex-col items-center justify-start rounded-lg px-1.5 pb-1.5 text-center text-[15px] leading-tight font-medium -outline-offset-4!",
                  pinned && "bg-background/35"
                )}
              >
                <Hanger />
                <PieceArt
                  named
                  piece={piece}
                  className={cn(
                    "mb-1.5 block h-[190px] w-full origin-top transition-transform duration-200 group-hover:-rotate-[1.5deg]",
                    !piece.available && "opacity-45"
                  )}
                />
                {/* A third line, so a long name doesn't cut off the warmth. */}
                <span className={warmth ? "line-clamp-3" : "line-clamp-2"}>
                  {pieceName(piece)}
                  {warmth && (
                    <>
                      {" "}
                      <span className="whitespace-nowrap">
                        - {strings.warmths[warmth]}
                      </span>
                    </>
                  )}
                </span>
                {status && (
                  <Badge className="mt-1 bg-foreground text-background">
                    {status}
                  </Badge>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}
