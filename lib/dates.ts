export const DAY = 24 * 60 * 60 * 1000

/** Today where the person is, as 2026-12-31. */
export function today() {
  const now = new Date()
  const two = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** Counts on from a date such as 2026-12-31. */
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)

/** How many years the usual weather of a date is taken from. */
export const PAST_YEARS = 5
