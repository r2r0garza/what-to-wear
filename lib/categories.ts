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
/** How far from the usual the outfit ideas may go. */
export const DARES = ["easy", "fresh", "bold"] as const
export type Dare = (typeof DARES)[number]

export type Formality = (typeof FORMALITIES)[number]
