"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { z } from "zod"
import { checkConnection, listModels } from "@/lib/ai"
import { checkSignIn, startSignIn } from "@/lib/ai/codex-auth"
import { saveSettings, settingsEdit, settingsView } from "@/lib/ai/settings"
import { PROVIDERS } from "@/lib/ai/types"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import {
  ideaInput,
  rejectIdea,
  requestIdeas,
  saveLook,
  saveStyleAnswers,
  saveStyleNotes,
  stopIdeas,
  unrejectIdea,
  unsaveLook,
  wearLook,
  wornDate,
  type IdeaRefusal,
} from "@/lib/ideas"
import {
  addArticle,
  approveTips,
  articleText,
  readAgain,
  removeInspiration,
  tipList,
  TooManyInspirationsError,
} from "@/lib/inspiration"
import { requestMannequin, sweepMannequins } from "@/lib/mannequin"
import { runPending } from "@/lib/pending"
import { styleAnswers } from "@/lib/style-questions"
import { hashPassword, verifyPassword } from "@/lib/password"
import {
  chooseClean,
  dismissCleanUps,
  pieceEdit,
  removePiece,
  requestCleanUp,
  requestDescription,
  updatePiece,
} from "@/lib/pieces"
import { rateLimiter } from "@/lib/rate-limit"
import { buy, correct, tryAgain } from "@/lib/tryouts"
import {
  endSession,
  requireAdmin,
  requireUser,
  startSession,
} from "@/lib/session"

const WINDOW = 15 * 60 * 1000
const triesByAddress = rateLimiter(10, WINDOW)
// Catches guessing from many addresses at once.
const triesByName = rateLimiter(30, WINDOW)

// Checked when the name is unknown, so both cases take equally long.
let decoy: Promise<string> | undefined

const credentials = z.object({
  name: z.string().trim().toLowerCase().min(1).max(100),
  password: z.string().min(1).max(1000),
})

export type LoginState = { error: "wrong" | "tooMany"; name: string } | null

export async function login(
  _previous: LoginState,
  form: FormData
): Promise<LoginState> {
  const parsed = credentials.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { error: "wrong", name: "" }
  const { name, password } = parsed.data

  // The last entry is the one our own reverse proxy added.
  const forwarded = (await headers()).get("x-forwarded-for")
  const address = forwarded?.split(",").at(-1)?.trim() ?? "direct"
  if (!triesByAddress.hit(address) || !triesByName.hit(name)) {
    return { error: "tooMany", name }
  }

  const user = db().select().from(users).where(eq(users.name, name)).get()
  const stored = user?.passwordHash ?? (await (decoy ??= hashPassword("-")))
  const matches = await verifyPassword(password, stored)
  if (!user || !matches) return { error: "wrong", name }

  triesByAddress.clear(address)
  triesByName.clear(name)
  await startSession(user.id)
  redirect("/")
}

export async function logout() {
  await endSession()
  redirect("/login")
}

/** True when saved. Arguments come from the browser, so both are checked. */
export async function savePiece(id: string, edit: unknown) {
  const user = await requireUser()
  const parsed = pieceEdit.safeParse(edit)
  if (!parsed.success || !updatePiece(user.id, String(id), parsed.data)) {
    return false
  }
  revalidatePath("/")
  return true
}

export async function deletePiece(id: string) {
  const user = await requireUser()
  await removePiece(user.id, String(id))
  await sweepMannequins(user.id)
  revalidatePath("/")
}

/** Asks the AI about one piece, or about all it could not describe before. */
export async function describe(id?: string) {
  const user = await requireUser()
  requestDescription(user.id, id === undefined ? undefined : String(id))
  after(() => runPending(user.id))
  revalidatePath("/")
}

/** Cleans up one photo, or tries again all that failed. */
export async function cleanUp(id?: string) {
  const user = await requireUser()
  requestCleanUp(user.id, id === undefined ? undefined : String(id))
  after(() => runPending(user.id))
  revalidatePath("/")
}

export async function skipCleanUps() {
  const user = await requireUser()
  dismissCleanUps(user.id)
  revalidatePath("/")
}

export async function showClean(id: string, clean: boolean) {
  const user = await requireUser()
  chooseClean(user.id, String(id), clean === true)
  revalidatePath("/")
}

/** Looks again for outfits with something they may buy. */
export async function tryOn(id: string, event: string) {
  const user = await requireUser()
  tryAgain(
    user.id,
    z.string().parse(id),
    z.string().trim().max(300).parse(event)
  )
  after(() => runPending(user.id))
  revalidatePath("/buying")
}

/** Takes their word for what something they may buy is, and starts over. */
export async function correctTryout(id: string, correction: string) {
  const user = await requireUser()
  correct(
    user.id,
    z.string().parse(id),
    z.string().trim().min(1).max(300).parse(correction)
  )
  after(() => runPending(user.id))
  revalidatePath("/buying")
}

export async function bought(id: string, keepLooks: boolean) {
  const user = await requireUser()
  buy(user.id, z.string().parse(id), keepLooks === true)
  after(() => runPending(user.id))
  revalidatePath("/", "layout")
}

export async function notBuying(id: string) {
  const user = await requireUser()
  await removePiece(user.id, z.string().parse(id))
  revalidatePath("/", "layout")
}

/** Asks the stylist. Null when it has started, or the reason it can't. */
export async function askForIdeas(
  input: unknown
): Promise<IdeaRefusal | "invalid" | null> {
  const user = await requireUser()
  const parsed = ideaInput.safeParse(input)
  if (!parsed.success) return "invalid"
  const refusal = requestIdeas(user.id, parsed.data)
  if (!refusal) after(() => runPending(user.id))
  revalidatePath("/")
  return refusal
}

export async function stopAsking() {
  const user = await requireUser()
  stopIdeas(user.id)
  revalidatePath("/")
}

/** Has a picture made of a look on a mannequin. */
export async function dress(id: string) {
  const user = await requireUser()
  requestMannequin(user.id, z.string().parse(id))
  after(() => runPending(user.id))
  revalidatePath("/", "layout")
}

export async function keepLook(id: string) {
  const user = await requireUser()
  saveLook(user.id, z.string().parse(id))
  revalidatePath("/", "layout")
}

export async function dropLook(id: string) {
  const user = await requireUser()
  unsaveLook(user.id, z.string().parse(id))
  revalidatePath("/", "layout")
}

export async function passOnIdea(id: string) {
  const user = await requireUser()
  rejectIdea(user.id, z.string().parse(id))
  revalidatePath("/", "layout")
}

export async function undoPass(id: string) {
  const user = await requireUser()
  unrejectIdea(user.id, z.string().parse(id))
  revalidatePath("/", "layout")
}

/** Notes the day a look was worn, or null for not worn. */
export async function markWorn(id: string, day: string | null) {
  const user = await requireUser()
  wearLook(user.id, z.string().parse(id), wornDate.parse(day))
  revalidatePath("/", "layout")
}

export async function rememberStyle(notes: string) {
  const user = await requireUser()
  saveStyleNotes(user.id, z.string().trim().max(1500).parse(notes))
}

export async function answerStyle(answers: unknown) {
  const user = await requireUser()
  saveStyleAnswers(user.id, styleAnswers.parse(answers))
  revalidatePath("/")
}

/** Has the AI read an article. False when there is no room for more. */
export async function addInspiration(text: string) {
  const user = await requireUser()
  try {
    addArticle(user.id, articleText.parse(text))
  } catch (error) {
    if (error instanceof TooManyInspirationsError) return false
    throw error
  }
  after(() => runPending(user.id))
  revalidatePath("/inspiration")
  return true
}

export async function retryInspiration(id: string) {
  const user = await requireUser()
  readAgain(user.id, z.string().parse(id))
  after(() => runPending(user.id))
  revalidatePath("/inspiration")
}

/** The stylist goes by these tips from now on. */
export async function approveInspiration(id: string, tips: string[]) {
  const user = await requireUser()
  approveTips(user.id, z.string().parse(id), tipList.parse(tips))
  revalidatePath("/inspiration")
}

export async function dropInspiration(id: string) {
  const user = await requireUser()
  await removeInspiration(user.id, z.string().parse(id))
  revalidatePath("/inspiration")
}

/** Saves the AI settings, then tries them. Null when they are not valid. */
export async function saveAiSettings(edit: unknown) {
  await requireAdmin()
  const parsed = settingsEdit.safeParse(edit)
  if (!parsed.success) return null
  saveSettings(parsed.data)
  revalidatePath("/settings")
  return checkConnection()
}

/** What the settings page offers to choose from. */
export async function loadModels(provider: unknown) {
  await requireAdmin()
  return listModels(z.enum(PROVIDERS).parse(provider))
}

/** Begins a ChatGPT sign-in. Null when OpenAI could not be reached. */
export async function startCodexSignIn() {
  await requireAdmin()
  try {
    return await startSignIn()
  } catch (error) {
    console.error("ChatGPT sign-in:", error instanceof Error && error.message)
    return null
  }
}

/** Once approved, starts using the plan, with its best model unless chosen. */
export async function checkCodexSignIn() {
  await requireAdmin()
  try {
    const status = await checkSignIn()
    if (status !== "done") return status
  } catch (error) {
    console.error("ChatGPT sign-in:", error instanceof Error && error.message)
    return "failed"
  }
  const { dailyLimit, cleanUp, providers } = settingsView()
  const { describeModel, outfitModel } = providers.find(
    (p) => p.id === "codex"
  )!
  const save = (first: string) =>
    saveSettings({
      provider: "codex",
      dailyLimit,
      apiKey: "",
      forgetKey: false,
      baseUrl: "",
      describeModel: describeModel || first,
      outfitModel: outfitModel || first,
      cleanUp,
      imageModel: providers.find((p) => p.id === cleanUp)?.imageModel ?? "",
      cleanUpKey: "",
    })
  save("")
  const result = await checkConnection()
  if ("models" in result) save(result.models.chat[0] ?? "")
  revalidatePath("/settings")
  return result
}
