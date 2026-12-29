"use client"

import {
  startTransition,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react"
import Link from "next/link"
import { MenuIcon } from "lucide-react"
import { cleanUp, describe, logout, skipCleanUps } from "@/app/actions"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CATEGORIES } from "@/lib/categories"
import type { Piece } from "@/lib/pieces"
import { strings } from "@/lib/strings"
import { cn } from "@/lib/utils"
import type { AnyPiece } from "./piece-art"
import { PieceDialog } from "./piece-dialog"
import { Rail } from "./rail"
import { SampleDefs } from "./sample-clothes"
import { useUploads } from "./use-uploads"

const ALL = "All"
const t = strings.closet

/** Accepts photos dropped anywhere. True while files are held over the page. */
function usePageDrop(onDrop: (files: File[]) => void) {
  const [over, setOver] = useState(false)
  const drop = useEffectEvent(onDrop)
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files")
    const handleOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setOver(true)
    }
    const handleLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false)
    }
    const handleDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setOver(false)
      drop([...(e.dataTransfer?.files ?? [])])
    }
    window.addEventListener("dragover", handleOver)
    window.addEventListener("dragleave", handleLeave)
    window.addEventListener("drop", handleDrop)
    return () => {
      window.removeEventListener("dragover", handleOver)
      window.removeEventListener("dragleave", handleLeave)
      window.removeEventListener("drop", handleDrop)
    }
  }, [])
  return over
}

export function Closet({
  pieces,
  all,
  pins,
  onPin,
  buyingCount,
  savedCount,
  rejectedCount,
  formRef,
  isAdmin,
  canClean,
}: {
  pieces: Piece[]
  /** The pieces, or the samples while there are none. */
  all: AnyPiece[]
  pins: string[]
  onPin: (id: string) => void
  buyingCount: number
  savedCount: number
  rejectedCount: number
  /** Where to go after pinning a piece. */
  formRef: React.RefObject<HTMLTextAreaElement | null>
  isAdmin: boolean
  /** Whether photo clean-up is turned on in the settings. */
  canClean: boolean
}) {
  const [filter, setFilter] = useState<string>(ALL)
  const [openId, setOpenId] = useState<string>()
  const fileInput = useRef<HTMLInputElement>(null)
  const { upload, progress, problem } = useUploads()
  const dragging = usePageDrop(upload)

  const used = CATEGORIES.filter((c) => all.some((p) => p.category === c))
  // The chosen type disappears when its last piece does.
  const active = used.find((c) => c === filter) ?? ALL
  const shown = active === ALL ? all : all.filter((p) => p.category === active)

  const describing = pieces.some((p) => p.describeStatus === "pending")
  const cleaning = pieces.some((p) => p.cleanStatus === "pending")
  const undescribed = pieces.flatMap(({ describeStatus: s }) =>
    s === "pending" || s === "done" ? [] : [s]
  )
  const uncleaned = pieces.flatMap(({ cleanStatus: s }) =>
    s === "pending" || s === "idle" || !canClean ? [] : [s]
  )
  const idle = !describing && !cleaning && !progress
  const canRetry = idle && undescribed.length + uncleaned.length > 0
  const retry = async () => {
    if (undescribed.length) await describe()
    if (uncleaned.length) await cleanUp()
  }

  const message =
    (dragging && t.dropHere) ||
    progress ||
    problem ||
    (describing && t.describingAll) ||
    (cleaning && t.cleaningAll) ||
    (undescribed.length &&
      t.describeFailed(undescribed.length, strings.aiErrors[undescribed[0]])) ||
    (uncleaned.length &&
      t.cleanFailed(uncleaned.length, strings.aiErrors[uncleaned[0]])) ||
    (pieces.length ? t.count(pieces.length) : t.sample)

  const links = [
    ["/looks", strings.looks.link(savedCount)],
    ["/not-for-me", strings.looks.rejectedLink(rejectedCount)],
    ["/style", strings.style.title],
    ["/inspiration", strings.inspiration.title],
    ...(isAdmin ? [["/settings", strings.settings.title]] : []),
  ]

  return (
    <header className="overflow-hidden bg-wall pt-6">
      <SampleDefs />
      <div className="page-width">
        <div className="flex flex-wrap items-center justify-between gap-3.5">
          <h1 className="text-[clamp(32px,6vw,50px)]">{strings.appName}</h1>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="lg:hidden"
                  aria-label={strings.menu}
                />
              }
            >
              <MenuIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 lg:hidden">
              {links.map(([href, label]) => (
                <DropdownMenuItem
                  key={href}
                  className="min-h-11 px-3 text-base"
                  render={<Link href={href} />}
                >
                  {label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem
                className="min-h-11 px-3 text-base"
                onClick={() => startTransition(() => logout())}
              >
                {strings.signOut}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="flex w-full items-center gap-x-2.5">
            <div className="-ml-2 hidden flex-1 flex-wrap items-center gap-x-1 lg:flex">
              {links.map(([href, label]) => (
                <Link
                  key={href}
                  href={href}
                  className={cn(buttonVariants({ variant: "link" }), "px-2")}
                >
                  {label}
                </Link>
              ))}
              <form action={logout}>
                <Button type="submit" variant="link" className="px-2">
                  {strings.signOut}
                </Button>
              </form>
            </div>
            <Button
              className="flex-auto px-3 sm:px-4.5 lg:flex-none"
              disabled={!!progress}
              onClick={() => fileInput.current?.click()}
            >
              {t.add}
            </Button>
            <Link
              href="/buying"
              className={cn(
                buttonVariants({ variant: "outline" }),
                // Narrower on phones, so both fit on one line.
                "flex-auto px-3 sm:px-4.5 lg:flex-none"
              )}
            >
              {strings.buying.link(buyingCount)}
            </Link>
            <input
              ref={fileInput}
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              hidden
              aria-label={t.addLabel}
              onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                e.target.value = ""
                upload(files)
              }}
            />
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2">
          <p role="status" className="min-h-6 text-[15px]">
            {message}
          </p>
          {canRetry && (
            <form action={retry}>
              <Button type="submit" variant="link" className="px-0">
                {t.retry}
              </Button>
            </form>
          )}
          {canRetry && !undescribed.length && (
            <form action={skipCleanUps}>
              <Button type="submit" variant="link" className="px-0">
                {t.skipClean}
              </Button>
            </form>
          )}
        </div>
      </div>
      <Rail
        // A new filter starts again from the left end of the rail.
        key={active}
        pieces={shown}
        pins={pins}
        onOpen={setOpenId}
        filters={
          <ToggleGroup
            aria-label={t.filterLabel}
            value={[active]}
            onValueChange={([value]) => setFilter(value ?? ALL)}
            className="-ml-1.5 w-full [scrollbar-width:none] overflow-x-auto p-1.5 md:w-auto md:flex-wrap"
          >
            {[ALL, ...used].map((c) => (
              <ToggleGroupItem key={c} value={c} variant="outline">
                {c === ALL ? t.all : strings.categories[c as (typeof used)[0]]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        }
      />
      <PieceDialog
        piece={all.find((p) => p.id === openId)}
        canClean={canClean}
        pinned={!!openId && pins.includes(openId)}
        onPin={onPin}
        formRef={formRef}
        onClose={() => setOpenId(undefined)}
      />
    </header>
  )
}
