"use client"

import { useRef, useState, useTransition } from "react"
import {
  cleanUp,
  deletePiece,
  describe,
  savePiece,
  showClean,
} from "@/app/actions"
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  CATEGORIES,
  FORMALITIES,
  hasWarmth,
  WARMTHS,
  type Category,
} from "@/lib/categories"
import type { Piece } from "@/lib/pieces"
import { strings } from "@/lib/strings"
import { cn } from "@/lib/utils"
import { PieceArt, pieceName, type AnyPiece } from "./piece-art"

const t = strings.piece

export function PieceDialog({
  piece,
  canClean,
  pinned,
  onPin,
  formRef,
  onClose,
}: {
  piece: AnyPiece | undefined
  canClean: boolean
  pinned: boolean
  onPin: (id: string) => void
  formRef: React.RefObject<HTMLTextAreaElement | null>
  onClose: () => void
}) {
  const goToForm = useRef(false)
  return (
    <Dialog open={!!piece} onOpenChange={(open) => !open && onClose()}>
      {piece && (
        <DialogContent
          showCloseButton={false}
          // After pinning, on to describing the event.
          finalFocus={() => (goToForm.current ? formRef.current : true)}
          className="max-h-[88dvh] gap-4 overflow-y-auto text-base"
        >
          <DialogTitle className="text-2xl">{pieceName(piece)}</DialogTitle>
          <PieceArt
            piece={piece}
            size="display"
            className={cn(
              "h-60 w-full object-contain shadow-none",
              // White clothes would vanish on the white dialog.
              "cleanId" in piece &&
                piece.showClean &&
                piece.cleanId &&
                "rounded-lg bg-wall p-3 drop-shadow-none"
            )}
          />
          {(piece.available || pinned) && (
            <Button
              onClick={() => {
                goToForm.current = !pinned
                onPin(piece.id)
                onClose()
              }}
            >
              {pinned ? t.unpin : t.pin}
            </Button>
          )}
          {"drawing" in piece ? (
            <DialogDescription className="text-base">
              {piece.details}. {strings.formalities[piece.formality]}.
            </DialogDescription>
          ) : (
            <>
              <PhotoChoice piece={piece} canClean={canClean} />
              <PieceForm
                // Starts over with the AI's words once they arrive.
                key={`${piece.id} ${piece.describeStatus}`}
                piece={piece}
                onDone={onClose}
              />
            </>
          )}
          <DialogClose render={<Button variant="outline" />}>
            {t.close}
          </DialogClose>
        </DialogContent>
      )}
    </Dialog>
  )
}

/** Switches between the real photo and the cleaned-up one, or asks for one. */
function PhotoChoice({ piece, canClean }: { piece: Piece; canClean: boolean }) {
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const cleaning = piece.cleanStatus === "pending"
  if (!piece.cleanId && !canClean) return null

  const run = (action: () => Promise<void>) =>
    startTransition(async () => {
      setError("")
      await action().catch(() => setError(t.photoNotChanged))
    })

  const failed =
    canClean && piece.cleanStatus !== "idle" && piece.cleanStatus !== "pending"
      ? strings.aiErrors[piece.cleanStatus]
      : ""

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {piece.cleanId && (
        <ToggleGroup
          aria-label={t.photoShown}
          disabled={pending}
          value={[piece.showClean ? "clean" : "real"]}
          onValueChange={([value]) =>
            value && run(() => showClean(piece.id, value === "clean"))
          }
        >
          <ToggleGroupItem value="clean" variant="outline">
            {t.cleanPhoto}
          </ToggleGroupItem>
          <ToggleGroupItem value="real" variant="outline">
            {t.realPhoto}
          </ToggleGroupItem>
        </ToggleGroup>
      )}
      {canClean && (
        <Button
          type="button"
          variant="link"
          disabled={pending || cleaning}
          onClick={() => run(() => cleanUp(piece.id))}
        >
          {cleaning ? t.cleaningUp : piece.cleanId ? t.cleanUpAgain : t.cleanUp}
        </Button>
      )}
      {(error || failed) && <FieldError>{error || failed}</FieldError>}
    </div>
  )
}

function PieceForm({ piece, onDone }: { piece: Piece; onDone: () => void }) {
  const [error, setError] = useState("")
  const [category, setCategory] = useState(piece.category)
  const describing = piece.describeStatus === "pending"
  const [pending, startTransition] = useTransition()

  const save = (form: FormData) =>
    startTransition(async () => {
      const saved = await savePiece(piece.id, {
        name: form.get("name"),
        category: form.get("category"),
        details: form.get("details"),
        formality: form.get("formality") || null,
        warmth: form.get("warmth") || null,
        available: form.get("available") === "on",
      }).catch(() => false)
      if (saved) onDone()
      else setError(t.notSaved)
    })

  const askAi = () =>
    startTransition(async () => {
      try {
        await describe(piece.id)
        onDone()
      } catch {
        setError(strings.aiErrors.failed)
      }
    })

  const remove = () =>
    startTransition(async () => {
      try {
        await deletePiece(piece.id)
        onDone()
      } catch {
        setError(t.notRemoved)
      }
    })

  return (
    // onSubmit, not action: React empties the fields after an action, which
    // would lose what was typed when saving fails.
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(new FormData(e.currentTarget))
      }}
    >
      {/* Locked while the AI looks, so neither overwrites the other. */}
      <FieldSet disabled={describing}>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="piece-name">{t.name}</FieldLabel>
            <Input
              id="piece-name"
              name="name"
              maxLength={80}
              defaultValue={piece.name}
              placeholder={strings.closet.unnamed}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="piece-category">{t.category}</FieldLabel>
              <NativeSelect
                id="piece-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="w-full"
              >
                {CATEGORIES.map((c) => (
                  <NativeSelectOption key={c} value={c}>
                    {strings.categories[c]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="piece-formality">{t.formality}</FieldLabel>
              <NativeSelect
                id="piece-formality"
                name="formality"
                defaultValue={piece.formality ?? ""}
                className="w-full"
              >
                <NativeSelectOption value="">{t.unset}</NativeSelectOption>
                {FORMALITIES.map((f) => (
                  <NativeSelectOption key={f} value={f}>
                    {strings.formalities[f]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            {hasWarmth(category) && (
              <Field>
                <FieldLabel htmlFor="piece-warmth">{t.warmth}</FieldLabel>
                <NativeSelect
                  id="piece-warmth"
                  name="warmth"
                  defaultValue={piece.warmth ?? ""}
                  className="w-full"
                >
                  <NativeSelectOption value="">{t.unset}</NativeSelectOption>
                  {WARMTHS.map((w) => (
                    <NativeSelectOption key={w} value={w}>
                      {strings.warmths[w]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </div>
          <Field>
            <FieldLabel htmlFor="piece-details">{t.details}</FieldLabel>
            <Textarea
              id="piece-details"
              name="details"
              rows={3}
              maxLength={300}
              defaultValue={piece.details}
              placeholder={t.detailsHint}
            />
          </Field>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="piece-available">{t.available}</FieldLabel>
              <FieldDescription>{t.availableHint}</FieldDescription>
            </FieldContent>
            <Switch
              id="piece-available"
              name="available"
              defaultChecked={piece.available}
            />
          </Field>
          {error && <FieldError>{error}</FieldError>}
          <Button type="submit" variant="outline" disabled={pending}>
            {describing ? t.describing : pending ? t.saving : t.save}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={askAi}
          >
            {t.describe}
          </Button>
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
                <AlertDialogAction disabled={pending} onClick={remove}>
                  {t.confirm}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </FieldGroup>
      </FieldSet>
    </form>
  )
}
