import { revalidatePath } from "next/cache";

import { adminRoute } from "@/lib/adminAuth";
import type { ProductRow } from "@/lib/catalogStore";
import { rows, run } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/admin/products - everything sold, for editing. */
export const GET = adminRoute(async () => {
  const products = await rows<ProductRow>(
    `SELECT id, kind, name, size, price, description, image, stock, in_stock, active
       FROM products ORDER BY sort, name`,
  );
  return Response.json({ ok: true, products });
});

const whole = (value: unknown, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;

/** PATCH - owner changes one product; the site updates straight away. */
export const PATCH = adminRoute(async (request, admin) => {
  if (admin.role !== "owner") {
    return Response.json({ ok: false, error: "owner-only" }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const description =
    typeof body.description === "string" ? body.description.trim().slice(0, 1000) : "";

  if (
    typeof body.id !== "string" ||
    !name ||
    !description ||
    !whole(body.price, 1_000_000) ||
    body.price === 0 ||
    !(body.stock === undefined || body.stock === null || whole(body.stock, 100_000))
  ) {
    return Response.json({ ok: false, error: "bad-request" }, { status: 400 });
  }

  await run(
    `UPDATE products SET name = ?, description = ?, price = ?, in_stock = ?, active = ?
      WHERE id = ?`,
    [name, description, body.price as number, body.inStock ? 1 : 0, body.active ? 1 : 0, body.id],
  );
  /* Only when changed, so saving a price can't undo sales made meanwhile. */
  if (body.stock !== undefined) {
    await run("UPDATE products SET stock = ? WHERE id = ?", [body.stock as number | null, body.id]);
  }
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
});
