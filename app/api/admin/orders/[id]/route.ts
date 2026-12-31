import { adminRoute } from "@/lib/adminAuth";
import { changeOrder, getOrder } from "@/lib/orderStore";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "@/lib/orderTypes";

export const dynamic = "force-dynamic";

function orderId(pathname: string): number {
  return Number(pathname.split("/").pop());
}

/** GET /api/admin/orders/:id - one order with its items and history. */
export const GET = adminRoute(async (request) => {
  const id = orderId(request.nextUrl.pathname);
  const order = Number.isInteger(id) ? await getOrder(id) : null;
  return order
    ? Response.json({ ok: true, order })
    : Response.json({ ok: false, error: "not-found" }, { status: 404 });
});

/** PATCH /api/admin/orders/:id - move the status, mark payment, add a note. */
export const PATCH = adminRoute(async (request, admin) => {
  const id = orderId(request.nextUrl.pathname);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const change = {
    status: ORDER_STATUSES.find((status) => status === body.status),
    paymentStatus: PAYMENT_STATUSES.find((status) => status === body.paymentStatus),
    note: typeof body.note === "string" ? body.note.trim().slice(0, 200) : undefined,
  };

  if (!Number.isInteger(id) || (!change.status && !change.paymentStatus && !change.note)) {
    return Response.json({ ok: false, error: "bad-request" }, { status: 400 });
  }
  if (!(await changeOrder(id, change, admin.name))) {
    return Response.json({ ok: false, error: "not-allowed" }, { status: 409 });
  }
  return Response.json({ ok: true, order: await getOrder(id) });
});
