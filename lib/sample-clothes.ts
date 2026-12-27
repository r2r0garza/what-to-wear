import type { Category, Formality } from "./categories.ts"

// Drawn clothes, shown only while the closet has no photos in it.

export type SampleShape =
  "dress" | "blazer" | "top" | "skirt" | "pants" | "shoe" | "bag" | "scarf"

export type SamplePiece = {
  id: string
  name: string
  category: Category
  details: string
  formality: Formality
  available: true
  drawing: { shape: SampleShape; fill: string; pattern?: string }
}

const sample = (
  shape: SampleShape,
  fill: string,
  name: string,
  category: Category,
  details: string,
  formality: Formality,
  pattern?: "stripe" | "dots"
): SamplePiece => ({
  id: `sample-${name.toLowerCase().replaceAll(" ", "-")}`,
  name,
  category,
  details,
  formality,
  available: true,
  drawing: { shape, fill, pattern },
})

export const SAMPLE_CLOTHES = [
  sample(
    "dress",
    "#17614a",
    "Emerald satin slip dress",
    "Dresses",
    "satin, midi, thin straps",
    "dressy"
  ),
  sample(
    "dress",
    "#3a4fb0",
    "Blue polka dot dress",
    "Dresses",
    "cotton, white dots, knee length",
    "casual",
    "dots"
  ),
  sample(
    "top",
    "#fbf7ef",
    "Striped sailor tee",
    "Tops",
    "cotton, navy and white stripes",
    "casual",
    "stripe"
  ),
  sample(
    "top",
    "#e2502f",
    "Tomato red silk blouse",
    "Tops",
    "silk, loose sleeves",
    "dressy"
  ),
  sample(
    "skirt",
    "#d9a43b",
    "Mustard pleated skirt",
    "Bottoms",
    "midi, pleated, swishy",
    "smart"
  ),
  sample(
    "pants",
    "#35588c",
    "Straight blue jeans",
    "Bottoms",
    "mid blue denim, high waist",
    "casual"
  ),
  sample(
    "pants",
    "#7a2036",
    "Burgundy wide-leg trousers",
    "Bottoms",
    "crepe, flowing, high waist",
    "smart"
  ),
  sample(
    "blazer",
    "#26222b",
    "Black oversized blazer",
    "Jackets",
    "wool, long, single button",
    "smart"
  ),
  sample(
    "shoe",
    "#c79a3a",
    "Gold block heels",
    "Shoes",
    "metallic, mid heel",
    "dressy"
  ),
  sample(
    "shoe",
    "#2a2024",
    "Black pointed heels",
    "Shoes",
    "leather, slim heel",
    "dressy"
  ),
  sample(
    "bag",
    "#a5562b",
    "Tan leather bag",
    "Bags",
    "structured, top handle",
    "smart"
  ),
  sample(
    "scarf",
    "#6d9bd1",
    "Sky blue scarf",
    "Accessories",
    "light wool, long",
    "casual"
  ),
]
