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
  const { request } = stylist
  const waiting =
    request?.kind === "new" && ["pending", "dates"].includes(request.status)
  const [pins, setPins] = useState(waiting ? request.pins : [])
  const [weather, setWeather] = useState(waiting ? request.weather : "")
  // Both are for one event. Once its ideas are there, they leave the form,
  // unless they were changed while waiting.
  const answered =
    request?.kind === "new" && request.status === "idle"
      ? request.startedAt
      : null
  const [cleared, setCleared] = useState(answered)
  if (request && answered && answered !== cleared) {
    setCleared(answered)
    setPins(pins.filter((id) => !request.pins.includes(id)))
    if (weather.trim() === request.weather) setWeather("")
  }
  // A pinned piece may have been removed, or gone to the laundry.
  const pinned = all.filter((p) => p.available && pins.includes(p.id))
  const formRef = useRef<HTMLTextAreaElement>(null)

  useRefreshWhile(
    request?.status === "pending" ||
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
        weather={weather}
        onWeather={setWeather}
        onClearPins={() => setPins([])}
        formRef={formRef}
      />
    </>
  )
}
