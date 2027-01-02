import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";

import { adminRoute } from "@/lib/adminAuth";
import type { Line, ProductRow } from "@/lib/catalogStore";
import { rows, run, transaction, type Tx } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/admin/products - everything sold, and the ranges. */
export const GET = adminRoute(async () => {
  const products = await rows<ProductRow>(
    `SELECT id, kind, line, name, size, price, description, image, stock, in_stock,
            featured, active, sort, unit_id, unit_count
       FROM products ORDER BY sort, name`,
  );
  const lines = await rows<Line>("SELECT id, name, intro FROM product_lines ORDER BY sort, name");
  return Response.json({ ok: true, products, lines });
});

const whole = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");

/** Addresses that already mean something else on the site. */
const RESERVED = new Set(["premium-honey-nut-mix"]);

async function freeSlug(tx: Tx, wanted: string): Promise<string> {
  const base = slugify(wanted) || "item";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = await tx.rows("SELECT id FROM products WHERE slug = ? OR id = ?", [slug, slug]);
    if (taken.length === 0 && !RESERVED.has(slug)) return slug;
  }
}

const bad = (error = "bad-request") => Response.json({ ok: false, error }, { status: 400 });
const ownerOnly = () => Response.json({ ok: false, error: "owner-only" }, { status: 403 });

/** The fields a new item and an edited one share. */
function read(body: Record<string, unknown>) {
  const item = {
    name: text(body.name, 120),
    description: text(body.description, 1000),
    price: body.price,
    inStock: body.inStock ? 1 : 0,
    active: body.active ? 1 : 0,
    featured: body.featured ? 1 : 0,
    sort: body.sort,
    size: text(body.size, 30),
    unitId: text(body.unitId, 64),
    unitCount: body.unitCount,
  };
  return item.name && item.description && whole(item.price, 1, 1_000_000) ? item : null;
}

/* The name is all the cart and order show, so two products can't share one. */
async function nameTaken(tx: Tx, name: string, id = "") {
  const found = await tx.rows("SELECT id FROM products WHERE name = ? AND id <> ?", [name, id]);
  return found.length > 0;
}

/** A bundle is a number of one jar; its size text follows from the two. */
async function bundleParts(tx: Tx, unitId: string, unitCount: unknown) {
  if (!whole(unitCount, 2, 100)) return null;
  const [jar] = await tx.rows<{ size: string }>(
    "SELECT size FROM products WHERE id = ? AND kind = 'jar'",
    [unitId],
  );
  return jar ? { unitId, unitCount, size: `${unitCount} × ${jar.size}` } : null;
}

/** POST - owner adds a jar (in a range, old or new) or a bundle. */
export const POST = adminRoute(async (request, admin) => {
  if (admin.role !== "owner") return ownerOnly();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const item = read(body);
  const kind = body.kind === "bundle" ? "bundle" : "jar";
  const stock = body.stock ?? null;
  if (!item || !(stock === null || whole(stock, 0, 100_000))) return bad();

  const lineId = text(body.lineId, 10);
  const newLine = text(body.newLine, 80);
  if (kind === "jar" && (!item.size || (!lineId && !newLine))) return bad();

  const id = await transaction(async (tx) => {
    if (await nameTaken(tx, item.name)) return "";
    let line: string | null = null;
    let slugFrom = item.name;
    let parts = null;

    if (kind === "bundle") {
      parts = await bundleParts(tx, item.unitId, item.unitCount);
      if (!parts) return null;
    } else {
      const [found] = await tx.rows<{ id: string; name: string }>(
        newLine
          ? "SELECT id, name FROM product_lines WHERE name = ?"
          : "SELECT id, name FROM product_lines WHERE id = ?",
        [newLine || lineId],
      );
      if (found) {
        line = found.id;
        slugFrom = `${found.name} ${item.size}`;
      } else if (newLine) {
        line = `r${randomBytes(4).toString("hex")}`;
        await tx.run(
          `INSERT INTO product_lines (id, name, intro, anchor, sort)
           SELECT ?, ?, ?, ?, COALESCE(MAX(sort), 0) + 1 FROM product_lines`,
          [line, newLine, text(body.intro, 255), `${slugify(newLine) || "range"}-${line}`],
        );
        slugFrom = `${newLine} ${item.size}`;
      } else {
        return null;
      }
    }

    const slug = await freeSlug(tx, slugFrom);
    const [{ next }] = await tx.rows<{ next: number }>(
      "SELECT COALESCE(MAX(sort), 0) + 1 AS next FROM products",
    );
    await tx.run(
      `INSERT INTO products
        (id, kind, line, name, slug, size, price, description, stock, in_stock, featured,
         active, sort, unit_id, unit_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        slug, kind, line, item.name, slug, parts?.size ?? item.size, item.price as number,
        item.description, kind === "jar" ? (stock as number | null) : null, item.inStock,
        item.featured, item.active, Number(next), parts?.unitId ?? null, parts?.unitCount ?? null,
      ],
    );
    return slug;
  });

  if (id === "") return bad("name-taken");
  if (!id) return bad();
  revalidatePath("/", "layout");
  return Response.json({ ok: true, id });
});

/** PATCH - owner changes a product, bundle or range; the site updates straight away. */
export const PATCH = adminRoute(async (request, admin) => {
  if (admin.role !== "owner") return ownerOnly();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  /* A range: only its wording changes, its address stays. */
  if (typeof body.lineId === "string") {
    const name = text(body.name, 80);
    if (!name) return bad();
    const clash = await rows("SELECT id FROM product_lines WHERE name = ? AND id <> ?", [
      name,
      body.lineId,
    ]);
    if (clash.length > 0) return bad("taken");
    await run("UPDATE product_lines SET name = ?, intro = ? WHERE id = ?", [
      name,
      text(body.intro, 255),
      body.lineId,
    ]);
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  }

  const item = read(body);
  if (
    typeof body.id !== "string" ||
    !item ||
    !whole(item.sort, 0, 100_000) ||
    !(body.stock === undefined || body.stock === null || whole(body.stock, 0, 100_000))
  ) {
    return bad();
  }
  const id = body.id;

  const saved = await transaction(async (tx) => {
    if (await nameTaken(tx, item.name, id)) return "name-taken";
    const [row] = await tx.rows<{ kind: string; size: string }>(
      "SELECT kind, size FROM products WHERE id = ? FOR UPDATE",
      [id],
    );
    if (!row) return false;
    const parts =
      row.kind === "bundle" ? await bundleParts(tx, item.unitId, item.unitCount) : null;
    if (row.kind === "bundle" ? !parts : !item.size) return false;
    /* A jar can be moved to another range; its address stays. */
    const moveTo = row.kind === "jar" ? text(body.moveTo, 10) : "";
    if (moveTo) {
      const found = await tx.rows("SELECT id FROM product_lines WHERE id = ?", [moveTo]);
      if (found.length === 0) return false;
      await tx.run("UPDATE products SET line = ? WHERE id = ?", [moveTo, id]);
    }
    const size = parts?.size ?? item.size;

    await tx.run(
      `UPDATE products SET name = ?, size = ?, description = ?, price = ?, in_stock = ?,
              featured = ?, active = ?, sort = ?, unit_id = ?, unit_count = ?
        WHERE id = ?`,
      [
        item.name, size, item.description, item.price as number, item.inStock, item.featured,
        item.active, item.sort as number, parts?.unitId ?? null, parts?.unitCount ?? null, id,
      ],
    );
    /* Only when changed, so saving a price can't undo sales made meanwhile. */
    if (body.stock !== undefined && row.kind === "jar") {
      await tx.run("UPDATE products SET stock = ? WHERE id = ?", [body.stock as number | null, id]);
    }
    /* Bundles of this jar show its size in their own. */
    if (row.kind === "jar" && size !== row.size) {
      await tx.run(
        "UPDATE products SET size = CONCAT(unit_count, ' × ', ?) WHERE unit_id = ?",
        [size, id],
      );
    }
    return true;
  });

  if (saved !== true) return bad(saved || undefined);
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
});
