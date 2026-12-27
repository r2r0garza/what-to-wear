import { z } from "zod"

// For services without a schema setting: explain the schema, then find the JSON.

export const schemaInWords = (schema: z.ZodType) =>
  `\n\nReply with only JSON that follows this JSON Schema:\n${JSON.stringify(z.toJSONSchema(schema))}`

export const extractJson = (text: string) =>
  text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)
