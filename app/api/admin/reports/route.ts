import { adminRoute } from "@/lib/adminAuth";
import { rows } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Pakistan is UTC+5 all year. */
const PK_DAY = "DATE_FORMAT(created_at + INTERVAL 5 HOUR, '%Y-%m-%d')";
const COUNTED = "status NOT IN ('cancelled','returned')";

/** GET /api/admin/reports?days=30 - sales and visitors. */
export const GET = adminRoute(async (request) => {
  const days = Math.min(365, Math.max(1, Number(request.nextUrl.searchParams.get("days")) || 30));
  const since = new Date(Date.now() - days * 86_400_000);

  const [totals] = await rows(
    `SELECT COUNT(*) AS placed,
            COALESCE(SUM(CASE WHEN ${COUNTED} THEN total END), 0) AS sales,
            COALESCE(SUM(status = 'delivered'), 0) AS delivered,
            COALESCE(SUM(CASE WHEN status = 'delivered' THEN total END), 0) AS delivered_sales,
            COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
            COALESCE(SUM(status = 'returned'), 0) AS refused
       FROM orders WHERE created_at >= ?`,
    [since],
  );
  const daily = await rows(
    `SELECT ${PK_DAY} AS day, COUNT(*) AS orders, SUM(total) AS sales FROM orders
      WHERE created_at >= ? AND ${COUNTED} GROUP BY day ORDER BY day DESC`,
    [since],
  );
  const products = await rows(
    `SELECT i.name, i.size, SUM(i.quantity) AS units, SUM(i.quantity * i.unit_price) AS sales
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.created_at >= ? AND o.${COUNTED}
      GROUP BY i.name, i.size ORDER BY sales DESC LIMIT 20`,
    [since],
  );
  const cities = await rows(
    `SELECT city, COUNT(*) AS orders, SUM(total) AS sales FROM orders
      WHERE created_at >= ? AND ${COUNTED} GROUP BY city ORDER BY orders DESC LIMIT 10`,
    [since],
  );
  const visitors = await rows(
    `SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day, COUNT(*) AS visitors FROM visits
      WHERE seen_at >= ? GROUP BY day ORDER BY day DESC`,
    [since],
  );
  const live = await rows(
    "SELECT path, COUNT(*) AS n FROM visits WHERE seen_at >= ? GROUP BY path ORDER BY n DESC",
    [new Date(Date.now() - 70_000)],
  );

  return Response.json({ ok: true, totals, daily, products, cities, visitors, live });
});
