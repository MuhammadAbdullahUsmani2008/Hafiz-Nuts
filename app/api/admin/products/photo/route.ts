import { revalidatePath } from "next/cache";

import { adminRoute } from "@/lib/adminAuth";
import { rows, transaction } from "@/lib/db";

export const dynamic = "force-dynamic";

/** The admin shrinks photos before sending, so this is generous. */
const MAX_BYTES = 800_000;

const bad = () => Response.json({ ok: false, error: "bad-photo" }, { status: 400 });

/** POST /api/admin/products/photo?id=... with a JPEG as the body (owner only). */
export const POST = adminRoute(async (request, admin) => {
  if (admin.role !== "owner") {
    return Response.json({ ok: false, error: "owner-only" }, { status: 403 });
  }
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return bad();
  const data = Buffer.from(await request.arrayBuffer());

  /* JPEG files start FF D8 FF. */
  if (data.length > MAX_BYTES || data.length < 100 || data.readUIntBE(0, 3) !== 0xffd8ff) {
    return bad();
  }
  const found = await rows("SELECT id FROM products WHERE id = ?", [id]);
  if (found.length === 0) return bad();

  await transaction(async (tx) => {
    const { insertId } = await tx.run(
      "INSERT INTO media (product_id, data, created_at) VALUES (?, ?, ?)",
      [id, data, new Date()],
    );
    await tx.run("UPDATE products SET image = ? WHERE id = ?", [`/media/${insertId}`, id]);
  });
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
});
