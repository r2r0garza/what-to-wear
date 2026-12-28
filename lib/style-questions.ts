import { z } from "zod"
import { strings } from "./strings.ts"

const COLDER_THAN = ["25", "22", "19", "16", "13", "10", "colder"] as const
const WARMER_THAN = ["22", "25", "28", "31"] as const

/** What the stylist asks everyone once, in order. The words are in strings. */
export const QUESTIONS = {
  // Decides which of the last questions are asked.
  clothes: { answers: ["womens", "mens", "both"] },
  sweater: { answers: [...COLDER_THAN, "never"] },
  jacket: { answers: [...COLDER_THAN, "never"] },
  layers: { answers: [...COLDER_THAN, "never"] },
  light: { answers: [...COLDER_THAN, "never"] },
  hot: { answers: [...WARMER_THAN, "never"] },
  taste: {
    answers: [
      "relaxed",
      "classic",
      "elegant",
      "sporty",
      "romantic",
      "edgy",
      "minimal",
      "colorful",
    ],
    most: 3,
  },
  heels: { answers: ["love", "low", "events", "never"], only: "womens" },
  dresses: { answers: ["any", "events", "hardly", "never"], only: "womens" },
  skirts: { answers: ["any", "events", "hardly", "never"], only: "womens" },
  legs: { answers: [...COLDER_THAN, "always", "never"], only: "womens" },
  shirts: { answers: ["in", "out", "depends", "never"], only: "mens" },
  blazer: { answers: ["any", "events", "must", "never"], only: "mens" },
  shorts: { answers: [...WARMER_THAN, "beach", "never"], only: "mens" },
} as const satisfies Record<
  string,
  { answers: readonly string[]; most?: number; only?: "womens" | "mens" }
>

export type QuestionId = keyof typeof QUESTIONS
/**
 * The answers given, where one in their own words starts with OTHER. Skipped
 * questions are left out.
 */
export type StyleAnswers = Partial<Record<QuestionId, string[]>>

export const OTHER = "other:"
export const MAX_OTHER = 200

const ids = Object.keys(QUESTIONS) as QuestionId[]

export const mostAnswers = (id: QuestionId) => {
  const question = QUESTIONS[id]
  return "most" in question ? question.most : 1
}

export const styleAnswers: z.ZodType<StyleAnswers> = z.strictObject(
  Object.fromEntries(
    ids.map((id) => [
      id,
      z
        .array(
          z.union([
            z.enum(QUESTIONS[id].answers),
            // One line, so it can't pass for another part of the request.
            z
              .string()
              .max(OTHER.length + MAX_OTHER)
              .regex(new RegExp(`^${OTHER}.*\\S.*$`)),
          ])
        )
        .min(1)
        .max(mostAnswers(id))
        .optional(),
    ])
  )
)

/** Someone's answer in words, or an empty text when they skipped it. */
export const answerText = (id: QuestionId, answers: StyleAnswers) => {
  const labels: Record<string, string> = strings.style.questions[id].answers
  return (answers[id] ?? [])
    .map((a) => (a.startsWith(OTHER) ? a.slice(OTHER.length) : labels[a]))
    .join(", ")
}

/** The questions that fit the clothes someone wears: all of them for "Other". */
export const questionsFor = ({ clothes }: StyleAnswers) =>
  ids.filter((id) => {
    const question = QUESTIONS[id]
    return (
      !("only" in question) ||
      clothes?.[0] === "both" ||
      clothes?.[0].startsWith(OTHER) ||
      clothes?.[0] === question.only
    )
  })
