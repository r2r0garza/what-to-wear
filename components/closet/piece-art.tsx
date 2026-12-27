import { strings } from "@/lib/strings"
import type { Piece } from "@/lib/pieces"
import { cn } from "@/lib/utils"
import type { SamplePiece } from "@/lib/sample-clothes"
import { SampleDrawing } from "./sample-clothes"

export type AnyPiece = Piece | SamplePiece

export const pieceName = (piece: AnyPiece) =>
  piece.name || strings.closet.unnamed

export function PieceArt({
  piece,
  size = "thumb",
  named = false,
  className,
}: {
  piece: AnyPiece
  size?: "thumb" | "display"
  /** The name is written next to it, in the same button. */
  named?: boolean
  className?: string
}) {
  if ("drawing" in piece) {
    return <SampleDrawing piece={piece} hidden={named} className={className} />
  }
  const clean = piece.showClean && piece.cleanId
  // A plain img: Next's image optimizer would keep copies outside the login.
  return (
    <img
      src={`/api/photos/${piece.id}?size=${size}${clean ? `&clean=${clean}` : ""}`}
      alt={named ? "" : pieceName(piece)}
      loading="lazy"
      className={cn(
        clean
          ? "object-contain object-top drop-shadow-[5px_6px_0_#40001522]"
          : "rounded-sm bg-white object-cover shadow-[5px_6px_0_#40001522]",
        className
      )}
    />
  )
}
