// Loaded into the test server before the app: answers as OpenAI's sign-in and
// Codex services and the weather service would, so the browser test needs no
// account and no internet.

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
  "https://geocoding-api.open-meteo.com/v1/search": () =>
    json({ results: [{ name: "Paris", latitude: 48.9, longitude: 2.4 }] }),
  "https://api.open-meteo.com/v1/forecast": () => {
    const all = (value) => Array(16).fill(value)
    return json({
      daily: {
        // From yesterday, whatever the time zone.
        time: all(0).map((_, i) =>
          new Date(Date.now() + (i - 1) * 86_400_000).toISOString().slice(0, 10)
        ),
        weather_code: all(61),
        temperature_2m_min: all(2),
        temperature_2m_max: all(8),
        precipitation_probability_max: all(60),
      },
      hourly: { apparent_temperature: Array(16 * 24).fill(5) },
    })
  },
  "https://archive-api.open-meteo.com/v1/archive": () => {
    const all = (value) => Array(14).fill(value)
    return json({
      daily: {
        time: all("a past day"),
        weather_code: all(3),
        temperature_2m_min: all(1),
        temperature_2m_max: all(7),
        precipitation_sum: all(0),
      },
      hourly: { apparent_temperature: Array(14 * 24).fill(4) },
    })
  },
  "https://chatgpt.com/backend-api/codex/responses": () => {
    const text = JSON.stringify({
      items: [
        {
          photo: 1,
          name: "Codex red shirt",
          category: "Tops",
          details: "from the simulated ChatGPT plan",
          formality: "casual",
          warmth: null,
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

// A server that never answers, for trying the Stop button. Except for one
// event, which gets an answer nobody can use.
const HANGS = "http://slow.test/v1/chat/completions"

const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.href === HANGS && String(init.body).includes("Nonsense party")) {
    return json({
      choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
    })
  }
  if (url.href === HANGS) {
    return new Promise((_, reject) =>
      init.signal.addEventListener("abort", () => reject(init.signal.reason))
    )
  }
  const answer = answers[url.origin + url.pathname]
  return answer ? answer() : realFetch(input, init)
}
