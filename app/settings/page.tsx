import Link from "next/link"
import { SettingsForm } from "@/components/settings-form"
import { buttonVariants } from "@/components/ui/button"
import { settingsView } from "@/lib/ai/settings"
import { requireAdmin } from "@/lib/session"
import { strings } from "@/lib/strings"
import { cn } from "@/lib/utils"

export default async function SettingsPage() {
  await requireAdmin()
  const t = strings.settings
  return (
    <main className="min-h-svh bg-wall py-6">
      <div className="mx-auto max-w-xl px-4">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-4xl">{t.title}</h1>
          <Link
            href="/"
            className={cn(buttonVariants({ variant: "link" }), "px-0")}
          >
            {strings.back}
          </Link>
        </div>
        <div className="rounded-2xl bg-card p-6">
          <SettingsForm settings={settingsView()} />
        </div>
      </div>
    </main>
  )
}
