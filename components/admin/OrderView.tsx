"use client";

/**
 * HAFIZ NUTS - one order: details, next steps, payment, WhatsApp and print.
 */
import { useState } from "react";
import { ArrowLeft, MessageCircle, Printer } from "lucide-react";

import { formatDeliveryFee, formatPkr } from "@/lib/catalog";
import {
  localPhone,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  STATUS_LABEL,
  STATUS_MOVES,
  type OrderDetail,
  type OrderStatus,
} from "@/lib/orderTypes";

import {
  api,
  Badge,
  CARD,
  FIELD,
  formatDate,
  Loading,
  PRIMARY,
  SECONDARY,
  SignedOut,
  useApi,
} from "./shared";

const MOVE_LABEL: Record<OrderStatus, string> = {
  new: "Back to New",
  confirmed: "Confirmed by phone",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancel order",
  returned: "Parcel refused",
};

const FLOW: OrderStatus[] = ["new", "confirmed", "packed", "shipped", "delivered"];

/** The message the owner sends with one tap, written for the current step. */
function customerMessage(order: OrderDetail): string {
  const hello = `Assalam o Alaikum ${order.name}, this is Hafiz Nuts about your order ${order.orderNo} (${formatPkr(order.total)}).`;
  const text: Record<OrderStatus, string> = {
    new: "Please reply to confirm your order and address.",
    confirmed: "Your order is confirmed. We are preparing it now.",
    packed: "Your order is packed and will be sent shortly.",
    shipped: "Your order is on its way with the courier.",
    delivered: "Your order was delivered. We hope you enjoy it - we would love to hear your review.",
    cancelled: "Your order has been cancelled. Please reply if this is a mistake.",
    returned: "The courier could not deliver your parcel. Please reply so we can help.",
  };
  return `${hello}\n${text[order.status]}`;
}

export default function OrderView({
  id,
  onBack,
  onSignedOut,
}: {
  id: number;
  onBack: () => void;
  onSignedOut: () => void;
}) {
  const { data, failed, reload } = useApi<{ order: OrderDetail }>(
    `/api/admin/orders/${id}`,
    onSignedOut,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const change = async (body: Record<string, string>) => {
    setBusy(true);
    setError("");
    try {
      await api(`/api/admin/orders/${id}`, "PATCH", body);
      setNote("");
    } catch (caught) {
      if (caught instanceof SignedOut) onSignedOut();
      else setError("That change was not saved. The order may have moved already.");
    }
    await reload();
    setBusy(false);
  };

  const order = data?.order;

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className={`no-print ${SECONDARY}`}>
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back
      </button>

      {!order ? (
        <Loading failed={failed} />
      ) : (
        <>
          <div className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-[#2A170D]">
                {order.orderNo}
              </h2>
              <span className="no-print flex gap-2">
                <Badge warn={order.status === "new"}>{STATUS_LABEL[order.status]}</Badge>
                <Badge warn={order.paymentStatus === "checking"}>
                  {PAYMENT_STATUS_LABEL[order.paymentStatus]}
                </Badge>
              </span>
            </div>
            <p className="text-xs text-[#8C5228]">{formatDate(order.createdAt)}</p>

            <div className="mt-3 text-sm text-[#2A170D]">
              <p className="font-bold">{order.name}</p>
              <p>
                <a href={`tel:${localPhone(order.phone)}`} className="underline">
                  {localPhone(order.phone)}
                </a>
                {order.email ? ` · ${order.email}` : ""}
              </p>
              <p>
                {order.address}, {order.city}
              </p>
              {order.notes ? <p className="mt-1 text-[#8C5228]">Note: {order.notes}</p> : null}
            </div>

            <ul className="mt-4 divide-y divide-[#E8DFC8]/70 border-t border-[#E8DFC8] text-sm">
              {order.items.map((item) => (
                <li key={item.productId} className="flex justify-between gap-4 py-2">
                  <span>
                    {item.quantity} × {item.name} ({item.size})
                  </span>
                  <span className="font-semibold">
                    {formatPkr(item.unitPrice * item.quantity)}
                  </span>
                </li>
              ))}
              <li className="flex justify-between py-2">
                <span>Delivery</span>
                <span>{formatDeliveryFee(order.deliveryFee)}</span>
              </li>
              <li className="flex justify-between py-2 text-base font-bold">
                <span>Total</span>
                <span>{formatPkr(order.total)}</span>
              </li>
            </ul>
            <p className="text-sm font-semibold text-[#2A170D]">
              {PAYMENT_METHOD_LABEL[order.paymentMethod]}
              {order.paymentStatus === "paid" ? " - paid" : ""}
              {order.txnId ? ` · Transaction ID ${order.txnId}` : ""}
            </p>
          </div>

          <div className={`no-print ${CARD} space-y-4`}>
            <div className="flex flex-wrap gap-2">
              {STATUS_MOVES[order.status].map((status) => {
                const forward = FLOW.indexOf(status) === FLOW.indexOf(order.status) + 1;
                return (
                  <button
                    key={status}
                    type="button"
                    disabled={busy}
                    className={forward ? PRIMARY : SECONDARY}
                    onClick={() => {
                      const final = status === "cancelled" || status === "returned";
                      if (final && !window.confirm(`${MOVE_LABEL[status]}? This cannot be undone.`)) return;
                      void change({ status });
                    }}
                  >
                    {FLOW.indexOf(status) >= 0 && !forward ? `Undo: ${STATUS_LABEL[status]}` : MOVE_LABEL[status]}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2">
              {order.paymentStatus !== "paid" && order.paymentStatus !== "refunded" ? (
                <button type="button" disabled={busy} className={SECONDARY} onClick={() => void change({ paymentStatus: "paid" })}>
                  Mark payment received
                </button>
              ) : null}
              {order.paymentStatus === "paid" ? (
                <>
                  <button type="button" disabled={busy} className={SECONDARY} onClick={() => void change({ paymentStatus: order.paymentMethod === "cod" ? "unpaid" : "checking" })}>
                    Undo payment
                  </button>
                  <button type="button" disabled={busy} className={SECONDARY} onClick={() => void change({ paymentStatus: "refunded" })}>
                    Mark refunded
                  </button>
                </>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={`https://wa.me/${order.phone}?text=${encodeURIComponent(customerMessage(order))}`}
                target="_blank"
                rel="noopener noreferrer"
                className={SECONDARY}
              >
                <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp customer
              </a>
              <button type="button" className={SECONDARY} onClick={() => window.print()}>
                <Printer className="h-4 w-4" aria-hidden /> Print packing slip
              </button>
            </div>

            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (note.trim()) void change({ note });
              }}
            >
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={200}
                placeholder="Add a note for your team"
                aria-label="Note"
                className={FIELD}
              />
              <button type="submit" disabled={busy || !note.trim()} className={SECONDARY}>
                Save
              </button>
            </form>

            {error ? (
              <p role="alert" className="text-xs font-semibold text-[#B42318]">
                {error}
              </p>
            ) : null}
          </div>

          <div className={`no-print ${CARD}`}>
            <h3 className="font-display text-base font-bold text-[#2A170D]">History</h3>
            <ul className="mt-2 space-y-1 text-xs text-[#5C4333]">
              {order.events.map((event, index) => (
                <li key={index}>
                  {formatDate(event.at)} · <strong>{event.actor}</strong> · {event.action}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
