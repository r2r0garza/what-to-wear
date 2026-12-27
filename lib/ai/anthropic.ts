import Anthropic from "@anthropic-ai/sdk"
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod"
import type { Connection, Provider } from "./types.ts"

const client = ({ apiKey }: Connection) =>
  new Anthropic({ apiKey, authToken: null, timeout: 180_000, maxRetries: 1 })

export const anthropic: Provider = {
  async ask(connection, { model, system, content, schema, signal }) {
    const message = await client(connection).messages.create(
      {
        model,
        // Thinking counts toward this too, so it is far above the answer's size.
        max_tokens: 16_000,
        system,
        messages: [
          {
            role: "user",
            content: content.map((part) =>
              "text" in part
                ? { type: "text", text: part.text }
                : {
                    type: "image",
                    source: {
                      type: "base64",
                      media_type: "image/jpeg",
                      data: part.jpeg.toString("base64"),
                    },
                  }
            ),
          },
        ],
        output_config: { format: zodOutputFormat(schema) },
      },
      { signal }
    )
    const text = message.content.findLast((block) => block.type === "text")
    const { usage } = message
    return {
      json: message.stop_reason === "end_turn" ? (text?.text ?? null) : null,
      refused: message.stop_reason === "refusal",
      tokens: {
        input:
          usage.input_tokens +
          (usage.cache_creation_input_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0),
        output: usage.output_tokens,
      },
    }
  },

  async models(connection) {
    const page = await client(connection).models.list({ limit: 100 })
    return { chat: page.data.map((m) => m.id), image: [] }
  },
}
