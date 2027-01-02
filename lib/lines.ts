/** The two ranges the site started with; seeds `product_lines`. */
import { PRODUCT_LINES } from "@/lib/catalog";

export const SEED_LINES = [
  {
    id: "mix",
    ...PRODUCT_LINES.mix,
    intro: "Honey with hand-picked nuts and dry fruits - from a 100g taster jar to the 1kg family jar.",
  },
  {
    id: "honey",
    ...PRODUCT_LINES.honey,
    intro: "Pure, natural Sidr (Beri) honey - rich, golden, and naturally sweet.",
  },
];
