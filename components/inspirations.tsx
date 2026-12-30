"use client"

import { useRef, useState } from "react"
import {
  addInspiration,
  dropInspiration,
  retryInspiration,
  approveInspiration,
} from "@/app/actions"
import type { Inspiration } from "@/lib/inspiration"
import { strings } from "@/lib/strings"
import { useUploads } from "./closet/use-uploads"
import { useCardAction } from "./stylist/look-card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./ui/alert-dialog"
import { Button } from "./ui/button"
import { Textarea } from "./ui/textarea"
import { useRefreshWhile } from "./use-refresh-while"

const t = strings.inspiration

function Card({
  one: { id, title, isPicture, status, tips, approvedAt, isOld },
  onGone,
}: {
  one: Inspiration
  /** Takes the focus, since the card that was used goes away. */
  onGone: () => void
}) {
  const { pending, problem, run } = useCardAction()
  const [editing, setEditing] = useState(false)
  const [drafts, setDrafts] = useState<string[]>()
  const working = status === "pending"
  const failed = !working && status !== "done"
  const open = status === "done" && tips.length > 0 && (!approvedAt || editing)
  const shown = drafts ?? tips
  const name = title || (isPicture ? t.picture : t.article)
  const save = () =>
    run(async () => {
      await approveInspiration(id, shown)
      setEditing(false)
      setDrafts(undefined)
    })

  return (
    <article
      aria-labelledby={`title-${id}`}
      className="grid content-start gap-4 rounded-xl border-[1.5px] bg-card p-4.5 md:p-5.5"
    >
      <div className="flex items-start gap-4">
        {isPicture && (
          // A plain img: Next's image optimizer would keep copies outside the login.
          <img
            src={`/api/photos/${id}?size=thumb`}
            alt={t.pictureAlt(name)}
            className="h-28 w-24 rounded-lg object-cover"
          />
        )}
        <div className="min-w-0 flex-1">
          <h2 id={`title-${id}`} className="text-2xl wrap-anywhere">
            {name}
          </h2>
          <p role="status" className="mt-1 text-[15px]">
            {working && t.working}
            {failed && strings.aiErrors[status]}
            {status === "done" &&
              (!tips.length
                ? t.nothing
                : isOld
                  ? t.old
                  : approvedAt
                    ? t.since(
                        approvedAt.toLocaleDateString("en", {
                          // No day, which could be off by one in their time zone.
                          month: "long",
                          year: "numeric",
                          timeZone: "UTC",
                        })
                      )
                    : t.check)}
          </p>
        </div>
      </div>
      {open ? (
        <div className="grid gap-2">
          {shown.map((tip, i) => (
            <Textarea
              key={i}
              rows={1}
              maxLength={200}
              aria-label={t.tip(i + 1)}
              value={tip}
              onChange={(e) => setDrafts(shown.with(i, e.target.value))}
            />
          ))}
          <p className="text-sm text-muted-foreground">{t.editHint}</p>
        </div>
      ) : (
        tips.length > 0 && (
          <ul className="grid list-disc gap-1.5 pl-5">
            {tips.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        )
      )}
      <div className="flex flex-wrap gap-2">
        {open && (
          <Button
            disabled={pending || !shown.some((tip) => tip.trim())}
            onClick={save}
          >
            {approvedAt ? t.save : t.use}
          </Button>
        )}
        {isOld && !editing && (
          <Button disabled={pending} onClick={save}>
            {t.useAgain}
          </Button>
        )}
        {approvedAt && !editing && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            {t.edit}
          </Button>
        )}
        {failed && (
          <Button
            disabled={pending}
            onClick={() => run(() => retryInspiration(id))}
          >
            {t.retry}
          </Button>
        )}
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button
                variant="outline"
                disabled={pending}
                aria-label={t.removeLabel(name)}
              />
            }
          >
            {t.remove}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t.removeTitle}</AlertDialogTitle>
              <AlertDialogDescription>{t.removeText}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t.keep}</AlertDialogCancel>
              <AlertDialogAction
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    await dropInspiration(id)
                    onGone()
                  })
                }
              >
                {t.confirmRemove}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <p role="status" className="text-[15px] empty:-mt-4">
        {problem}
      </p>
    </article>
  )
}

/** Articles and pictures they like, and the tips the stylist takes from them. */
export function Inspirations({
  inspirations,
}: {
  inspirations: Inspiration[]
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const article = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState("")
  const [full, setFull] = useState(false)
  const { pending, problem, run } = useCardAction()
  const pictures = useUploads({ purpose: "inspiration" })
  useRefreshWhile(inspirations.some((one) => one.status === "pending"))
  return (
    <>
      <p className="max-w-2xl">{t.intro}</p>
      <form
        className="grid max-w-2xl gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            const added = await addInspiration(text)
            setFull(!added)
            if (added) setText("")
          })
        }}
      >
        <Textarea
          ref={article}
          rows={4}
          maxLength={30_000}
          // A whole article would push everything else off the screen.
          className="max-h-60 min-h-28"
          aria-label={t.textLabel}
          placeholder={t.textHint}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !text.trim()}>
            {t.addText}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!!pictures.progress}
            onClick={() => fileInput.current?.click()}
          >
            {t.addPictures}
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          hidden
          aria-label={t.addPicturesLabel}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ""
            pictures.upload(files)
          }}
        />
        <p role="status" className="text-[15px] empty:-mt-3">
          {pictures.progress ||
            pictures.problem ||
            problem ||
            (full && strings.uploadErrors.tooManyInspirations)}
        </p>
      </form>
      {!inspirations.length && <p>{t.empty}</p>}
      <div className="grid items-start gap-5 md:grid-cols-2">
        {inspirations.map((one) => (
          <Card
            key={one.id}
            one={one}
            onGone={() => article.current?.focus()}
          />
        ))}
      </div>
    </>
  )
}
