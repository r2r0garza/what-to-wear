"use client"

import { useEffect, useEffectEvent, useState, useTransition } from "react"
import { checkCodexSignIn, startCodexSignIn } from "@/app/actions"
import { Button, buttonVariants } from "@/components/ui/button"
import { Field, FieldDescription } from "@/components/ui/field"
import type { ModelList } from "@/lib/ai/types"
import { strings } from "@/lib/strings"

const t = strings.settings.codex

type Pending = { url: string; code: string; intervalMs: number }

export function CodexSignIn({
  signedIn,
  onDone,
}: {
  signedIn: boolean
  onDone: (models: ModelList) => void
}) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [message, setMessage] = useState("")
  const [starting, startTransition] = useTransition()

  /** True while it is worth asking again. */
  const check = useEffectEvent(async () => {
    const result = await checkCodexSignIn().catch(() => "failed" as const)
    if (result === "waiting") return true
    setPending(null)
    if (typeof result === "string") setMessage(t[result])
    else if ("error" in result) setMessage(strings.aiErrors[result.error])
    else onDone(result.models)
    return false
  })

  useEffect(() => {
    if (!pending) return
    let timer: ReturnType<typeof setTimeout>
    let left = false
    const wait = () => {
      timer = setTimeout(async () => {
        if ((await check()) && !left) wait()
      }, pending.intervalMs)
    }
    wait()
    return () => {
      left = true
      clearTimeout(timer)
    }
  }, [pending])

  const start = () =>
    startTransition(async () => {
      setMessage("")
      const next = await startCodexSignIn().catch(() => null)
      setPending(next)
      if (!next) setMessage(t.failed)
    })

  return (
    <Field>
      <FieldDescription>{t.hint}</FieldDescription>
      {pending ? (
        <div className="grid justify-items-center gap-3 rounded-lg bg-secondary p-4 text-center">
          <a
            href={pending.url}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants()}
          >
            {t.open}
          </a>
          <p>
            {t.codeLabel}
            <strong className="block text-2xl tracking-widest select-all">
              {pending.code}
            </strong>
          </p>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={starting}
          onClick={start}
        >
          {starting ? t.starting : signedIn ? t.signInAgain : t.signIn}
        </Button>
      )}
      <p role="status" className="text-[15px]">
        {pending ? t.waiting : message || (signedIn && t.signedIn)}
      </p>
    </Field>
  )
}
