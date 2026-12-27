// Loaded into the test server before the app: answers as OpenAI's sign-in and
// Codex services would, so the browser test needs no account.

const claims = { exp: Math.floor(Date.now() / 1000) + 3600 }
const token = `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`
let polls = 0

const json = (body, status = 200) => Response.json(body, { status })
const answers = {
  "https://auth.openai.com/api/accounts/deviceauth/usercode": () => {
    polls = 0
    return json({ user_code: "WEAR-12345", device_auth_id: "d", interval: "1" })
  },
  "https://auth.openai.com/api/accounts/deviceauth/token": () =>
    ++polls < 3
      ? json({}, 403)
      : json({ authorization_code: "a", code_verifier: "v" }),
  "https://auth.openai.com/oauth/token": () =>
    json({ access_token: token, refresh_token: "r" }),
  "https://releases.openai.com/codex/channels/latest": () =>
    json({ tag_name: "rust-v1.2.3" }),
  "http://slow.test/v1/models": () => json({ data: [{ id: "slow-1" }] }),
  "https://chatgpt.com/backend-api/codex/models": () =>
    json({ models: [{ slug: "gpt-9", visibility: "list", priority: 1 }] }),
  "https://chatgpt.com/backend-api/codex/responses": () => {
    const text = JSON.stringify({
      items: [
        {
          photo: 1,
          name: "Codex red shirt",
          category: "Tops",
          details: "from the simulated ChatGPT plan",
          formality: "casual",
        },
      ],
    })
    const events = [
      { type: "response.output_text.delta", delta: text },
      { type: "response.completed", response: { usage: {} } },
    ]
    return new Response(
      events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""),
      { headers: { "content-type": "text/event-stream" } }
    )
  },
}

// A server that never answers, for trying the Stop button.
const HANGS = "http://slow.test/v1/chat/completions"

const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.href === HANGS) {
    return new Promise((_, reject) =>
      init.signal.addEventListener("abort", () => reject(init.signal.reason))
    )
  }
  const answer = answers[url.origin + url.pathname]
  return answer ? answer() : realFetch(input, init)
}
