import { redirect } from "next/navigation"
import { LoginForm } from "@/components/login-form"
import { currentUser } from "@/lib/session"
import { strings } from "@/lib/strings"

export default async function LoginPage() {
  if (await currentUser()) redirect("/")
  return (
    <main className="grid min-h-svh place-items-center bg-wall p-4">
      <div className="w-full max-w-sm rounded-2xl bg-card p-6">
        <h1 className="mb-6 text-4xl">{strings.appName}</h1>
        <LoginForm />
      </div>
    </main>
  )
}
