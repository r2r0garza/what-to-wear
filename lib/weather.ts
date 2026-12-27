import { z } from "zod"
import { addDays, PAST_YEARS } from "./dates.ts"

export const SKIES = [
  "clear",
  "cloudy",
  "fog",
  "drizzle",
  "rain",
  "snow",
  "storm",
] as const
export type Sky = (typeof SKIES)[number]

/** One day, in °C. The three parts of the day are what it feels like. */
export type Weather = {
  sky: Sky
  low: number
  high: number
  morning: number
  afternoon: number
  evening: number
  /** Chance of rain or snow, in percent. For past years, how often it did. */
  rain: number | null
}

export type Spot = { lat: number; lon: number }

const places = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        country_code: z.string().optional(),
      })
    )
    .default([]),
})

const numbers = z.array(z.number().nullable())
const reports = z.object({
  daily: z.object({
    time: z.array(z.string()),
    weather_code: numbers,
    temperature_2m_min: numbers,
    temperature_2m_max: numbers,
    // Forecasts have a chance of rain, past days how many millimeters fell.
    precipitation_probability_max: numbers.optional(),
    precipitation_sum: numbers.optional(),
  }),
  hourly: z.object({ apparent_temperature: numbers }),
})

const DAILY = "weather_code,temperature_2m_min,temperature_2m_max"

async function get<T>(
  url: string,
  query: Record<string, string>,
  schema: z.ZodType<T>,
  signal: AbortSignal
) {
  const response = await fetch(`${url}?${new URLSearchParams(query)}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (!response.ok) throw new Error(`Weather service: ${response.status}`)
  return schema.parse(await response.json())
}

/** The best known place with this name. The country tells namesakes apart. */
export async function findPlace(
  city: string,
  country: string | null,
  signal: AbortSignal
): Promise<(Spot & { name: string }) | null> {
  const { results } = await get(
    "https://geocoding-api.open-meteo.com/v1/search",
    { name: city, count: "20" },
    places,
    signal
  )
  const found = country
    ? results.find((r) => r.country_code === country.toUpperCase())
    : results[0]
  return found
    ? { name: found.name, lat: found.latitude, lon: found.longitude }
    : null
}

/** World Meteorological Organization weather codes. */
function sky(code: number): Sky {
  if (code <= 1) return "clear"
  if (code <= 3) return "cloudy"
  if (code <= 48) return "fog"
  if (code <= 57) return "drizzle"
  if (code <= 67 || (code >= 80 && code <= 82)) return "rain"
  if (code <= 86) return "snow"
  return "storm"
}

/** The weather of each day in a report. Null where it is incomplete. */
async function report(
  url: string,
  { lat, lon }: Spot,
  query: Record<string, string>,
  signal: AbortSignal
) {
  const { daily, hourly } = await get(
    url,
    {
      latitude: String(lat),
      longitude: String(lon),
      hourly: "apparent_temperature",
      timezone: "auto",
      ...query,
    },
    reports,
    signal
  )
  return daily.time.map(
    (date, i): { date: string; weather: Weather | null } => {
      const code = daily.weather_code[i]
      const at = (hour: number) => hourly.apparent_temperature[i * 24 + hour]
      const temperatures = [
        daily.temperature_2m_min[i],
        daily.temperature_2m_max[i],
        at(9),
        at(15),
        at(21),
      ].flatMap((t) => (t == null ? [] : Math.round(t)))
      if (code == null || temperatures.length < 5)
        return { date, weather: null }
      const [low, high, morning, afternoon, evening] = temperatures
      const fell = daily.precipitation_sum?.[i]
      const rain =
        fell == null
          ? (daily.precipitation_probability_max?.[i] ?? null)
          : fell >= 1
            ? 100
            : 0
      return {
        date,
        weather: {
          sky: sky(code),
          low,
          high,
          morning,
          afternoon,
          evening,
          rain,
        },
      }
    }
  )
}

/** The days there is a forecast for, today and about two weeks on, by date. */
export async function forecast(spot: Spot, signal: AbortSignal) {
  const days = await report(
    "https://api.open-meteo.com/v1/forecast",
    spot,
    { daily: `${DAILY},precipitation_probability_max`, forecast_days: "16" },
    signal
  )
  return new Map(
    days.flatMap(({ date, weather }) => (weather ? [[date, weather]] : []))
  )
}

/** The same date in another year. February 29 becomes the 28th. */
function inYear(date: string, year: number) {
  const moved = `${year}${date.slice(4)}`
  return date.endsWith("02-29") ? `${year}-02-28` : moved
}

/**
 * What the weather usually is on some days in a row: the average of the same
 * dates in the last years. Null for days without records.
 */
export async function usualWeather(
  spot: Spot,
  from: string,
  length: number,
  today: string,
  signal: AbortSignal
): Promise<(Weather | null)[]> {
  // Records run about a week behind.
  const recorded = addDays(today, -7)
  let year = Number(today.slice(0, 4))
  while (addDays(inYear(from, year), length - 1) > recorded) year--
  const years = await Promise.all(
    Array.from({ length: PAST_YEARS }, (_, i) => {
      const start = inYear(from, year - i)
      return report(
        "https://archive-api.open-meteo.com/v1/archive",
        spot,
        {
          daily: `${DAILY},precipitation_sum`,
          start_date: start,
          end_date: addDays(start, length - 1),
        },
        signal
      )
    })
  )
  return Array.from({ length }, (_, day) => {
    const past = years.flatMap((days) => days[day]?.weather ?? [])
    if (!past.length) return null
    const mean = (key: Exclude<keyof Weather, "sky">) =>
      Math.round(past.reduce((sum, w) => sum + w[key]!, 0) / past.length)
    const times = (sky: Sky) => past.filter((w) => w.sky === sky).length
    return {
      sky: SKIES.toSorted((a, b) => times(b) - times(a))[0],
      low: mean("low"),
      high: mean("high"),
      morning: mean("morning"),
      afternoon: mean("afternoon"),
      evening: mean("evening"),
      rain: mean("rain"),
    }
  })
}
