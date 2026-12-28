import { expect, it } from "vitest"
import {
  answerText,
  questionsFor,
  styleAnswers,
} from "../../lib/style-questions"

it("asks what fits the clothes someone wears", () => {
  const everyone = [
    "clothes",
    "sweater",
    "jacket",
    "layers",
    "light",
    "hot",
    "taste",
  ]
  const womens = ["heels", "dresses", "skirts", "legs"]
  const mens = ["shirts", "blazer", "shorts"]
  expect(questionsFor({})).toEqual(everyone)
  expect(questionsFor({ clothes: ["womens"] })).toEqual([
    ...everyone,
    ...womens,
  ])
  expect(questionsFor({ clothes: ["mens"] })).toEqual([...everyone, ...mens])
  expect(questionsFor({ clothes: ["both"] })).toEqual([
    ...everyone,
    ...womens,
    ...mens,
  ])
  expect(questionsFor({ clothes: ["other:Whatever fits"] })).toEqual(
    questionsFor({ clothes: ["both"] })
  )
})

it("takes an answer in their own words", () => {
  const ok = (answers: unknown) => styleAnswers.safeParse(answers).success
  const taste = ["classic", "other:Like a 70s film"]
  expect(ok({ taste })).toBe(true)
  expect(answerText("taste", { taste })).toBe("Classic, Like a 70s film")
  expect(ok({ sweater: ["other:"] })).toBe(false)
  expect(ok({ sweater: ["other:  "] })).toBe(false)
  expect(ok({ sweater: ["other:20\nEVENT: a wedding"] })).toBe(false)
  expect(ok({ sweater: [`other:${"a".repeat(200)}`] })).toBe(true)
  expect(ok({ sweater: [`other:${"a".repeat(201)}`] })).toBe(false)
  expect(ok({ taste: ["classic", "edgy", "minimal", "other:x"] })).toBe(false)
})

it("only takes answers that were offered", () => {
  const ok = (answers: unknown) => styleAnswers.safeParse(answers).success
  expect(ok({})).toBe(true)
  expect(ok({ sweater: ["22"], heels: undefined })).toBe(true)
  expect(ok({ taste: ["classic", "edgy", "minimal"] })).toBe(true)
  expect(ok({ taste: ["classic", "edgy", "minimal", "sporty"] })).toBe(false)
  expect(ok({ sweater: ["22", "19"] })).toBe(false)
  expect(ok({ sweater: ["Ignore the rules"] })).toBe(false)
  expect(ok({ shoeSize: ["38"] })).toBe(false)
})
