"use client"

import { useActionState } from "react"
import { login } from "@/app/actions"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { strings } from "@/lib/strings"

export function LoginForm() {
  const [state, action, pending] = useActionState(login, null)
  const t = strings.login
  return (
    <form action={action}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">{t.name}</FieldLabel>
          <Input
            id="name"
            name="name"
            autoComplete="username"
            autoCapitalize="none"
            defaultValue={state?.name}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="password">{t.password}</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        {state && <FieldError>{t[state.error]}</FieldError>}
        <Button type="submit" disabled={pending}>
          {pending ? t.submitting : t.submit}
        </Button>
      </FieldGroup>
    </form>
  )
}
