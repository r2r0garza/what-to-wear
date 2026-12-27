import { readFileSync } from "node:fs"
import sharp from "sharp"
import { describe, expect, it } from "vitest"
import { BadPhotoError, processPhoto } from "../../lib/photos"

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url))

const pixel = async (image: Buffer, left: number, top: number) => [
  ...(await sharp(image)
    .extract({ left, top, width: 1, height: 1 })
    .raw()
    .toBuffer()),
]

describe("processPhoto", () => {
  // Both files hold a red and a blue half, stored sideways, with a camera name
  // and a GPS position. The HEIC one is in Display P3, like an iPhone photo.
  it.each(["sideways.jpg", "sideways.heic"])(
    "turns %s upright, keeps its colors and drops its metadata",
    async (name) => {
      const { display, thumb } = await processPhoto(fixture(name))
      const meta = await sharp(display).metadata()
      expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 400, 600])
      expect([meta.exif, meta.icc, meta.xmp, meta.iptc]).toEqual(
        Array(4).fill(undefined)
      )
      expect(display.includes("SecretCam")).toBe(false)

      const [top, bottom] = [
        await pixel(display, 200, 50),
        await pixel(display, 200, 550),
      ]
      for (const [actual, wanted] of [
        [top, [208, 32, 32]],
        [bottom, [32, 64, 192]],
      ]) {
        actual.forEach((v, i) =>
          expect(Math.abs(v - wanted[i])).toBeLessThan(6)
        )
      }
      expect((await sharp(thumb).metadata()).height).toBe(400)
    }
  )

  it("shrinks big photos and puts transparent ones on white", async () => {
    const png = await sharp({
      create: { width: 3000, height: 1500, channels: 4, background: "#0000" },
    })
      .png()
      .toBuffer()
    const { display } = await processPhoto(png)
    const meta = await sharp(display).metadata()
    expect([meta.width, meta.height]).toEqual([1100, 550])
    expect(await pixel(display, 5, 5)).toEqual([255, 255, 255])
  })

  it("refuses files that are not photos, whatever they claim to be", async () => {
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")
    const brokenJpeg = Buffer.from("\xff\xd8\xffnot really", "latin1")
    for (const data of [Buffer.alloc(0), svg, brokenJpeg]) {
      await expect(processPhoto(data)).rejects.toThrow(BadPhotoError)
    }
  })

  it("refuses a small file that unpacks into a huge picture", async () => {
    const bomb = await sharp({
      create: { width: 9000, height: 9000, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer()
    await expect(processPhoto(bomb)).rejects.toThrow(BadPhotoError)
  })
})
