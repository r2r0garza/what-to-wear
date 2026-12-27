import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { addDays, today } from "@/lib/dates"
import type { IdeasView } from "@/lib/ideas"
import { strings } from "@/lib/strings"
import { smooth } from "@/lib/utils"

const t = strings.stylist.trip

type Trip = NonNullable<NonNullable<IdeasView["request"]>["trip"]>

/** Asks when a trip is, before the stylist can plan it. */
export function TripDates({
  trip,
  busy,
  arrived,
  onDates,
}: {
  trip: Trip
  busy: boolean
  /** Whether it was asked for just now, and not on an earlier visit. */
  arrived: boolean
  /** Null when they don't know yet. */
  onDates: (dates: { from: string; to: string } | null) => void
}) {
  const last = (from: string) =>
    from && trip.days ? addDays(from, trip.days - 1) : ""
  const [from, setFrom] = useState(trip.start ?? "")
  const [to, setTo] = useState(last(from))

  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!arrived) return
    form.current?.scrollIntoView({ block: "center", behavior: smooth() })
    form.current?.querySelector("input")?.focus({ preventScroll: true })
  }, [arrived])

  return (
    <form
      ref={form}
      aria-labelledby="trip-title"
      className="mt-2 grid max-w-xl gap-4 rounded-xl border-[1.5px] bg-card p-5.5"
      onSubmit={(e) => {
        e.preventDefault()
        onDates({ from, to })
      }}
    >
      <div>
        <h3 id="trip-title" className="text-2xl">
          {t.title}
        </h3>
        <p className="mt-1 text-[15px] text-muted-foreground">{t.hint}</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5">
        <Field>
          <FieldLabel htmlFor="trip-from">{t.from}</FieldLabel>
          <Input
            id="trip-from"
            type="date"
            required
            min={today()}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value)
              // A half-typed date has a year like 0002.
              if (e.target.validity.valid) setTo(last(e.target.value) || to)
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="trip-to">{t.to}</FieldLabel>
          <Input
            id="trip-to"
            type="date"
            required
            min={from || today()}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" disabled={busy}>
          {t.plan}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => onDates(null)}
        >
          {t.unknown}
        </Button>
      </div>
    </form>
  )
}
