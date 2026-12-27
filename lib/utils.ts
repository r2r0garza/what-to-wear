export { cn } from "cn"

/** How to scroll from code, which the CSS for reduced motion can't change. */
export const smooth = (): ScrollBehavior =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
