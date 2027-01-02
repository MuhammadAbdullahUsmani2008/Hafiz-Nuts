"use client";

/**
 * HAFIZ NUTS - admin screens for products, bundle offers and reviews.
 */
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { formatPkr } from "@/lib/catalog";

import { api, CARD, FIELD, Loading, PRIMARY, SignedOut, useApi } from "./shared";

type Row = {
  id: string;
  kind: "jar" | "bundle";
  line: string | null;
  name: string;
  size: string;
  price: number;
  description: string;
  image: string | null;
  stock: number | null;
  in_stock: number;
  featured: number;
  active: number;
  sort: number;
  unit_id: string | null;
  unit_count: number | null;
};

type Line = { id: string; name: string; intro: string };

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

async function sendPhoto(id: string, file: File) {
  const response = await fetch(`/api/admin/products/photo?id=${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: await shrink(file),
  });
  if (response.status === 401) throw new SignedOut();
  if (!response.ok) throw new Error("photo");
}

/** Runs a save, reloads, and reports how it went. */
function useSave(reload: () => Promise<void>, onSignedOut: () => void) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setMessage("");
    try {
      await work();
      await reload();
      /* So the shop pages and cart in this tab see the change too. */
      router.refresh();
      setMessage("Saved");
    } catch (error) {
      if (error instanceof SignedOut) onSignedOut();
      else if (error instanceof Error && error.message === "photo") {
        await reload();
        setMessage("Saved, but the photo did not upload. Add it again from the item below.");
      } else if (error instanceof Error && error.message === "name-taken") {
        setMessage("Not saved. Another product already has this name.");
      } else setMessage("Not saved. Check the values and try again.");
    }
    setBusy(false);
  };

  const status = (
    <p role="status" className="text-xs font-semibold text-[#7A451F] sm:col-span-2">
      {message}
    </p>
  );
  return { run, busy, status };
}

const LABEL = "text-xs font-semibold text-[#5C4333]";

function Input({
  label,
  wide,
  value,
  onChange,
  ...props
}: {
  label: string;
  wide?: boolean;
  value: string;
  onChange: (value: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <label className={`${LABEL} ${wide ? "sm:col-span-2" : ""}`}>
      {label}
      <input {...props} className={`mt-1 ${FIELD}`} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Area({ label, value, onChange, disabled }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <label className={`${LABEL} sm:col-span-2`}>
      {label}
      <textarea rows={3} dir="auto" className={`mt-1 ${FIELD}`} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} required />
    </label>
  );
}

function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm text-[#2A170D]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
      {label}
    </label>
  );
}

function Fold({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <details className={CARD}>
      <summary className="cursor-pointer text-sm font-bold text-[#2A170D]">{title}</summary>
      {children}
    </details>
  );
}

const FORM = "mt-3 grid gap-3 sm:grid-cols-2";
const HEADING = "pt-3 font-display text-lg font-bold text-[#2A170D]";
const NEW = "new";

/* -------------------------------------------------------------------------- */
/* Products and bundles                                                       */
/* -------------------------------------------------------------------------- */

type ScreenProps = { onSignedOut: () => void; canEdit: boolean };

export function Products({ onSignedOut, canEdit }: ScreenProps) {
  const { data, failed, reload } = useApi<{ products: Row[]; lines: Line[] }>("/api/admin/products", onSignedOut);
  if (!data) return <Loading failed={failed} />;

  const jars = data.products.filter((row) => row.kind === "jar");
  const shared = { jars, lines: data.lines, canEdit, reload, onSignedOut };
  const card = (row: Row) => <ItemCard key={`${row.id}-${row.stock}-${row.price}-${row.size}`} row={row} {...shared} />;

  return (
    <div className="space-y-3">
      {canEdit ? (
        <>
          <NewItem kind="jar" {...shared} />
          <NewItem kind="bundle" {...shared} />
        </>
      ) : (
        <p className="text-sm text-[#8C5228]">Only the owner can change products.</p>
      )}

      {data.lines.map((line) => (
        <section key={line.id} className="space-y-3">
          <h2 className={HEADING}>{line.name}</h2>
          {jars.filter((row) => row.line === line.id).map(card)}
          {canEdit ? <LineCard line={line} reload={reload} onSignedOut={onSignedOut} /> : null}
        </section>
      ))}

      <h2 className={HEADING}>Bundle offers</h2>
      {data.products.filter((row) => row.kind === "bundle").map(card)}
    </div>
  );
}

type Shared = {
  jars: Row[];
  lines: Line[];
  canEdit: boolean;
  reload: () => Promise<void>;
  onSignedOut: () => void;
};

/** "100g Jar - Range" options for choosing a bundle's jar. */
function JarSelect({ jars, lines, value, onChange, disabled }: { jars: Row[]; lines: Line[]; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <label className={LABEL}>
      Jar in the bundle
      <select className={`mt-1 ${FIELD}`} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} required>
        <option value="">Choose a jar</option>
        {jars.map((jar) => (
          <option key={jar.id} value={jar.id}>
            {lines.find((line) => line.id === jar.line)?.name} - {jar.size} ({formatPkr(jar.price)})
          </option>
        ))}
      </select>
    </label>
  );
}

/** What the same jars cost one at a time, so a bundle isn't priced above it. */
function Saving({ jars, unitId, count, price }: { jars: Row[]; unitId: string; count: string; price: string }) {
  const jar = jars.find((row) => row.id === unitId);
  if (!jar || !Number(count) || !Number(price)) return null;
  const saving = jar.price * Number(count) - Number(price);
  return (
    <p className={`text-xs font-semibold sm:col-span-2 ${saving > 0 ? "text-[#1B4332]" : "text-[#B42318]"}`}>
      Bought one at a time: {formatPkr(jar.price * Number(count))}.{" "}
      {saving > 0 ? `The customer saves ${formatPkr(saving)}.` : "This bundle is not cheaper than single jars."}
    </p>
  );
}

function NewItem({ kind, jars, lines, reload, onSignedOut }: Shared & { kind: "jar" | "bundle" }) {
  const empty = {
    lineId: "", newLine: "", intro: "", name: "", size: "", price: "", stock: "",
    description: "", unitId: "", unitCount: "", featured: false,
  };
  const [form, setForm] = useState(empty);
  const [photo, setPhoto] = useState<File | null>(null);
  const [round, setRound] = useState(0);
  const { run, busy, status } = useSave(reload, onSignedOut);
  const set = (key: keyof typeof empty) => (value: string | boolean) => setForm((old) => ({ ...old, [key]: value }));

  const add = () =>
    run(async () => {
      const { id } = await api<{ id: string }>("/api/admin/products", "POST", {
        kind,
        lineId: form.lineId === NEW ? "" : form.lineId,
        newLine: form.lineId === NEW ? form.newLine : "",
        intro: form.intro,
        /* A jar left unnamed is called by its range and size. */
        name:
          form.name.trim() ||
          `${form.lineId === NEW ? form.newLine.trim() : (lines.find((line) => line.id === form.lineId)?.name ?? "")} ${form.size.trim()}`,
        size: form.size,
        price: Number(form.price),
        stock: form.stock.trim() === "" ? null : Number(form.stock),
        description: form.description,
        unitId: form.unitId,
        unitCount: Number(form.unitCount),
        featured: form.featured,
        inStock: true,
        active: true,
      });
      /* The item exists now; clear first so a failed photo can't add it twice. */
      setForm(empty);
      setRound((n) => n + 1);
      if (photo) {
        setPhoto(null);
        await sendPhoto(id, photo).catch((error) => {
          throw error instanceof SignedOut ? error : new Error("photo");
        });
      }
    });

  return (
    <Fold title={kind === "jar" ? "+ Add a product" : "+ Add a bundle offer"}>
      <form className={FORM} onSubmit={(event) => { event.preventDefault(); void add(); }}>
        {kind === "jar" ? (
          <>
            <label className={LABEL}>
              Range (this is the product page title)
              <select className={`mt-1 ${FIELD}`} value={form.lineId} onChange={(e) => set("lineId")(e.target.value)} required>
                <option value="">Choose a range</option>
                {lines.map((line) => (
                  <option key={line.id} value={line.id}>{line.name}</option>
                ))}
                <option value={NEW}>New range…</option>
              </select>
            </label>
            <Input label="Size, e.g. 250g" value={form.size} onChange={set("size")} maxLength={30} required />
            {form.lineId === NEW ? (
              <>
                <Input label="New range name, e.g. Roasted Almonds" wide value={form.newLine} onChange={set("newLine")} maxLength={80} required />
                <Input label="One line about the range (optional)" wide value={form.intro} onChange={set("intro")} maxLength={255} />
              </>
            ) : null}
            <Input label="Name on the cart and orders (empty = range and size)" wide value={form.name} onChange={set("name")} maxLength={120} />
            <Input label="Price (PKR)" type="number" min={1} value={form.price} onChange={set("price")} required />
            <Input label="Stock count (empty = not counted)" type="number" min={0} value={form.stock} onChange={set("stock")} />
          </>
        ) : (
          <>
            <Input label="Bundle name, e.g. 6 × 100g Family Pack" wide value={form.name} onChange={set("name")} maxLength={120} required />
            <JarSelect jars={jars} lines={lines} value={form.unitId} onChange={set("unitId")} />
            <Input label="Number of jars" type="number" min={2} max={100} value={form.unitCount} onChange={set("unitCount")} required />
            <Input label="Bundle price (PKR)" wide type="number" min={1} value={form.price} onChange={set("price")} required />
            <Saving jars={jars} unitId={form.unitId} count={form.unitCount} price={form.price} />
          </>
        )}
        <Area label={kind === "jar" ? "Description" : "Short line under the name, e.g. 6 Jars of 100g each"} value={form.description} onChange={set("description")} />
        <label className={`${LABEL} sm:col-span-2`}>
          Photo (optional)
          <input key={round} type="file" accept="image/*" className="mt-1 block text-sm" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
        </label>
        {kind === "jar" ? <Check label="Show on the homepage" checked={form.featured} onChange={set("featured")} /> : null}
        <button type="submit" disabled={busy} className={`${PRIMARY} sm:col-span-2`}>
          {kind === "jar" ? "Add product" : "Add bundle"}
        </button>
        {status}
      </form>
    </Fold>
  );
}

function ItemCard({ row, jars, lines, canEdit, reload, onSignedOut }: Shared & { row: Row }) {
  const [form, setForm] = useState({
    name: row.name,
    size: row.size,
    description: row.description,
    price: String(row.price),
    stock: row.stock === null ? "" : String(row.stock),
    sort: String(row.sort),
    unitId: row.unit_id ?? "",
    unitCount: String(row.unit_count ?? ""),
    lineId: row.line ?? "",
    inStock: Boolean(row.in_stock),
    featured: Boolean(row.featured),
    active: Boolean(row.active),
  });
  const { run, busy, status } = useSave(reload, onSignedOut);
  const set = (key: keyof typeof form) => (value: string | boolean) => setForm((old) => ({ ...old, [key]: value }));
  const bundle = row.kind === "bundle";

  const save = () =>
    run(() =>
      api("/api/admin/products", "PATCH", {
        id: row.id,
        name: form.name,
        size: form.size,
        description: form.description,
        price: Number(form.price),
        stock:
          form.stock === (row.stock === null ? "" : String(row.stock))
            ? undefined
            : form.stock.trim() === ""
              ? null
              : Number(form.stock),
        sort: Number(form.sort),
        unitId: form.unitId,
        unitCount: Number(form.unitCount),
        moveTo: form.lineId,
        inStock: form.inStock,
        featured: form.featured,
        active: form.active,
      }),
    );

  return (
    <Fold
      title={
        <>
          {row.name} ({row.size}) · {formatPkr(row.price)}
          {row.stock === null ? "" : ` · ${row.stock} in stock`}
          {row.in_stock ? "" : " · marked out of stock"}
          {row.active ? "" : " · hidden"}
        </>
      }
    >
      <form className={FORM} onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <Input label="Name" wide value={form.name} onChange={set("name")} maxLength={120} disabled={!canEdit} required />
        {bundle ? (
          <>
            <JarSelect jars={jars} lines={lines} value={form.unitId} onChange={set("unitId")} disabled={!canEdit} />
            <Input label="Number of jars" type="number" min={2} max={100} value={form.unitCount} onChange={set("unitCount")} disabled={!canEdit} required />
          </>
        ) : (
          <>
            <label className={`${LABEL} sm:col-span-2`}>
              Range (this is the product page title)
              <select className={`mt-1 ${FIELD}`} value={form.lineId} onChange={(e) => set("lineId")(e.target.value)} disabled={!canEdit} required>
                {lines.map((line) => (
                  <option key={line.id} value={line.id}>{line.name}</option>
                ))}
              </select>
            </label>
            <Input label="Size" value={form.size} onChange={set("size")} maxLength={30} disabled={!canEdit} required />
            <Input label="Stock count (empty = not counted)" type="number" min={0} value={form.stock} onChange={set("stock")} disabled={!canEdit} />
          </>
        )}
        <Input label="Price (PKR)" type="number" min={1} value={form.price} onChange={set("price")} disabled={!canEdit} required />
        <Input label="Position (smaller shows first)" type="number" min={0} value={form.sort} onChange={set("sort")} disabled={!canEdit} required />
        {bundle ? <Saving jars={jars} unitId={form.unitId} count={form.unitCount} price={form.price} /> : null}
        <Area label={bundle ? "Short line under the name" : "Description"} value={form.description} onChange={set("description")} disabled={!canEdit} />
        <Check label="Available to buy" checked={form.inStock} onChange={set("inStock")} disabled={!canEdit} />
        <Check label="Shown on the site" checked={form.active} onChange={set("active")} disabled={!canEdit} />
        {bundle ? null : <Check label="Show on the homepage" checked={form.featured} onChange={set("featured")} disabled={!canEdit} />}
        {canEdit ? (
          <>
            <label className={`${LABEL} sm:col-span-2`}>
              New main photo {row.image ? "(replaces the uploaded one)" : ""}
              <input
                type="file"
                accept="image/*"
                className="mt-1 block text-sm"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void run(() => sendPhoto(row.id, file));
                }}
              />
            </label>
            <button type="submit" disabled={busy} className={`${PRIMARY} sm:col-span-2`}>
              Save changes
            </button>
          </>
        ) : null}
        {status}
      </form>
    </Fold>
  );
}

function LineCard({ line, reload, onSignedOut }: { line: Line; reload: () => Promise<void>; onSignedOut: () => void }) {
  const [name, setName] = useState(line.name);
  const [intro, setIntro] = useState(line.intro);
  const { run, busy, status } = useSave(reload, onSignedOut);

  return (
    <Fold title={`Edit the "${line.name}" range name`}>
      <form
        className={FORM}
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => api("/api/admin/products", "PATCH", { lineId: line.id, name, intro }));
        }}
      >
        <Input label="Range name (product page title)" wide value={name} onChange={setName} maxLength={80} required />
        <Input label="One line about the range" wide value={intro} onChange={setIntro} maxLength={255} />
        <button type="submit" disabled={busy} className={`${PRIMARY} sm:col-span-2`}>
          Save range
        </button>
        {status}
      </form>
    </Fold>
  );
}

/* -------------------------------------------------------------------------- */
/* Reviews                                                                    */
/* -------------------------------------------------------------------------- */

type ReviewRow = {
  id: number;
  quote: string;
  name: string;
  city: string;
  rating: number;
  active: number;
  sort: number;
};

export function Reviews({ onSignedOut, canEdit }: ScreenProps) {
  const { data, failed, reload } = useApi<{ reviews: ReviewRow[] }>("/api/admin/reviews", onSignedOut);
  if (!data) return <Loading failed={failed} />;
  const shared = { canEdit, reload, onSignedOut };

  return (
    <div className="space-y-3">
      <p className="text-sm text-[#8C5228]">
        {canEdit ? "Add only reviews customers really gave, in their own words." : "Only the owner can change reviews."}
      </p>
      {canEdit ? <ReviewCard key={`new-${data.reviews.length}`} row={null} {...shared} /> : null}
      {data.reviews.map((row) => (
        <ReviewCard key={row.id} row={row} {...shared} />
      ))}
    </div>
  );
}

function ReviewCard({ row, canEdit, reload, onSignedOut }: ScreenProps & { row: ReviewRow | null; reload: () => Promise<void> }) {
  const [form, setForm] = useState({
    quote: row?.quote ?? "",
    name: row?.name ?? "",
    city: row?.city ?? "",
    rating: String(row?.rating ?? 5),
    sort: String(row?.sort ?? 0),
    active: row ? Boolean(row.active) : true,
  });
  const { run, busy, status } = useSave(reload, onSignedOut);
  const set = (key: keyof typeof form) => (value: string | boolean) => setForm((old) => ({ ...old, [key]: value }));

  const save = () =>
    run(() =>
      api("/api/admin/reviews", row ? "PATCH" : "POST", {
        ...form,
        id: row?.id,
        rating: Number(form.rating),
        sort: Number(form.sort),
      }),
    );

  return (
    <Fold title={row ? `${row.name}${row.city ? `, ${row.city}` : ""} · ${row.rating}/5${row.active ? "" : " · hidden"}` : "+ Add a review"}>
      <form className={FORM} onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <Area label="Review" value={form.quote} onChange={set("quote")} disabled={!canEdit} />
        <Input label="Customer name" value={form.name} onChange={set("name")} maxLength={80} disabled={!canEdit} required />
        <Input label="City" value={form.city} onChange={set("city")} maxLength={60} disabled={!canEdit} />
        <Input label="Stars (1 to 5)" type="number" min={1} max={5} value={form.rating} onChange={set("rating")} disabled={!canEdit} required />
        {row ? <Input label="Position (smaller shows first)" type="number" min={0} value={form.sort} onChange={set("sort")} disabled={!canEdit} required /> : null}
        <Check label="Shown on the site" checked={form.active} onChange={set("active")} disabled={!canEdit} />
        {canEdit ? (
          <button type="submit" disabled={busy} className={`${PRIMARY} sm:col-span-2`}>
            {row ? "Save changes" : "Add review"}
          </button>
        ) : null}
        {status}
      </form>
    </Fold>
  );
}
