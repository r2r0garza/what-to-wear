export { cn } from "cn"

/** How to scroll from code, which the CSS for reduced motion can't change. */
export const smooth = (): ScrollBehavior =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"

/** Where the person is, or null when they would rather not say. */
export const whereabouts = () =>
  new Promise<{ lat: number; lon: number } | null>((resolve) => {
    // Browsers don't count the time their own question stays unanswered.
    setTimeout(resolve, 15_000, null)
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 60 * 60 * 1000 }
    )
    if (!navigator.geolocation) resolve(null)
  })
