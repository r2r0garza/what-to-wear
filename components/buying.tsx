"use client"

import { useRef } from "react"
import { ChevronDownIcon } from "lucide-react"
import { bought, correctTryout, notBuying, tryOn } from "@/app/actions"
import type { Rating } from "@/lib/categories"
import type { Piece } from "@/lib/pieces"
import { strings } from "@/lib/strings"
import type { Tryout } from "@/lib/tryouts"
import { PieceArt, pieceName } from "./closet/piece-art"
import { useUploads } from "./closet/use-uploads"
import { LookCard, useCardAction } from "./stylist/look-card"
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
import { Input } from "./ui/input"
import { useRefreshWhile } from "./use-refresh-while"

const t = strings.buying

const RATING_DOT: Record<Rating, string> = {
  worth: "🟢",
  similar: "🔴",
  consider: "🟡",
}

function Candidate({
  piece,
  tryout,
  closet,
  isLatest,
  onGone,
}: Tryout & {
  closet: Piece[]
  isLatest: boolean
  /** Takes the focus, since the card that was used goes away. */
  onGone: () => void
}) {
  const { pending, problem, run } = useCardAction()
  const { status, rating, verdict, looks } = tryout
  const similar = tryout.similar.flatMap(
    (id) => closet.find((p) => p.id === id) ?? []
  )
  const working = status === "pending"
  const failed = !working && status !== "done"
  const name = pieceName(piece)
  const own = new Set(
    looks.flatMap((look) => look.pieces.filter((id) => id !== piece.id))
  )
  const buy = (keepLooks: boolean) =>
    run(async () => {
      await bought(piece.id, keepLooks)
      onGone()
    })

  return (
    <article
      aria-labelledby={`name-${piece.id}`}
      className="grid gap-4 rounded-xl border-[1.5px] bg-card p-4.5 md:p-5.5"
    >
      <div className="grid gap-x-5.5 gap-y-4 sm:grid-cols-[200px_minmax(0,1fr)]">
        <PieceArt
          piece={piece}
          size="display"
          className="h-[240px] w-full sm:h-[260px]"
        />
        <div className="grid content-start gap-3">
          <h2 id={`name-${piece.id}`} className="text-2xl">
            {name}
          </h2>
          {piece.name && (
            <details className="group/wrong -mt-3">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-lg text-[15px] underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 [&::-webkit-details-marker]:hidden">
                {t.wrong}
                <ChevronDownIcon
                  aria-hidden
                  className="size-4 group-open/wrong:rotate-180"
                />
              </summary>
              <form
                className="mt-1 flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  run(() =>
                    correctTryout(piece.id, String(form.get("correction")))
                  )
                }}
              >
                <Input
                  name="correction"
                  required
                  maxLength={300}
                  defaultValue={piece.correction}
                  aria-label={t.correction(name)}
                  placeholder={t.correctionHint}
                  className="min-w-0 flex-[1_1_170px]"
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={working || pending}
                >
                  {t.correct}
                </Button>
              </form>
            </details>
          )}
          <div role="status" className="grid gap-3">
            {working && (
              <p>
                {piece.describeStatus === "pending" ? t.looking : t.working}
              </p>
            )}
            {failed && (
              <p className="font-semibold">
                {status === "incomplete" || status === "invalid"
                  ? t.failed[status]
                  : strings.aiErrors[status]}
              </p>
            )}
            {status === "done" && (
              <>
                {rating && (
                  <p className="flex items-baseline gap-2 text-lg leading-snug font-semibold">
                    <span aria-hidden>{RATING_DOT[rating]}</span>
                    {t.ratings[rating]}
                  </p>
                )}
                {verdict && <p>{verdict}</p>}
                {similar.length > 0 && (
                  <div>
                    <p className="mb-2 text-[15px] text-muted-foreground">
                      {rating === "similar" ? t.similar : t.closest}
                    </p>
                    <div className="flex gap-3">
                      {similar.map((p) => (
                        <figure
                          key={p.id}
                          className="w-24 text-center text-sm leading-tight"
                        >
                          <PieceArt piece={p} className="mb-1.5 h-28 w-full" />
                          {/* The picture already says its name. */}
                          <figcaption aria-hidden>{pieceName(p)}</figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                )}
                <p className="font-semibold">
                  {t.result(looks.length, own.size)}
                </p>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {looks.length ? (
              <AlertDialog>
                <AlertDialogTrigger render={<Button disabled={pending} />}>
                  {t.buy}
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t.buyTitle}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t.buyText(looks.length)}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t.notYet}</AlertDialogCancel>
                    <AlertDialogAction
                      variant="outline"
                      disabled={pending}
                      onClick={() => buy(false)}
                    >
                      {t.onlyPiece}
                    </AlertDialogAction>
                    <AlertDialogAction
                      disabled={pending}
                      onClick={() => buy(true)}
                    >
                      {t.withLooks}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <Button disabled={pending} onClick={() => buy(false)}>
                {t.buy}
              </Button>
            )}
            <AlertDialog>
              <AlertDialogTrigger
                render={<Button variant="outline" disabled={pending} />}
              >
                {t.drop}
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t.dropTitle(name)}</AlertDialogTitle>
                  <AlertDialogDescription>{t.dropText}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t.keep}</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        await notBuying(piece.id)
                        onGone()
                      })
                    }
                  >
                    {t.confirmDrop}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const event = String(new FormData(e.currentTarget).get("event"))
              run(() => tryOn(piece.id, event))
            }}
          >
            <Input
              name="event"
              maxLength={300}
              defaultValue={tryout.event}
              aria-label={t.event(name)}
              placeholder={t.eventHint}
              className="min-w-0 flex-[1_1_170px]"
            />
            <Button
              type="submit"
              variant="outline"
              disabled={working || pending}
            >
              {t.again}
            </Button>
          </form>
          <p role="status" className="text-[15px] empty:-mt-3">
            {problem}
          </p>
        </div>
      </div>
      {looks.length > 0 && (
        <details open={isLatest} className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/30 [&::-webkit-details-marker]:hidden">
            {t.looks(looks.length)}
            <ChevronDownIcon
              aria-hidden
              className="size-4 group-open:rotate-180"
            />
          </summary>
          <div className="mt-3 grid gap-4">
            {looks.map((look) => (
              <LookCard
                key={look.id}
                look={{
                  ...look,
                  day: null,
                  savedAt: null,
                  rejectedAt: null,
                  wornOn: null,
                  mannequinId: null,
                  mannequinStatus: "idle",
                }}
                all={[piece, ...closet]}
                showEvent
                photosClassName="bg-background"
              />
            ))}
          </div>
        </details>
      )}
    </article>
  )
}

/** What they may buy, each with an honest answer and outfits to go by. */
export function Buying({
  tryouts,
  closet,
}: {
  tryouts: Tryout[]
  closet: Piece[]
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const { upload, progress, problem } = useUploads({ purpose: "considering" })
  useRefreshWhile(tryouts.some(({ tryout }) => tryout.status === "pending"))
  return (
    <>
      <div className="grid justify-items-start gap-3">
        <p className="max-w-2xl">{t.intro}</p>
        <Button
          ref={addButton}
          className="w-full md:w-auto"
          disabled={!!progress}
          onClick={() => fileInput.current?.click()}
        >
          {t.add}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*,.heic,.heif"
          hidden
          aria-label={t.addLabel}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ""
            upload(files)
          }}
        />
        <p role="status" className="text-[15px] empty:-mt-3">
          {progress || problem}
        </p>
      </div>
      {tryouts.map((tryout, i) => (
        <Candidate
          key={tryout.piece.id}
          {...tryout}
          closet={closet}
          isLatest={i === 0}
          onGone={() => addButton.current?.focus()}
        />
      ))}
    </>
  )
}
