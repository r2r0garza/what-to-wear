"use client"

import { useEffect, useState, useTransition } from "react"
import { loadModels, saveAiSettings } from "@/app/actions"
import { CodexSignIn } from "@/components/codex-sign-in"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import type { SettingsView } from "@/lib/ai/settings"
import { ModelField, type Loaded } from "@/components/model-field"
import { CLEANERS, type CleanerId, type ProviderId } from "@/lib/ai/types"
import { strings } from "@/lib/strings"

const t = strings.settings

const isReady = (p: SettingsView["providers"][number]) =>
  p.id === "compatible" ? !!p.baseUrl : p.hasKey

export function SettingsForm({ settings }: { settings: SettingsView }) {
  const [providerId, setProviderId] = useState(settings.provider)
  const [cleanUp, setCleanUp] = useState(settings.cleanUp)
  const [message, setMessage] = useState("")
  const [lists, setLists] = useState<Partial<Record<ProviderId, Loaded>>>({})
  const [saves, setSaves] = useState(0)
  const [pending, startTransition] = useTransition()
  const provider = settings.providers.find((p) => p.id === providerId)!
  const cleaner = settings.providers.find((p) => p.id === cleanUp)
  const loaded = (id: ProviderId, list: Loaded) =>
    setLists((all) => ({ ...all, [id]: list }))

  // Asks for the models of whichever providers are on screen.
  const missing = [provider, cleaner].find(
    (p) => p && p.id !== "fake" && isReady(p) && !lists[p.id]
  )?.id
  useEffect(() => {
    if (!missing) return
    loadModels(missing)
      .catch(() => ({ error: "failed" as const }))
      .then((list) => setLists((all) => ({ ...all, [missing]: list })))
  }, [missing])

  const { calls, inputTokens, outputTokens } = settings.today

  const save = (form: FormData) =>
    startTransition(async () => {
      try {
        const result = await saveAiSettings({
          provider: providerId,
          dailyLimit: form.get("dailyLimit"),
          apiKey: form.get("apiKey") ?? "",
          forgetKey: form.get("forgetKey") === "on",
          baseUrl: form.get("baseUrl") ?? "",
          describeModel: form.get("describeModel") ?? "",
          outfitModel: form.get("outfitModel") ?? "",
          cleanUp,
          imageModel: form.get("imageModel") ?? "",
          cleanUpKey: form.get("cleanUpKey") ?? "",
        })
        if (!result) return setMessage(t.invalid)
        // Clears the typed key from the page.
        setSaves((n) => n + 1)
        // The key may have changed, so ask again what it can use.
        setLists({})
        if ("error" in result) {
          const reason = strings.aiErrors[result.error]
          setMessage(
            result.cleanUp
              ? t.cleanUpNotConnected(reason)
              : t.notConnected(reason)
          )
        } else {
          loaded(providerId, result.models)
          setMessage(t.connected(result.models.chat.length))
        }
      } catch {
        setMessage(t.notSaved)
      }
    })

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(new FormData(e.currentTarget))
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="provider">{t.provider}</FieldLabel>
          <NativeSelect
            id="provider"
            className="w-full"
            value={providerId}
            onChange={(e) => {
              setProviderId(e.target.value as ProviderId)
              setMessage("")
            }}
          >
            {settings.providers.map(({ id }) => (
              <NativeSelectOption key={id} value={id}>
                {t.providers[id]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {providerId === "fake" && (
            <FieldDescription>{t.fakeHint}</FieldDescription>
          )}
        </Field>

        {providerId !== "fake" && (
          <FieldGroup key={`${providerId} ${saves}`}>
            {providerId === "compatible" && (
              <Field>
                <FieldLabel htmlFor="baseUrl">{t.baseUrl}</FieldLabel>
                <Input
                  id="baseUrl"
                  name="baseUrl"
                  type="url"
                  defaultValue={provider.baseUrl}
                  placeholder="http://localhost:11434/v1"
                  required
                />
                <FieldDescription>{t.baseUrlHint}</FieldDescription>
              </Field>
            )}
            {providerId === "codex" ? (
              <CodexSignIn
                signedIn={provider.hasKey}
                onDone={(found) => {
                  loaded("codex", found)
                  setMessage(t.codex.done)
                  // Shows the models that were just chosen.
                  setSaves((n) => n + 1)
                }}
              />
            ) : (
              <Field>
                <FieldLabel htmlFor="apiKey">{t.apiKey}</FieldLabel>
                <Input
                  id="apiKey"
                  name="apiKey"
                  type="password"
                  autoComplete="new-password"
                  placeholder={provider.hasKey ? t.keySaved : t.keyMissing}
                />
              </Field>
            )}
            {provider.hasKey && (
              <Field orientation="horizontal">
                <FieldLabel htmlFor="forgetKey">
                  {providerId === "codex" ? t.codex.signOut : t.forgetKey}
                </FieldLabel>
                <Switch id="forgetKey" name="forgetKey" />
              </Field>
            )}
            <ModelField
              name="describeModel"
              label={t.describeModel}
              value={provider.describeModel}
              list={lists[provider.id]}
              kind="chat"
              needsKey={!isReady(provider)}
            />
            <ModelField
              name="outfitModel"
              label={t.outfitModel}
              value={provider.outfitModel}
              list={lists[provider.id]}
              kind="chat"
              needsKey={!isReady(provider)}
            />
          </FieldGroup>
        )}

        <Field>
          <FieldLabel htmlFor="cleanUp">{t.cleanUp}</FieldLabel>
          <NativeSelect
            id="cleanUp"
            className="w-full"
            value={cleanUp}
            onChange={(e) => setCleanUp(e.target.value as CleanerId)}
          >
            {CLEANERS.map((id) => (
              <NativeSelectOption key={id} value={id}>
                {t.cleaners[id]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>{t.cleanUpHints[cleanUp]}</FieldDescription>
          {cleanUp === "codex" &&
            !cleaner?.hasKey &&
            providerId !== "codex" && (
              <FieldDescription className="font-semibold">
                {t.cleanUpSignIn}
              </FieldDescription>
            )}
        </Field>
        {cleaner && cleanUp !== "fake" && (
          <FieldGroup key={`${cleanUp} ${saves}`}>
            {cleanUp === "openai" && providerId !== "openai" && (
              <Field>
                <FieldLabel htmlFor="cleanUpKey">{t.cleanUpKey}</FieldLabel>
                <Input
                  id="cleanUpKey"
                  name="cleanUpKey"
                  type="password"
                  autoComplete="new-password"
                  placeholder={cleaner.hasKey ? t.keySaved : t.keyMissing}
                />
              </Field>
            )}
            <ModelField
              name="imageModel"
              label={t.imageModel}
              value={cleaner.imageModel}
              list={lists[cleaner.id]}
              kind="image"
              needsKey={!isReady(cleaner)}
            />
          </FieldGroup>
        )}

        <Field>
          <FieldLabel htmlFor="dailyLimit">{t.dailyLimit}</FieldLabel>
          <Input
            id="dailyLimit"
            name="dailyLimit"
            type="number"
            min={1}
            max={10000}
            required
            defaultValue={settings.dailyLimit}
          />
          <FieldDescription>
            {t.today(calls, (inputTokens + outputTokens).toLocaleString("en"))}
          </FieldDescription>
        </Field>

        <Button type="submit" disabled={pending}>
          {pending ? t.saving : t.save}
        </Button>
        <p role="status" className="min-h-6 text-[15px]">
          {message}
        </p>
      </FieldGroup>
    </form>
  )
}
