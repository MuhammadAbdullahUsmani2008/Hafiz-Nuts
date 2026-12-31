"use client";

/**
 * HAFIZ NUTS - styles and helpers shared by the admin screens.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { formatPkr } from "@/lib/catalog";
import {
  localPhone,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  STATUS_LABEL,
  type OrderSummary,
} from "@/lib/orderTypes";

export const CARD = "rounded-2xl border border-[#E8DFC8]/70 bg-white p-5 shadow-sm";
export const FIELD =
  "w-full rounded-md border border-[#E8DFC8] bg-white px-3 py-2.5 text-sm text-[#2A170D] focus:ring-1 focus:ring-[#7A451F] focus:outline-none";
const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A451F] disabled:cursor-wait disabled:opacity-50";
export const PRIMARY = `inline-flex items-center justify-center gap-2 rounded-full bg-[#7A451F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#603516] ${FOCUS}`;
export const SECONDARY = `inline-flex items-center justify-center gap-2 rounded-full border border-[#E8DFC8] bg-white px-4 py-2 text-sm font-semibold text-[#5C4333] hover:border-[#8C5228] ${FOCUS}`;

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-PK", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export class SignedOut extends Error {}

/** Calls an admin API route and returns its JSON, or throws. */
export async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) throw new SignedOut();
  const data = (await response.json()) as T & { ok: boolean; error?: string };
  if (!data.ok) throw new Error(data.error ?? "failed");
  return data;
}

/** Loads `url` and reloads it on demand. */
export function useApi<T>(url: string, onSignedOut: () => void) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<T>(url));
      setFailed(false);
    } catch (error) {
      if (error instanceof SignedOut) onSignedOut();
      else setFailed(true);
    }
  }, [url, onSignedOut]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch when the address changes
    void load();
  }, [load]);

  return { data, failed, reload: load };
}

export function Loading({ failed }: { failed?: boolean }) {
  return failed ? (
    <p role="alert" className="py-12 text-center text-sm text-[#B42318]">
      Could not load this. Please check the connection and try again.
    </p>
  ) : (
    <p className="flex items-center justify-center gap-2 py-12 text-sm text-[#5C4333]">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…
    </p>
  );
}

export function Badge({ children, warn = false }: { children: React.ReactNode; warn?: boolean }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${warn ? "bg-[#B45309]/10 text-[#92400E]" : "bg-[#FAF6F0] text-[#7A451F] ring-1 ring-[#E8DFC8]"}`}
    >
      {children}
    </span>
  );
}

export function OrderList({
  orders,
  onOpen,
  empty,
}: {
  orders: readonly OrderSummary[];
  onOpen: (id: number) => void;
  empty: string;
}) {
  if (orders.length === 0) {
    return <p className="py-8 text-center text-sm text-[#8C5228]">{empty}</p>;
  }

  return (
    <ul className="divide-y divide-[#E8DFC8]/70">
      {orders.map((order) => (
        <li key={order.id}>
          <button
            type="button"
            onClick={() => onOpen(order.id)}
            className={`flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left hover:bg-[#FAF6F0] ${FOCUS}`}
          >
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[#2A170D]">
                {order.orderNo} · {order.name}
              </span>
              <span className="block text-xs text-[#8C5228]">
                {order.city} · {localPhone(order.phone)} · {formatDate(order.createdAt)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-sm font-bold text-[#2A170D]">{formatPkr(order.total)}</span>
              <Badge warn={order.status === "new"}>{STATUS_LABEL[order.status]}</Badge>
              <Badge warn={order.paymentStatus === "checking"}>
                {PAYMENT_METHOD_LABEL[order.paymentMethod]}: {PAYMENT_STATUS_LABEL[order.paymentStatus]}
              </Badge>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
