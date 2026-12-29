export const CATEGORIES = [
  "Dresses",
  "Tops",
  "Knitwear",
  "Bottoms",
  "Jackets",
  "Shoes",
  "Bags",
  "Accessories",
  "Other",
] as const

export const FORMALITIES = ["casual", "smart", "dressy"] as const

export type Category = (typeof CATEGORIES)[number]

/** How warm a jacket or a knit is. Other pieces have none. */
export const WARMTHS = ["light", "medium", "warm"] as const
export type Warmth = (typeof WARMTHS)[number]
export const hasWarmth = (category: Category) =>
  category === "Knitwear" || category === "Jackets"
/** How far from the usual the outfit ideas may go. */
export const DARES = ["easy", "fresh", "bold"] as const
export type Dare = (typeof DARES)[number]

/** Why none of the AI's outfits could be used, when it is plain to tell. */
export const OUTFIT_PROBLEMS = ["clash", "noTop", "noShoes", "noPin"] as const
export type OutfitProblem = (typeof OUTFIT_PROBLEMS)[number]

/** The short answer about something they may buy. */
export const RATINGS = ["worth", "similar", "consider"] as const
export type Rating = (typeof RATINGS)[number]

export type Formality = (typeof FORMALITIES)[number]
