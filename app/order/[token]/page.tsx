import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle, PackageCheck } from "lucide-react";

import {
  formatDeliveryFee,
  formatPkr,
  WHATSAPP_NUMBER,
} from "@/lib/catalog";
import ReorderButton from "@/components/ReorderButton";
import { dbConfigured } from "@/lib/db";
import { getOrderByToken } from "@/lib/orderStore";
import {
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  STATUS_LABEL,
} from "@/lib/orderTypes";

/**
 * HAFIZ NUTS - `/order/[token]`, the customer's private order page.
 *
 * The address holds a random 128-bit token, so it can't be guessed. It is
 * never indexed or cached, and no tracking script loads here.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false, follow: false },
};

const CARD = "rounded-2xl border border-[#E8DFC8]/70 bg-white p-6 shadow-sm";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const order = dbConfigured() ? await getOrderByToken(token) : null;
  if (!order) notFound();

  const help = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Assalam o Alaikum, I have a question about my order ${order.orderNo}.`)}`;

  return (
    <main className="flex-1 bg-[#FAF6F0] px-4 py-8 md:px-8 md:py-12">
      <div className="mx-auto max-w-lg space-y-4 pt-16 md:pt-8">
        <div className={`${CARD} text-center`}>
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#1B4332]/10 text-[#1B4332]">
            <PackageCheck className="h-6 w-6" aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#2A170D]">
            Thank you, {order.name}
          </h1>
          <p className="mt-2 text-sm text-[#5C4333]">
            Your order number is{" "}
            <strong className="text-[#2A170D]">{order.orderNo}</strong>
          </p>
          <p className="mt-3 inline-block rounded-full bg-[#FAF6F0] px-4 py-1.5 text-xs font-bold text-[#7A451F] ring-1 ring-[#E8DFC8]">
            {STATUS_LABEL[order.status]}
          </p>
          {order.status === "new" ? (
            <p className="mt-3 text-sm leading-relaxed text-[#5C4333]">
              We will confirm your order by phone
              {order.paymentMethod === "easypaisa"
                ? " after checking your EasyPaisa transfer"
                : ""}
              . Delivery takes 5–7 business days.
            </p>
          ) : null}
        </div>

        <div className={CARD}>
          <h2 className="font-display text-lg font-bold text-[#2A170D]">Order summary</h2>
          <ul className="mt-3 divide-y divide-[#E8DFC8]/70 text-sm">
            {order.items.map((item) => (
              <li key={item.productId} className="flex justify-between gap-4 py-2">
                <span className="text-[#2A170D]">
                  {item.quantity} × {item.name}{" "}
                  <span className="text-[#8C5228]">({item.size})</span>
                </span>
                <span className="shrink-0 font-semibold">
                  {formatPkr(item.unitPrice * item.quantity)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-[#E8DFC8] pt-3 text-sm text-[#5C4333]">
            <div className="flex justify-between">
              <dt>Delivery</dt>
              <dd>{formatDeliveryFee(order.deliveryFee)}</dd>
            </div>
            <div className="flex justify-between text-base font-bold text-[#2A170D]">
              <dt>Total</dt>
              <dd>{formatPkr(order.total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>{PAYMENT_METHOD_LABEL[order.paymentMethod]}</dt>
              <dd>{PAYMENT_STATUS_LABEL[order.paymentStatus]}</dd>
            </div>
          </dl>
          <p className="mt-3 border-t border-[#E8DFC8] pt-3 text-xs leading-relaxed text-[#5C4333]">
            Delivering to: {order.address}, {order.city}
          </p>
        </div>

        <p className="text-center text-xs text-[#8C5228]">
          Save this page to check your order later.
        </p>
        <div className="flex flex-col gap-3 text-center">
          <a
            href={help}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 py-3 text-sm font-bold text-[#0B2E1A]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden />
            Need help? WhatsApp us
          </a>
          <ReorderButton
            items={order.items.map((item) => ({ id: item.productId, quantity: item.quantity }))}
          />
          <Link href="/" className="text-xs font-semibold text-[#7A451F]">
            Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}
