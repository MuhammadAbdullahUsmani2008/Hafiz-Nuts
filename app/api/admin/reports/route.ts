import { adminRoute } from "@/lib/adminAuth";
import { rows } from "@/lib/db";
import { addDays, daysBetween, isDay, pkDay } from "@/lib/period";

export const dynamic = "force-dynamic";

const COUNTED = "status NOT IN ('cancelled','returned')";
const LOCAL = "created_at + INTERVAL 5 HOUR";

type Bucket = "hour" | "day" | "month";
const FORMAT: Record<Bucket, string> = { hour: "%H", day: "%Y-%m-%d", month: "%Y-%m" };

/** Midnight in Pakistan (UTC+5 all year) as a point in time. */
const start = (day: string) => new Date(`${day}T00:00:00+05:00`);

/** Every hour, day or month in the period, so quiet ones show as zero. */
function keys(bucket: Bucket, from: string, to: string): string[] {
  if (bucket === "hour") return Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
  const all = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
  return bucket === "day" ? all : [...new Set(all.map((day) => day.slice(0, 7)))];
}

async function period(bucket: Bucket, from: string, to: string) {
  const range = [start(from), start(addDays(to, 1))];
  const sold = await rows<{ k: string; orders: number; sales: number }>(
    `SELECT DATE_FORMAT(${LOCAL}, '${FORMAT[bucket]}') AS k, COUNT(*) AS orders, SUM(total) AS sales
       FROM orders WHERE created_at >= ? AND created_at < ? AND ${COUNTED} GROUP BY k`,
    range,
  );
  /* One row per browser per day, so there is nothing to split by hour. */
  const seen =
    bucket === "hour"
      ? []
      : await rows<{ k: string; visitors: number }>(
          `SELECT DATE_FORMAT(day, '${FORMAT[bucket]}') AS k, COUNT(*) AS visitors
             FROM visits WHERE day BETWEEN ? AND ? GROUP BY k`,
          [from, to],
        );
  const [visits] = await rows<{ n: number }>(
    "SELECT COUNT(*) AS n FROM visits WHERE day BETWEEN ? AND ?",
    [from, to],
  );

  const byOrder = new Map(sold.map((row) => [row.k, row]));
  const byVisit = new Map(seen.map((row) => [row.k, Number(row.visitors)]));
  const series = keys(bucket, from, to).map((key) => ({
    key,
    sales: Number(byOrder.get(key)?.sales ?? 0),
    orders: Number(byOrder.get(key)?.orders ?? 0),
    visitors: byVisit.get(key) ?? 0,
  }));
  return {
    from,
    to,
    series,
    sales: series.reduce((sum, row) => sum + row.sales, 0),
    orders: series.reduce((sum, row) => sum + row.orders, 0),
    visitors: Number(visits.n),
  };
}

/** GET /api/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD - one period and the one before it. */
export const GET = adminRoute(async (request) => {
  const query = request.nextUrl.searchParams;
  const today = pkDay();
  let to = isDay(query.get("to")) ? query.get("to")! : today;
  let from = isDay(query.get("from")) ? query.get("from")! : addDays(to, -29);
  if (from > to) [from, to] = [to, from];
  if (daysBetween(from, to) > 730) from = addDays(to, -730);

  const span = daysBetween(from, to) + 1;
  const bucket: Bucket = span === 1 ? "hour" : span <= 92 ? "day" : "month";
  const current = await period(bucket, from, to);
  const previous = await period(bucket, addDays(from, -span), addDays(from, -1));

  /* Today is unfinished: stop its line now and compare with yesterday to this hour. */
  if (bucket === "hour" && to === today) {
    const hours = new Date(Date.now() + 5 * 3_600_000).getUTCHours() + 1;
    current.series = current.series.slice(0, hours);
    const soFar = previous.series.slice(0, hours);
    previous.sales = soFar.reduce((sum, row) => sum + row.sales, 0);
    previous.orders = soFar.reduce((sum, row) => sum + row.orders, 0);
  }

  const range = [start(from), start(addDays(to, 1))];
  const within = "created_at >= ? AND created_at < ?";
  const [totals] = await rows(
    `SELECT COUNT(*) AS placed,
            COALESCE(SUM(status = 'delivered'), 0) AS delivered,
            COALESCE(SUM(CASE WHEN status = 'delivered' THEN total END), 0) AS delivered_sales,
            COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
            COALESCE(SUM(status = 'returned'), 0) AS refused
       FROM orders WHERE ${within}`,
    range,
  );
  const products = await rows(
    `SELECT i.product_id AS id, MAX(i.name) AS name, MAX(i.size) AS size, SUM(i.quantity) AS units, SUM(i.quantity * i.unit_price) AS sales
       FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.created_at >= ? AND o.created_at < ? AND o.${COUNTED}
      GROUP BY i.product_id ORDER BY sales DESC LIMIT 10`,
    range,
  );
  const cities = await rows(
    `SELECT city, COUNT(*) AS orders, SUM(total) AS sales FROM orders
      WHERE ${within} AND ${COUNTED} GROUP BY city ORDER BY sales DESC LIMIT 10`,
    range,
  );
  const live = await rows(
    "SELECT path, COUNT(*) AS n FROM visits WHERE seen_at >= ? GROUP BY path ORDER BY n DESC",
    [new Date(Date.now() - 70_000)],
  );

  return Response.json({ ok: true, bucket, current, previous, totals, products, cities, live });
});
