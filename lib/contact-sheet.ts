import sharp from "sharp"

// Numbered pictures of the closet, so the AI sees the clothes and not only
// their descriptions.

const COLUMNS = 6
const PER_SHEET = 24
const CELL = { width: 180, height: 230 }
const PHOTO = { width: 172, height: 190 }

// Drawn as squares because a server without fonts would leave text out.
const DIGITS = [
  "111101101101111",
  "010110010010111",
  "111001111100111",
  "111001111001111",
  "101101111001001",
  "111100111001111",
  "111100111101111",
  "111001001001001",
  "111101111101111",
  "111101111001111",
]
const DOT = 5

function numberSvg(n: number, left: number, top: number) {
  return [...String(n)]
    .flatMap((digit, i) =>
      [...DIGITS[Number(digit)]].map((on, dot) => {
        const x = left + i * 4 * DOT + (dot % 3) * DOT
        const y = top + Math.floor(dot / 3) * DOT
        return on === "1"
          ? `<rect x="${x}" y="${y}" width="${DOT}" height="${DOT}"/>`
          : ""
      })
    )
    .join("")
}

/** Photos in order, numbered from 1. A missing photo leaves its place empty. */
export async function contactSheets(photos: (Buffer | null)[]) {
  const sheets: Buffer[] = []
  for (let start = 0; start < photos.length; start += PER_SHEET) {
    const part = photos.slice(start, start + PER_SHEET)
    const width = COLUMNS * CELL.width
    const height = Math.ceil(part.length / COLUMNS) * CELL.height
    const at = (i: number) => ({
      left: (i % COLUMNS) * CELL.width + 4,
      top: Math.floor(i / COLUMNS) * CELL.height + 4,
    })
    const pictures = await Promise.all(
      part.map(
        async (photo, i) =>
          photo && {
            input: await sharp(photo)
              .resize({ ...PHOTO, fit: "inside" })
              .toBuffer(),
            ...at(i),
          }
      )
    )
    const numbers = part
      .map((_, i) =>
        numberSvg(start + i + 1, at(i).left + 2, at(i).top + PHOTO.height + 4)
      )
      .join("")
    sheets.push(
      await sharp({
        create: { width, height, channels: 3, background: "#fff" },
      })
        .composite([
          ...pictures.filter((p) => p !== null),
          {
            input: Buffer.from(
              `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${numbers}</svg>`
            ),
          },
        ])
        .jpeg({ quality: 85 })
        .toBuffer()
    )
  }
  return sheets
}
