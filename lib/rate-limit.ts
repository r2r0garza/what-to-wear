type Entry = { count: number; resetAt: number }

/**
 * Counts attempts per key within a fixed window.
 * shortcut: counts live in memory, move to the database if there is ever more
 * than one server process.
 */
export function rateLimiter(max: number, windowMs: number, now = Date.now) {
  const entries = new Map<string, Entry>()
  return {
    /** Records one attempt. False once the key is over its limit. */
    hit(key: string) {
      const time = now()
      for (const [k, e] of entries) if (e.resetAt <= time) entries.delete(k)
      const entry = entries.get(key) ?? { count: 0, resetAt: time + windowMs }
      entry.count++
      entries.set(key, entry)
      return entry.count <= max
    },
    clear(key: string) {
      entries.delete(key)
    },
  }
}
