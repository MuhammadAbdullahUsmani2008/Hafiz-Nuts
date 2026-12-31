import { after } from "next/server";

import { ipHash } from "@/lib/adminAuth";
import { dbConfigured } from "@/lib/db";
import { sendOrderEmails } from "@/lib/email";
import { createOrder, getOrderByToken, OrderError } from "@/lib/orderStore";
import { normalizePhone } from "@/lib/orderTypes";
import { isSameOrigin } from "@/lib/sameOrigin";

/**
 * POST /api/orders - places an order.
 *
 * The browser sends contact details, item ids, quantities and the total it
 * showed. Prices are worked out on the server; if the totals differ the order
 * is refused so the customer can see the new price first.
 */

const MAX_BODY_BYTES = 10_000;
const MAX_ITEMS = 30;

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function fail(error: string, status: number, detail = "") {
  return Response.json({ ok: false, error, detail }, { status });
}

export async function POST(request: Request) {
  /* Only our own site may post orders (browsers always send Origin on POST). */
  if (!isSameOrigin(request)) return fail("forbidden", 403);
  if (!dbConfigured()) return fail("unavailable-server", 503);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return fail("invalid", 413);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return fail("invalid", 400);
  }

  const name = clean(body.name, 100);
  const phone = normalizePhone(clean(body.phone, 30));
  const email = clean(body.email, 160);
  const city = clean(body.city, 60);
  const address = clean(body.address, 300);
  const paymentMethod = body.paymentMethod === "easypaisa" ? "easypaisa" : "cod";
  const txnId = paymentMethod === "easypaisa" ? clean(body.txnId, 40).replace(/\s/g, "") : "";
  const idemKey = clean(body.idemKey, 64);

  const quantities = new Map<string, number>();
  for (const item of Array.isArray(body.items) ? body.items.slice(0, MAX_ITEMS) : []) {
    const { id, quantity } = (item ?? {}) as { id?: unknown; quantity?: unknown };
    const count = Number(quantity);
    if (typeof id !== "string" || !Number.isInteger(count) || count < 1 || count > 99) {
      return fail("invalid", 400);
    }
    quantities.set(id.slice(0, 64), Math.min(99, (quantities.get(id) ?? 0) + count));
  }

  if (
    !name ||
    !phone ||
    !city ||
    !address ||
    quantities.size === 0 ||
    !/^[\w-]{16,64}$/.test(idemKey) ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    (paymentMethod === "easypaisa" && !/^[A-Za-z0-9-]{6,40}$/.test(txnId))
  ) {
    return fail("invalid", 400);
  }

  try {
    const order = await createOrder({
      idemKey,
      name,
      phone,
      email,
      city,
      address,
      notes: clean(body.notes, 300),
      paymentMethod,
      txnId,
      expectedTotal: Number(body.expectedTotal),
      items: [...quantities].map(([id, quantity]) => ({ id, quantity })),
      ipHash: ipHash(request),
    });

    if (order.isNew) {
      const origin = request.headers.get("origin") ?? "";
      /* After the reply, so a slow mail server never delays the customer. */
      after(async () => {
        const saved = await getOrderByToken(order.token);
        if (saved) await sendOrderEmails(saved, origin);
      });
    }

    return Response.json({ ok: true, token: order.token, orderNo: order.orderNo });
  } catch (error) {
    if (error instanceof OrderError) return fail(error.code, 409, error.detail);
    console.error("Order could not be saved", error);
    return fail("unavailable-server", 503);
  }
}
