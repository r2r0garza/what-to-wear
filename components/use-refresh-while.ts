import { useEffect } from "react"
import { useRouter } from "next/navigation"

/** Reloads the page's data every few seconds while the AI is at work. */
export function useRefreshWhile(active: boolean) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => router.refresh(), 2500)
    return () => clearInterval(timer)
  }, [active, router])
}
