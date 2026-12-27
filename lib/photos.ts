import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import decodeHeic from "heic-decode"
import sharp from "sharp"
import { dataDir } from "./env.ts"

export const MAX_PHOTO_BYTES = 25 * 1024 * 1024
// Room for a 48-megapixel phone photo. Anything larger is refused unread.
const MAX_PIXELS = 64_000_000

const DISPLAY_SIZE = 1100
const THUMB_SIZE = 400

export type PhotoSize = "display" | "thumb"

export class BadPhotoError extends Error {}

/** Identifies a photo by its first bytes, never by its name or claimed type. */
export function sniffFormat(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg"
  if (data.subarray(0, 8).toString("latin1") === "\x89PNG\r\n\x1a\n")
    return "png"
  const tag = data.subarray(8, 12).toString("latin1")
  if (data.subarray(0, 4).toString("latin1") === "RIFF" && tag === "WEBP")
    return "webp"
  if (
    data.subarray(4, 8).toString("latin1") === "ftyp" &&
    ["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(tag)
  )
    return "heic"
  return null
}

/** Puts a color profile into a JPEG, as an APP2 block right after the start. */
function withProfile(jpeg: Buffer, icc: Buffer) {
  const head = Buffer.from("\xff\xe2\0\0ICC_PROFILE\0\x01\x01", "latin1")
  head.writeUInt16BE(head.length - 2 + icc.length, 2)
  return Buffer.concat([jpeg.subarray(0, 2), head, icc, jpeg.subarray(2)])
}

/**
 * sharp reads HEIC headers but cannot decode the picture (HEVC is patented).
 * shortcut: decoding blocks the server for a second or so per photo, move it to
 * a worker thread if several people ever upload at once.
 */
async function heicToJpeg(data: Buffer, icc?: Buffer) {
  const { width, height, data: pixels } = await decodeHeic({ buffer: data })
  const jpeg = await sharp(Buffer.from(pixels), {
    raw: { width, height, channels: 4 },
  })
    .resize({
      width: 2200,
      height: 2200,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#fff" })
    .jpeg({ quality: 95, chromaSubsampling: "4:4:4" })
    .toBuffer()
  // iPhones use Display P3. Without its profile the clothes would look dull.
  return icc && icc.length < 60_000 ? withProfile(jpeg, icc) : jpeg
}

/**
 * Turns an upload into the two JPEGs we keep: upright, in sRGB, and without
 * metadata such as location, which sharp drops unless asked to keep it.
 */
export async function processPhoto(data: Buffer) {
  const format = sniffFormat(data)
  if (!format) throw new BadPhotoError("Not a supported photo")
  try {
    const { width, height, icc } = await sharp(data, {
      limitInputPixels: MAX_PIXELS,
    }).metadata()
    if (width * height > MAX_PIXELS) throw new Error("Too many pixels")

    const source = format === "heic" ? await heicToJpeg(data, icc) : data
    const display = await sharp(source, { limitInputPixels: MAX_PIXELS })
      .autoOrient()
      .resize({
        width: DISPLAY_SIZE,
        height: DISPLAY_SIZE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#fff" })
      .jpeg({ quality: 85 })
      .toBuffer()
    const thumb = await sharp(display)
      .resize({
        width: THUMB_SIZE,
        height: THUMB_SIZE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 80 })
      .toBuffer()
    return { display, thumb }
  } catch (cause) {
    throw new BadPhotoError("The photo could not be read", { cause })
  }
}

/**
 * Turns the AI's cut-out into the two pictures we keep. The empty space around
 * the piece goes, so it hangs from the hanger rather than below it.
 */
export async function processCutOut(data: Buffer) {
  const image = sharp(data, { limitInputPixels: MAX_PIXELS }).ensureAlpha()
  const { channels } = await image.stats()
  if (!channels[3].max) throw new Error("The picture is empty")
  const trimmed = await image.trim().png().toBuffer()
  const at = (size: number) =>
    sharp(trimmed)
      .resize({
        width: size,
        height: size,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer()
  return { display: await at(DISPLAY_SIZE), thumb: await at(THUMB_SIZE) }
}

type PhotoKind = "jpg" | "webp"

// Ids are UUIDs we made. Callers look the piece up before asking for its file.
// Real photos are .jpg under the piece's id, cut-outs .webp under their own.
const photoPath = (id: string, size: PhotoSize, kind: PhotoKind) =>
  path.join(dataDir(), "photos", `${id}.${size}.${kind}`)

export async function savePhoto(
  id: string,
  photo: Record<PhotoSize, Buffer>,
  kind: PhotoKind = "jpg"
) {
  await mkdir(path.join(dataDir(), "photos"), { recursive: true })
  await writeFile(photoPath(id, "display", kind), photo.display)
  await writeFile(photoPath(id, "thumb", kind), photo.thumb)
}

export const readPhoto = (
  id: string,
  size: PhotoSize,
  kind: PhotoKind = "jpg"
) => readFile(photoPath(id, size, kind))

export async function deletePhoto(id: string, kind: PhotoKind = "jpg") {
  await rm(photoPath(id, "display", kind), { force: true })
  await rm(photoPath(id, "thumb", kind), { force: true })
}
