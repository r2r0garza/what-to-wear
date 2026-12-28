import OpenAI, { toFile } from "openai"
import { zodResponseFormat } from "openai/helpers/zod"
import { extractJson, schemaInWords } from "./json.ts"
import type { Provider } from "./types.ts"

const CHAT = /^(gpt-|chatgpt-|o\d)/
const NOT_CHAT =
  /image|audio|realtime|live|transcribe|translate|tts|search|instruct|^gpt-3/

/**
 * OpenAI itself, and servers that copy its chat API. Many of those ignore or
 * reject schemas, so they get the schema in words and we dig out the JSON.
 */
function openAiProvider(native: boolean): Provider {
  const client = (apiKey: string, baseURL: string) =>
    new OpenAI({
      // Local servers often need no key, but the SDK insists on one.
      apiKey: apiKey || "none",
      ...(!native && { baseURL }),
      timeout: 180_000,
      maxRetries: 1,
    })

  return {
    async ask(connection, { model, system, content, schema, signal }) {
      const completion = await client(
        connection.apiKey,
        connection.baseUrl
      ).chat.completions.create(
        {
          model,
          messages: [
            {
              role: "system",
              content: native ? system : system + schemaInWords(schema),
            },
            {
              role: "user",
              content: content.map((part) =>
                "text" in part
                  ? { type: "text", text: part.text }
                  : {
                      type: "image_url",
                      image_url: {
                        url: `data:image/jpeg;base64,${part.jpeg.toString("base64")}`,
                      },
                    }
              ),
            },
          ],
          ...(native && {
            store: false,
            response_format: zodResponseFormat(schema, "answer"),
          }),
        },
        { signal }
      )
      const choice = completion.choices?.[0]
      const text = choice?.message.content ?? ""
      return {
        json: choice?.finish_reason === "stop" ? extractJson(text) : null,
        refused:
          !!choice?.message.refusal ||
          choice?.finish_reason === "content_filter",
        tokens: {
          input: completion.usage?.prompt_tokens ?? 0,
          output: completion.usage?.completion_tokens ?? 0,
        },
      }
    },

    async models(connection) {
      const page = await client(
        connection.apiKey,
        connection.baseUrl
      ).models.list()
      if (!native) return { chat: page.data.map((m) => m.id).sort(), image: [] }
      // OpenAI lists everything it has, so this keeps what fits, newest first.
      const ids = page.data
        .sort((a, b) => b.created - a.created)
        .map((m) => m.id)
      return {
        chat: ids.filter((id) => CHAT.test(id) && !NOT_CHAT.test(id)),
        image: ids.filter((id) => /^(chatgpt|gpt)-image/.test(id)),
      }
    },
  }
}

export const openai: Provider = {
  ...openAiProvider(true),

  async clean({ apiKey }, { model, prompt, jpegs }) {
    // One try only: a second one after a slow answer could be paid for twice.
    const client = new OpenAI({ apiKey, timeout: 300_000, maxRetries: 0 })
    const { data, usage } = await client.images.edit({
      model,
      prompt,
      image: await Promise.all(
        jpegs.map((jpeg, i) =>
          toFile(jpeg, `photo-${i + 1}.jpg`, { type: "image/jpeg" })
        )
      ),
      background: "transparent",
      output_format: "png",
      quality: "medium",
      size: "auto",
    })
    return {
      image: Buffer.from(data?.[0]?.b64_json ?? "", "base64"),
      tokens: {
        input: usage?.input_tokens ?? 0,
        output: usage?.output_tokens ?? 0,
      },
    }
  },
}
export const compatible = openAiProvider(false)
