"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { SAMPLE_CLOTHES } from "@/lib/sample-clothes"
import type { IdeasView } from "@/lib/ideas"
import type { Piece } from "@/lib/pieces"
import { Closet } from "./closet/closet"
import type { AnyPiece } from "./closet/piece-art"
import { Stylist } from "./stylist/stylist"

/** Reloads the page's data every few seconds while the AI is at work. */
function useRefreshWhile(active: boolean) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => router.refresh(), 2500)
    return () => clearInterval(timer)
  }, [active, router])
}

/** The closet and the stylist below it, which share the pinned pieces. */
export function Home({
  pieces,
  stylist,
  isAdmin,
  canClean,
}: {
  pieces: Piece[]
  stylist: IdeasView
  isAdmin: boolean
  canClean: boolean
}) {
  const all: AnyPiece[] = pieces.length ? pieces : SAMPLE_CLOTHES
  const [pins, setPins] = useState(stylist.request?.pins ?? [])
  // A pinned piece may have been removed, or gone to the laundry.
  const pinned = all.filter((p) => p.available && pins.includes(p.id))
  const formRef = useRef<HTMLTextAreaElement>(null)

  useRefreshWhile(
    stylist.request?.status === "pending" ||
      pieces.some((p) => [p.describeStatus, p.cleanStatus].includes("pending"))
  )

  return (
    <>
      <Closet
        pieces={pieces}
        all={all}
        pins={pinned.map((p) => p.id)}
        onPin={(id) =>
          setPins((ids) =>
            ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
          )
        }
        savedCount={stylist.savedCount}
        rejectedCount={stylist.rejectedCount}
        formRef={formRef}
        isAdmin={isAdmin}
        canClean={canClean}
      />
      <Stylist
        view={stylist}
        all={all}
        pinned={pinned}
        onClearPins={() => setPins([])}
        formRef={formRef}
      />
    </>
  )
}
