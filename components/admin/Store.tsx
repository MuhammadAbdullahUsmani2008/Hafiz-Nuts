"use client";

/**
 * HAFIZ NUTS - admin screen for customers.
 */
import { useState } from "react";

import { formatPkr } from "@/lib/catalog";
import { localPhone } from "@/lib/orderTypes";

import { CARD, FIELD, Loading, PRIMARY, SECONDARY, useApi } from "./shared";

type Customer = {
  id: number;
  name: string;
  phone: string;
  city: string;
  email: string;
  orders: number;
  spent: number | string;
  refused: number | string;
};

export function Customers({ onSignedOut }: { onSignedOut: () => void }) {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const { data, failed } = useApi<{ customers: Customer[] }>(
    `/api/admin/customers?q=${encodeURIComponent(search)}`,
    onSignedOut,
  );

  return (
    <div className={`${CARD} space-y-3`}>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(typed);
        }}
      >
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, phone (92…) or city" aria-label="Search customers" className={FIELD} />
        <button type="submit" className={PRIMARY}>
          Search
        </button>
      </form>
      {!data ? (
        <Loading failed={failed} />
      ) : data.customers.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#8C5228]">No customers yet.</p>
      ) : (
        <ul className="divide-y divide-[#E8DFC8]/70 text-sm">
          {data.customers.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <strong className="text-[#2A170D]">{c.name}</strong>
                <span className="block text-xs text-[#8C5228]">
                  {localPhone(c.phone)} · {c.city}
                  {c.email ? ` · ${c.email}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="text-right">
                  <strong>{formatPkr(Number(c.spent))}</strong>
                  <span className="block text-xs text-[#8C5228]">
                    {c.orders} orders{Number(c.refused) > 0 ? ` · ${c.refused} refused` : ""}
                  </span>
                </span>
                <a href={`https://wa.me/${c.phone}`} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
                  WhatsApp
                </a>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
