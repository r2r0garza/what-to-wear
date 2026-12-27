import type { SamplePiece, SampleShape } from "@/lib/sample-clothes"

const SHAPES: Record<SampleShape, string> = {
  dress: "M56 8h9q15 24 30 0h9l5 50-9 26 33 104q-53 13-106 0L60 84l-9-26z",
  blazer:
    "M56 8l24 7 24-7 32 20 11 104-21 4-7-64 3 70q-42 9-84 0l3-70-7 64-21-4 11-104z",
  top: "M54 8q26 22 52 0l32 20 11 56-24 7-7-28 2 68q-40 9-80 0l2-68-7 28-24-7 11-56z",
  skirt: "M50 14h60l28 146q-58 15-116 0z",
  pants: "M46 8h68l13 182H89L80 74l-9 116H33z",
  shoe: "M22 104q30-2 52 26 24 27 66 28 9 13-6 15H88q-30-10-46-32l-3 40h-9l-6-44z",
  bag: "M30 84h100l12 84q-62 10-124 0z",
  scarf: "M52 10q28 18 56 0l8 26-22 12 10 130H72l4-128-28-14z",
}

const SEAMS: Partial<Record<SampleShape, string>> = {
  blazer: "M56 8l24 72 24-72M80 80v66",
  pants: "M46 20h68M80 20v54",
  skirt: "M50 26h60M66 30l-10 130M96 30l12 130",
  dress: "M60 84h40M72 90l-12 98M90 90l14 98",
  bag: "M52 84q28-82 56 0M27 108h106",
  scarf: "M80 170v14M88 170v14M96 170v14",
}

/** Fills the drawings refer to. Render once on any page that shows them. */
export function SampleDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <defs>
        <linearGradient id="sheen" x1="0" x2="1" y1="0" y2=".25">
          <stop offset="0" stopColor="#fff" stopOpacity=".22" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
          <stop offset=".62" stopColor="#200" stopOpacity=".2" />
          <stop offset="1" stopColor="#200" stopOpacity=".28" />
        </linearGradient>
        <pattern
          id="stripe"
          width="14"
          height="14"
          patternUnits="userSpaceOnUse"
        >
          <path fill="#20305c" d="M0 0h14v5H0z" />
        </pattern>
        <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="3.4" fill="#fff" />
          <circle cx="17" cy="17" r="3.4" fill="#fff" />
        </pattern>
      </defs>
    </svg>
  )
}

export function SampleDrawing({
  piece,
  hidden,
  className,
}: {
  piece: SamplePiece
  hidden: boolean
  className?: string
}) {
  const { shape, fill, pattern } = piece.drawing
  return (
    <svg
      viewBox="0 0 160 200"
      role="img"
      aria-label={piece.name}
      aria-hidden={hidden}
      className={className}
    >
      <path d={SHAPES[shape]} fill={fill} />
      {pattern && <path d={SHAPES[shape]} fill={`url(#${pattern})`} />}
      <path d={SHAPES[shape]} fill="url(#sheen)" />
      <path d={SEAMS[shape]} fill="none" stroke="#0004" strokeWidth="2.5" />
    </svg>
  )
}
