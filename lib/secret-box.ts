import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto"
import { readEnv } from "./env.ts"

const key = () => createHash("sha256").update(readEnv().APP_SECRET).digest()

export function encrypt(text: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key(), iv)
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")
}

/** Null when APP_SECRET changed, or the stored value was altered. */
export function decrypt(box: string) {
  const raw = Buffer.from(box, "base64")
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12))
    decipher.setAuthTag(raw.subarray(12, 28))
    return (
      decipher.update(raw.subarray(28), undefined, "utf8") +
      decipher.final("utf8")
    )
  } catch {
    return null
  }
}
