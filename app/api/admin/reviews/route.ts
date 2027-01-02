import { revalidatePath } from "next/cache";

import { adminRoute } from "@/lib/adminAuth";
import { rows, run } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/admin/reviews - all reviews, hidden ones too. */
export const GET = adminRoute(async () => {
  const reviews = await rows(
    "SELECT id, quote, name, city, rating, active, sort FROM reviews ORDER BY sort, id",
  );
  return Response.json({ ok: true, reviews });
});

/** POST adds a review; PATCH changes or hides one. Owner only. */
const save = adminRoute(async (request, admin) => {
  if (admin.role !== "owner") {
    return Response.json({ ok: false, error: "owner-only" }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const quote = typeof body.quote === "string" ? body.quote.trim().slice(0, 1500) : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const city = typeof body.city === "string" ? body.city.trim().slice(0, 60) : "";
  const rating = Number(body.rating);
  const sort = Number(body.sort ?? 0);
  const active = body.active ? 1 : 0;

  if (
    !quote ||
    !name ||
    !Number.isInteger(rating) || rating < 1 || rating > 5 ||
    !Number.isInteger(sort) || sort < 0 || sort > 100_000
  ) {
    return Response.json({ ok: false, error: "bad-request" }, { status: 400 });
  }

  if (request.method === "POST") {
    /* A new review goes to the end of the row. */
    await run(
      `INSERT INTO reviews (quote, name, city, rating, active, sort)
       SELECT ?, ?, ?, ?, ?, COALESCE(MAX(sort), 0) + 1 FROM reviews`,
      [quote, name, city, rating, active],
    );
  } else {
    if (!Number.isInteger(body.id)) {
      return Response.json({ ok: false, error: "bad-request" }, { status: 400 });
    }
    await run(
      "UPDATE reviews SET quote = ?, name = ?, city = ?, rating = ?, active = ?, sort = ? WHERE id = ?",
      [quote, name, city, rating, active, sort, body.id as number],
    );
  }
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
});

export { save as PATCH, save as POST };
