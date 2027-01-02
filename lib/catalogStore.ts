/**
 * HAFIZ NUTS - the catalog the site actually sells (server only).
 *
 * Reads products from the database so prices and stock can change without a
 * code edit. With no database configured (a developer's machine, or while
 * building) it uses `lib/catalog.ts`, the data the database is seeded from.
 */
import { cache } from "react";

import {
  BUNDLES,
  PRODUCTS,
  type Bundle,
  type Product,
  type ProductLine,
} from "@/lib/catalog";
import { dbConfigured, rows } from "@/lib/db";
import { SEED_LINES } from "@/lib/lines";
import { resolvePublicImage } from "@/lib/resolveImage";

/** A product range: its name titles the product pages. */
export type Line = { id: string; name: string; intro: string; anchor: string };

export type Catalog = {
  products: readonly Product[];
  bundles: readonly Bundle[];
  lines: readonly Line[];
};

/** What the cart needs to know about any sellable item. */
export type CartCatalogEntry = {
  id: string;
  name: string;
  size: string;
  pricePkr: number;
  image: string;
  inStock: boolean;
};

export type ProductRow = {
  id: string;
  kind: "jar" | "bundle";
  line: ProductLine | null;
  name: string;
  slug: string;
  size: string;
  price: number;
  description: string;
  image: string | null;
  image_candidates: string;
  stock: number | null;
  in_stock: number;
  featured: number;
  active: number;
  sort: number;
  unit_id: string | null;
  unit_count: number | null;
};

/** A photo uploaded in the admin replaces the ones shipped with the site. */
function candidates(row: ProductRow): string[] {
  return row.image ? [row.image] : row.image_candidates.split(",").filter(Boolean);
}

function imageFor(row: ProductRow): string {
  return row.image || resolvePublicImage(candidates(row)) || "/logo.png";
}

function fromRows(all: ProductRow[], lines: readonly Line[]): Catalog {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const byId = new Map(all.map((row) => [row.id, row]));
  const active = all.filter((row) => row.active);

  const products = active
    .filter((row) => row.kind === "jar" && row.line)
    .map((row): Product => ({
      id: row.id,
      line: row.line as ProductLine,
      lineName: lineById.get(row.line as string)?.name ?? row.name,
      lineAnchor: lineById.get(row.line as string)?.anchor ?? "",
      name: row.name,
      slug: row.slug,
      size: row.size,
      pricePkr: row.price,
      image: imageFor(row),
      imageCandidates: candidates(row),
      description: row.description,
      inStock: Boolean(row.in_stock) && (row.stock === null || row.stock > 0),
      featured: Boolean(row.featured),
    }));

  const bundles = active
    .filter((row) => row.kind === "bundle")
    .map((row): Bundle => {
      const unit = row.unit_id ? byId.get(row.unit_id) : undefined;
      const count = row.unit_count ?? 1;
      const enough =
        !unit || unit.stock === null || unit.stock >= count;

      return {
        id: row.id,
        title: row.name,
        slug: row.slug,
        unitCount: count,
        unitSize: unit?.size ?? "",
        pack: row.description,
        pricePkr: row.price,
        /* The real price of the same jars bought one at a time. */
        compareAtPricePkr: unit ? unit.price * count : row.price,
        image: imageFor(row),
        imageCandidates: candidates(row),
        inStock: Boolean(row.in_stock) && enough,
      };
    });

  return { products, bundles, lines };
}

/** The catalog as written in `lib/catalog.ts`, with true savings applied. */
function fallback(): Catalog {
  return {
    lines: SEED_LINES,
    products: PRODUCTS.map((product) => {
      const line = SEED_LINES.find((entry) => entry.id === product.line)!;
      return { ...product, lineName: line.name, lineAnchor: line.anchor };
    }),
    bundles: BUNDLES.map((bundle) => {
      const unit = PRODUCTS.find(
        (product) => product.line === "mix" && product.size === bundle.unitSize,
      );
      return unit
        ? { ...bundle, compareAtPricePkr: unit.pricePkr * bundle.unitCount }
        : bundle;
    }),
  };
}

export const getCatalog = cache(async (): Promise<Catalog> => {
  if (!dbConfigured() || process.env.NEXT_PHASE === "phase-production-build") {
    return fallback();
  }

  /*
   * A database error is deliberately not swallowed: serving the built-in list
   * would show old prices and re-open sold-out items. Failing lets Next keep
   * serving the last good copy of the page.
   */
  return fromRows(
    await rows<ProductRow>("SELECT * FROM products ORDER BY sort, name"),
    await rows<Line>("SELECT id, name, intro, anchor FROM product_lines ORDER BY sort, name"),
  );
});

export async function getCartCatalog(): Promise<CartCatalogEntry[]> {
  const { products, bundles } = await getCatalog();

  return [
    ...products.map((product) => ({
      id: product.id,
      name: product.name,
      size: product.size,
      pricePkr: product.pricePkr,
      image: resolvePublicImage(product.imageCandidates) ?? product.image,
      inStock: product.inStock,
    })),
    ...bundles.map((bundle) => ({
      id: bundle.id,
      name: bundle.title,
      size: `${bundle.unitCount} × ${bundle.unitSize}`,
      pricePkr: bundle.pricePkr,
      image: resolvePublicImage(bundle.imageCandidates) ?? bundle.image,
      inStock: bundle.inStock ?? true,
    })),
  ];
}
