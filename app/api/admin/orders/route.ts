import { adminRoute } from "@/lib/adminAuth";
import { listOrders } from "@/lib/orderStore";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "@/lib/orderTypes";

export const dynamic = "force-dynamic";

/** GET /api/admin/orders?status=&payment=&q= - newest first. */
export const GET = adminRoute(async (request) => {
  const query = request.nextUrl.searchParams;
  const orders = await listOrders({
    status: ORDER_STATUSES.find((status) => status === query.get("status")),
    paymentStatus: PAYMENT_STATUSES.find((status) => status === query.get("payment")),
    search: query.get("q")?.trim().slice(0, 60),
  });
  return Response.json({ ok: true, orders });
});
