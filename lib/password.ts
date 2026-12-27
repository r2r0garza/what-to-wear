import { randomBytes, scrypt, timingSafeEqual } from "node:crypto"

// OWASP's scrypt setting: about 128 MB and a fraction of a second per try.
const PARAMS = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, PARAMS, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  )

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return `${salt.toString("base64")}:${key.toString("base64")}`
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(":").map((s) => Buffer.from(s, "base64"))
  return timingSafeEqual(await derive(password, salt), key)
}
