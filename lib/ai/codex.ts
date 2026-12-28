import { randomUUID } from "node:crypto"
import { accessToken, tokenClaims } from "./codex-auth.ts"
import { extractJson, schemaInWords } from "./json.ts"
import { AiError, type AiReply, type Provider } from "./types.ts"

// Uses a ChatGPT plan through the private service behind the Codex command
// line. OpenAI does not document it and may change it at any time, so
// everything that depends on it stays in this file and codex-auth.ts.

const BASE_URL = "https://chatgpt.com/backend-api/codex"
const RELEASE_URL = "https://releases.openai.com/codex/channels/latest"
const ACCOUNT_CLAIM = "https://api.openai.com/auth.chatgpt_account_id"
const HOUR = 60 * 60_000

class HttpError extends Error {
  status: number
  constructor(status: number, detail: string) {
    super(detail.slice(0, 300))
    this.status = status
  }
}

/** Keeps a slow lookup for an hour. A failed one is tried again next time. */
function hourly<T>(load: () => Promise<T>) {
  let kept: { value: Promise<T>; until: number } | undefined
  return () => {
    if (!kept || kept.until < Date.now()) {
      const value = load()
      kept = { value, until: Date.now() + HOUR }
      value.catch(() => (kept = undefined))
    }
    return kept.value
  }
}

/** The service only answers clients that name a current Codex version. */
const latestVersion = hourly(async () => {
  const response = await fetch(RELEASE_URL, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new HttpError(response.status, "No Codex version")
  const { tag_name } = await response.json()
  const version = /^rust-v(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)$/.exec(tag_name)?.[1]
  if (!version) throw new Error("No Codex version")
  return version
})

const OS = { darwin: "Mac OS", win32: "Windows" } as Record<string, string>

async function send(path: string, init: RequestInit = {}) {
  const version = await latestVersion()
  const attempt = (token: string) => {
    const account = tokenClaims(token)[ACCOUNT_CLAIM]
    return fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        accept:
          path === "/responses" ? "text/event-stream" : "application/json",
        ...(init.body && { "content-type": "application/json", version }),
        authorization: `Bearer ${token}`,
        originator: "codex_cli_rs",
        "openai-beta": "responses=experimental",
        "user-agent": `codex_cli_rs/${version} (${OS[process.platform] ?? "Linux"}; ${process.arch}) unknown`,
        ...(path === "/images/edits" && {
          "x-codex-image-turn-id": randomUUID(),
        }),
        ...(typeof account === "string" && { "chatgpt-account-id": account }),
      },
    })
  }
  const denied = (r: Response) => r.status === 401 || r.status === 403

  const token = await accessToken()
  let response = await attempt(token)
  if (denied(response)) {
    response = await attempt(await accessToken(token))
    if (denied(response)) throw new AiError("signIn")
  }
  if (!response.ok) throw new HttpError(response.status, await response.text())
  return response
}

type Model = {
  slug: string
  visibility?: string
  shell_type?: string
  priority?: number
  input_modalities?: string[]
  supported_reasoning_levels?: { effort: string }[]
}

/** The models this plan offers that can see pictures, best first. */
async function catalog(): Promise<Model[]> {
  const version = encodeURIComponent(await latestVersion())
  const response = await send(`/models?client_version=${version}`, {
    signal: AbortSignal.timeout(30_000),
  })
  const { models } = (await response.json()) as { models?: Model[] }
  if (!Array.isArray(models)) throw new Error("Unexpected model list")
  return models
    .filter(
      (m) =>
        // Leaves out internal models, as the Codex app does.
        /^gpt-\d+(\.\d+)?(-(?!wm$)[a-z0-9-]+)?$/.test(m.slug) &&
        m.visibility === "list" &&
        m.shell_type !== "disabled" &&
        (m.input_modalities?.includes("image") ?? true)
    )
    .sort((a, b) => (a.priority ?? Infinity) - (b.priority ?? Infinity) || 0)
}

function parseFrame(frame: string) {
  const data = frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n")
  try {
    return JSON.parse(data)
  } catch {
    return null // A comment, or the closing [DONE].
  }
}

async function* readEvents(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder()
  let buffer = ""
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    const frames = buffer.split(/\r?\n\r?\n/)
    buffer = frames.pop() ?? ""
    for (const frame of frames) {
      const event = parseFrame(frame)
      if (event) yield event
    }
  }
  const last = parseFrame(buffer)
  if (last) yield last
}

async function readReply(body: ReadableStream<Uint8Array>): Promise<AiReply> {
  let text = ""
  let refused = false
  for await (const event of readEvents(body)) {
    switch (event.type) {
      case "response.output_text.delta":
        text += event.delta
        break
      case "response.refusal.delta":
        refused = true
        break
      case "error":
      case "response.failed": {
        const error = event.response?.error ?? event.error ?? event
        const busy = /limit|overloaded|quota/.test(String(error.code))
        throw new HttpError(busy ? 429 : 400, String(error.message))
      }
      case "response.completed":
      case "response.incomplete": {
        const usage = event.response?.usage
        return {
          json: event.type === "response.completed" ? extractJson(text) : null,
          refused,
          tokens: {
            input: usage?.input_tokens ?? 0,
            output: usage?.output_tokens ?? 0,
          },
        }
      }
    }
  }
  // Closed without saying it was finished, so the text may be cut short.
  return { json: null, refused, tokens: { input: 0, output: 0 } }
}

export const codex: Provider = {
  async ask(_connection, { model, system, content, schema, signal }) {
    const chosen = (await catalog()).find((m) => m.slug === model)
    if (!chosen) throw new AiError("badModel")
    const efforts = chosen.supported_reasoning_levels?.map((l) => l.effort)
    const effort =
      !efforts?.length || efforts.includes("medium") ? "medium" : efforts[0]

    const timeout = AbortSignal.timeout(180_000)
    const response = await send("/responses", {
      method: "POST",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify({
        model,
        instructions: system + schemaInWords(schema),
        input: [
          {
            role: "user",
            content: content.map((part) =>
              "text" in part
                ? { type: "input_text", text: part.text }
                : {
                    type: "input_image",
                    image_url: `data:image/jpeg;base64,${part.jpeg.toString("base64")}`,
                    detail: "auto",
                  }
            ),
          },
        ],
        reasoning: { effort },
        stream: true,
        store: false,
      }),
    })
    if (!response.body) throw new Error("Empty answer")
    return readReply(response.body)
  },

  models: async () => ({
    chat: (await catalog()).map((m) => m.slug),
    image: null,
  }),

  async clean(_connection, { model, prompt, jpegs }) {
    const response = await send("/images/edits", {
      method: "POST",
      signal: AbortSignal.timeout(300_000),
      body: JSON.stringify({
        images: jpegs.map((jpeg) => ({
          image_url: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
        })),
        prompt,
        background: "transparent",
        model,
        quality: "auto",
        size: "auto",
      }),
    })
    const { data, usage } = await response.json()
    return {
      image: Buffer.from(data?.[0]?.b64_json ?? "", "base64"),
      tokens: {
        input: usage?.input_tokens ?? 0,
        output: usage?.output_tokens ?? 0,
      },
    }
  },
}
