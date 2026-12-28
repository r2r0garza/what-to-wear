"use client"

import { dropLook, markWorn } from "@/app/actions"
import type { AnyPiece } from "@/components/closet/piece-art"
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
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { Idea } from "@/lib/ideas"
import { today } from "@/lib/dates"
import { strings } from "@/lib/strings"
import { useRefreshWhile } from "../use-refresh-while"
import { LookCard, useCardAction } from "./look-card"

const t = strings.looks

function SavedLook({
  look,
  all,
  canDress,
}: {
  look: Idea
  all: AnyPiece[]
  canDress: boolean
}) {
  const { pending, problem, run } = useCardAction()
  const dateId = `worn-${look.id}`
  return (
    <LookCard
      look={look}
      all={all}
      heading="h2"
      showEvent
      canDress={canDress}
      photosClassName="bg-background"
    >
      <div className="flex flex-wrap items-center gap-2">
        {look.wornOn ? (
          <>
            <Label htmlFor={dateId}>{t.wornOn}</Label>
            <Input
              id={dateId}
              type="date"
              className="w-auto"
              min="2000-01-01"
              defaultValue={look.wornOn}
              onChange={(e) => {
                // Half-typed dates are empty or have a year like 0002.
                const { value, validity } = e.target
                if (value && validity.valid) run(() => markWorn(look.id, value))
              }}
            />
            <Button
              variant="link"
              disabled={pending}
              onClick={() => run(() => markWorn(look.id, null))}
            >
              {t.notWorn}
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => run(() => markWorn(look.id, today()))}
          >
            {t.wear}
          </Button>
        )}
        <AlertDialog>
          <AlertDialogTrigger
            render={<Button variant="link" disabled={pending} />}
          >
            {t.remove}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t.confirmTitle}</AlertDialogTitle>
              <AlertDialogDescription>{t.confirmText}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t.keep}</AlertDialogCancel>
              <AlertDialogAction
                disabled={pending}
                onClick={() => run(() => dropLook(look.id))}
              >
                {t.confirm}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <p role="status" className="text-[15px] empty:-mt-3">
        {problem}
      </p>
    </LookCard>
  )
}

export function SavedLooks({
  looks,
  all,
  canDress,
}: {
  looks: Idea[]
  all: AnyPiece[]
  canDress: boolean
}) {
  useRefreshWhile(looks.some((look) => look.mannequinStatus === "pending"))
  return looks.length ? (
    looks.map((look) => (
      <SavedLook key={look.id} look={look} all={all} canDress={canDress} />
    ))
  ) : (
    <p>{t.empty}</p>
  )
}
