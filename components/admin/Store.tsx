"use client";

/**
 * HAFIZ NUTS - admin screens for products, customers and reports.
 */
import { useState } from "react";

import { formatPkr } from "@/lib/catalog";
import { localPhone } from "@/lib/orderTypes";

import { api, CARD, FIELD, Loading, PRIMARY, SECONDARY, SignedOut, useApi } from "./shared";

type Row = {
  id: string;
  kind: "jar" | "bundle";
  name: string;
  size: string;
  price: number;
  description: string;
  image: string | null;
  stock: number | null;
  in_stock: number;
  active: number;
};

/** Shrinks a chosen photo to at most 1200px JPEG, so uploads stay small. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("photo"))), "image/jpeg", 0.82),
  );
}

export function Products({ onSignedOut, canEdit }: { onSignedOut: () => void; canEdit: boolean }) {
  const { data, failed, reload } = useApi<{ products: Row[] }>("/api/admin/products", onSignedOut);
  if (!data) return <Loading failed={failed} />;

  return (
    <div className="space-y-3">
      {!canEdit ? <p className="text-sm text-[#8C5228]">Only the owner can change products.</p> : null}
      {data.products.map((row) => (
        <ProductCard key={`${row.id}-${row.stock}-${row.price}`} row={row} canEdit={canEdit} reload={reload} onSignedOut={onSignedOut} />
      ))}
    </div>
  );
}

function ProductCard({
  row,
  canEdit,
  reload,
  onSignedOut,
}: {
  row: Row;
  canEdit: boolean;
  reload: () => Promise<void>;
  onSignedOut: () => void;
}) {
  const [form, setForm] = useState({
    name: row.name,
    description: row.description,
    price: String(row.price),
    stock: row.stock === null ? "" : String(row.stock),
    inStock: Boolean(row.in_stock),
    active: Boolean(row.active),
  });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setMessage("");
    try {
      await work();
      await reload();
      setMessage("Saved");
    } catch (error) {
      if (error instanceof SignedOut) onSignedOut();
      else setMessage("Not saved. Check the values and try again.");
    }
    setBusy(false);
  };

  const save = () =>
    run(() =>
      api("/api/admin/products", "PATCH", {
        id: row.id,
        name: form.name,
        description: form.description,
        price: Number(form.price),
        stock:
          form.stock === (row.stock === null ? "" : String(row.stock))
            ? undefined
            : form.stock.trim() === ""
              ? null
              : Number(form.stock),
        inStock: form.inStock,
        active: form.active,
      }),
    );

  const upload = (file: File) =>
    run(async () => {
      const response = await fetch(`/api/admin/products/photo?id=${encodeURIComponent(row.id)}`, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: await shrink(file),
      });
      if (response.status === 401) throw new SignedOut();
      if (!response.ok) throw new Error("photo");
    });

  return (
    <details className={CARD}>
      <summary className="cursor-pointer text-sm font-bold text-[#2A170D]">
        {row.name} ({row.size}) · {formatPkr(row.price)}
        {row.stock === null ? "" : ` · ${row.stock} in stock`}
        {row.in_stock ? "" : " · marked out of stock"}
        {row.active ? "" : " · hidden"}
      </summary>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="text-xs font-semibold text-[#5C4333] sm:col-span-2">
          Name
          <input className={`mt-1 ${FIELD}`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={!canEdit} required />
        </label>
        <label className="text-xs font-semibold text-[#5C4333]">
          Price (PKR)
          <input type="number" min={1} className={`mt-1 ${FIELD}`} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} disabled={!canEdit} required />
        </label>
        <label className="text-xs font-semibold text-[#5C4333]">
          Stock count {row.kind === "bundle" ? "(follows the single jar)" : "(empty = not counted)"}
          <input type="number" min={0} className={`mt-1 ${FIELD}`} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} disabled={!canEdit || row.kind === "bundle"} />
        </label>
        <label className="text-xs font-semibold text-[#5C4333] sm:col-span-2">
          Description
          <textarea rows={3} className={`mt-1 ${FIELD}`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} disabled={!canEdit} required />
        </label>
        <label className="flex items-center gap-2 text-sm text-[#2A170D]">
          <input type="checkbox" checked={form.inStock} onChange={(e) => setForm({ ...form, inStock: e.target.checked })} disabled={!canEdit} />
          Available to buy
        </label>
        <label className="flex items-center gap-2 text-sm text-[#2A170D]">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} disabled={!canEdit} />
          Shown on the site
        </label>
        {canEdit ? (
          <>
            <label className="text-xs font-semibold text-[#5C4333] sm:col-span-2">
              New main photo {row.image ? "(replaces the uploaded one)" : ""}
              <input
                type="file"
                accept="image/*"
                className="mt-1 block text-sm"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(file);
                }}
              />
            </label>
            <button type="submit" disabled={busy} className={`${PRIMARY} sm:col-span-2`}>
              Save changes
            </button>
          </>
        ) : null}
        <p role="status" className="text-xs font-semibold text-[#7A451F] sm:col-span-2">
          {message}
        </p>
      </form>
    </details>
  );
}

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

type Num = number | string;
type Report = {
  totals: { placed: Num; sales: Num; delivered: Num; delivered_sales: Num; cancelled: Num; refused: Num };
  daily: { day: string; orders: Num; sales: Num }[];
  products: { name: string; size: string; units: Num; sales: Num }[];
  cities: { city: string; orders: Num; sales: Num }[];
  visitors: { day: string; visitors: Num }[];
  live: { path: string; n: Num }[];
};

function Table({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <div className={`${CARD} overflow-x-auto`}>
      <h3 className="font-display text-base font-bold text-[#2A170D]">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-3 text-sm text-[#8C5228]">Nothing yet.</p>
      ) : (
        <table className="mt-2 w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-[#8C5228]">
              {head.map((cell) => (
                <th key={cell} className="py-1 pr-3 font-semibold">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-[#E8DFC8]/70">
                {row.map((cell, i) => (
                  <td key={i} className="py-1.5 pr-3">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Reports({ onSignedOut }: { onSignedOut: () => void }) {
  const [days, setDays] = useState(30);
  const { data, failed, reload } = useApi<Report>(`/api/admin/reports?days=${days}`, onSignedOut);
  const money = (value: Num) => formatPkr(Number(value));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[1, 7, 30, 365].map((value) => (
          <button key={value} type="button" className={days === value ? PRIMARY : SECONDARY} onClick={() => setDays(value)}>
            {value === 1 ? "24 hours" : `${value} days`}
          </button>
        ))}
        <button type="button" className={SECONDARY} onClick={() => void reload()}>
          Refresh
        </button>
      </div>

      {!data ? (
        <Loading failed={failed} />
      ) : (
        <>
          <Table
            title={`On the site now: ${data.live.reduce((sum, row) => sum + Number(row.n), 0)}`}
            head={["Page", "Visitors"]}
            rows={data.live.map((row) => [row.path, Number(row.n)])}
          />
          <Table
            title="Orders"
            head={["Placed", "Sales", "Delivered", "Delivered sales", "Cancelled", "Refused"]}
            rows={[[
              Number(data.totals.placed),
              money(data.totals.sales),
              Number(data.totals.delivered),
              money(data.totals.delivered_sales),
              Number(data.totals.cancelled),
              Number(data.totals.refused),
            ]]}
          />
          <Table title="Sales by day" head={["Day", "Orders", "Sales"]} rows={data.daily.map((r) => [r.day, Number(r.orders), money(r.sales)])} />
          <Table title="Best sellers" head={["Product", "Sold", "Sales"]} rows={data.products.map((r) => [`${r.name} (${r.size})`, Number(r.units), money(r.sales)])} />
          <Table title="Cities" head={["City", "Orders", "Sales"]} rows={data.cities.map((r) => [r.city, Number(r.orders), money(r.sales)])} />
          <Table title="Visitors by day" head={["Day", "Visitors"]} rows={data.visitors.map((r) => [r.day, Number(r.visitors)])} />
        </>
      )}
    </div>
  );
}
