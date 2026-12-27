import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { strings } from "@/lib/strings"
import { cn } from "@/lib/utils"

/** The frame around a page off the closet, such as saved looks. */
export function LooksPage({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <main className="min-h-svh bg-wall pt-6 pb-12">
      <div className="page-width grid gap-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-4xl">{title}</h1>
          <Link
            href="/"
            className={cn(buttonVariants({ variant: "link" }), "px-0")}
          >
            {strings.back}
          </Link>
        </div>
        {children}
      </div>
    </main>
  )
}
