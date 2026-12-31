import { adminRoute } from "@/lib/adminAuth";
import { rows } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/admin/customers?q= - who has ordered, best customers first. */
export const GET = adminRoute(async (request) => {
  const like = `%${(request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60)}%`;
  const customers = await rows<{ spent: string | number }>(
    `SELECT c.id, c.name, c.phone, c.city, c.email,
            COUNT(o.id) AS orders,
            COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled','returned') THEN o.total END), 0) AS spent,
            COALESCE(SUM(o.status = 'returned'), 0) AS refused,
            MAX(o.created_at) AS last_order
       FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
      WHERE c.name LIKE ? OR c.phone LIKE ? OR c.city LIKE ?
      GROUP BY c.id, c.name, c.phone, c.city, c.email
      ORDER BY spent DESC LIMIT 200`,
    [like, like, like],
  );
  return Response.json({ ok: true, customers });
});
