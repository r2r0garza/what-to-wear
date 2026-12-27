import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import type { AiErrorCode, ModelList } from "@/lib/ai/types"
import { strings } from "@/lib/strings"

const t = strings.settings

export type Loaded = ModelList | { error: AiErrorCode }

/** A list of the provider's models, or a text field when it won't give one. */
export function ModelField({
  name,
  label,
  value,
  list,
  kind,
  needsKey,
}: {
  name: string
  label: string
  value: string
  /** Missing while it loads. */
  list: Loaded | undefined
  kind: keyof ModelList
  needsKey: boolean
}) {
  const models = list && "error" in list ? null : list?.[kind]
  const typed = !needsKey && list && !models?.length
  const hint = needsKey
    ? t.modelsNeedKey
    : !list
      ? t.modelsLoading
      : "error" in list
        ? t.modelsFailed(strings.aiErrors[list.error])
        : kind === "chat"
          ? t.modelHint
          : models
            ? ""
            : t.imageModelUnlisted
  return (
    <Field>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      {typed ? (
        <Input
          id={name}
          name={name}
          autoCapitalize="none"
          defaultValue={value}
        />
      ) : (
        <NativeSelect
          id={name}
          name={name}
          className="w-full"
          defaultValue={value}
        >
          {!value && (
            <NativeSelectOption value="">{t.chooseModel}</NativeSelectOption>
          )}
          {/* The saved one stays, even if the provider no longer lists it. */}
          {[...new Set([value, ...(models ?? [])])]
            .filter(Boolean)
            .map((id) => (
              <NativeSelectOption key={id} value={id}>
                {id}
              </NativeSelectOption>
            ))}
        </NativeSelect>
      )}
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}
