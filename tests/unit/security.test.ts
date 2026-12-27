import { describe, expect, it } from "vitest"
import { readEnv } from "../../lib/env"
import { hashPassword, verifyPassword } from "../../lib/password"
import { rateLimiter } from "../../lib/rate-limit"
import { isSameOrigin } from "../../lib/same-origin"
import { decrypt, encrypt } from "../../lib/secret-box"

it("hashes passwords with a new salt and checks them", async () => {
  const [a, b] = [await hashPassword("secret"), await hashPassword("secret")]
  expect(a).not.toBe(b)
  expect(await verifyPassword("secret", a)).toBe(true)
  expect(await verifyPassword("Secret", a)).toBe(false)
})

it("limits tries per key until the window ends", () => {
  let now = 0
  const limiter = rateLimiter(2, 1000, () => now)
  expect([1, 2, 3].map(() => limiter.hit("a"))).toEqual([true, true, false])
  expect(limiter.hit("b")).toBe(true)
  now = 1000
  expect(limiter.hit("a")).toBe(true)
})

describe("isSameOrigin", () => {
  const check = (h: Record<string, string>) => isSameOrigin(new Headers(h))

  it("accepts our own pages, also behind a reverse proxy", () => {
    expect(check({ origin: "https://a.com", host: "a.com" })).toBe(true)
    expect(
      check({
        origin: "https://a.com",
        host: "localhost:3000",
        "x-forwarded-host": "a.com",
      })
    ).toBe(true)
  })

  it("refuses other sites and requests without an origin", () => {
    expect(check({ origin: "https://evil.com", host: "a.com" })).toBe(false)
    expect(check({ origin: "null", host: "a.com" })).toBe(false)
    expect(check({ host: "a.com" })).toBe(false)
  })
})

it("encrypts AI keys, and gives up safely when the secret changed", () => {
  const box = encrypt("sk-very-secret")
  expect(box).not.toContain("secret")
  expect(decrypt(box)).toBe("sk-very-secret")

  const original = process.env.APP_SECRET
  process.env.APP_SECRET = "another-secret-".repeat(4)
  expect(decrypt(box)).toBeNull()
  process.env.APP_SECRET = original
})

it("explains a wrong setting by name", () => {
  expect(() => readEnv({ DATA_DIR: " " } as never)).toThrow(/DATA_DIR/)
  expect(() => readEnv({} as never)).toThrow(/openssl rand/)
  expect(() => readEnv({ APP_SECRET: "short" } as never)).toThrow(/APP_SECRET/)
})
