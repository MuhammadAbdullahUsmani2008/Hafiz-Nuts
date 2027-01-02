"use client";

/**
 * HAFIZ NUTS - admin analytics: period picker, headline figures and graphs.
 */
import { useEffect, useRef, useState } from "react";

import { formatPkr } from "@/lib/catalog";
import { addDays, pkDay } from "@/lib/period";

import { CARD, FIELD, Loading, SECONDARY, useApi } from "./shared";

type Point = { key: string; sales: number; orders: number; visitors: number };
type Period = { from: string; to: string; series: Point[]; sales: number; orders: number; visitors: number };
type Num = number | string;
type Report = {
  bucket: "hour" | "day" | "month";
  current: Period;
  previous: Period;
  totals: { placed: Num; delivered: Num; delivered_sales: Num; cancelled: Num; refused: Num };
  products: { id: string; name: string; size: string; units: Num; sales: Num }[];
  cities: { city: string; orders: Num; sales: Num }[];
  live: { path: string; n: Num }[];
};

const LINE = "#7A451F";
const BEFORE = "#A89077";

const PRESETS = [
  { id: "today", label: "Today", range: (t: string) => [t, t] },
  { id: "yesterday", label: "Yesterday", range: (t: string) => [addDays(t, -1), addDays(t, -1)] },
  { id: "7", label: "Last 7 days", range: (t: string) => [addDays(t, -6), t] },
  { id: "30", label: "Last 30 days", range: (t: string) => [addDays(t, -29), t] },
  { id: "90", label: "Last 90 days", range: (t: string) => [addDays(t, -89), t] },
  { id: "365", label: "Last 12 months", range: (t: string) => [addDays(t, -364), t] },
] as const;

const day = (value: string, year = false) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
  });

function label(bucket: Report["bucket"], key: string): string {
  if (bucket === "hour") {
    const hour = Number(key);
    return `${hour % 12 || 12} ${hour < 12 ? "am" : "pm"}`;
  }
  if (bucket === "day") return day(key);
  return new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", year: "2-digit" });
}

const short = (value: number) =>
  value >= 1_000_000 ? `${+(value / 1_000_000).toFixed(1)}M` : value >= 1000 ? `${+(value / 1000).toFixed(1)}k` : String(value);

/** A round number at or above `max`, split in four whole steps. */
function ceiling(max: number): number {
  const step = Math.max(1, max / 4);
  const power = 10 ** Math.floor(Math.log10(step));
  const nice = [1, 2, 2.5, 5, 10].find((n) => n * power >= step && Number.isInteger(n * power))!;
  return nice * power * 4;
}

/* -------------------------------------------------------------------------- */
/* Line chart                                                                 */
/* -------------------------------------------------------------------------- */

function Chart({
  title,
  total,
  change,
  labels,
  now,
  before,
  beforeLabels,
  format,
  empty,
}: {
  title: string;
  total: string;
  change: number | null;
  labels: string[];
  now: number[];
  before: number[];
  beforeLabels: string[];
  format: (value: number) => string;
  empty?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [empty]);

  const height = 190;
  const left = 38;
  const bottom = 20;
  const top = 8;
  const count = labels.length;
  const drawn = now.length;
  const max = ceiling(Math.max(...now, ...before.slice(0, count), 0));
  const x = (i: number) => (count === 1 ? left : left + (i * (width - left - 6)) / (count - 1));
  const y = (value: number) => top + (1 - value / max) * (height - top - bottom);
  const path = (values: number[]) => values.slice(0, count).map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
  const every = Math.max(1, Math.ceil(count / Math.max(2, Math.floor((width - left) / 60))));

  const point = (clientX: number) => {
    const edge = box.current!.getBoundingClientRect().left;
    const step = (width - left - 6) / Math.max(1, count - 1);
    setAt(Math.max(0, Math.min(count - 1, Math.round((clientX - edge - left) / step))));
  };

  return (
    <figure className={`${CARD} min-w-0`}>
      <figcaption>
        <h3 className="text-xs font-semibold text-[#8C5228]">{title}</h3>
        <p className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl font-bold text-[#2A170D]">{total}</span>
          <Change value={change} />
        </p>
      </figcaption>
      {empty ? (
        <p className="py-10 text-center text-sm text-[#8C5228]">{empty}</p>
      ) : (
        <div
          ref={box}
          className="relative mt-2 touch-pan-y focus-visible:outline-2 focus-visible:outline-[#7A451F]"
          tabIndex={0}
          role="img"
          aria-label={`${title}: ${total}. Use the arrow keys to read each point.`}
          onPointerMove={(e) => point(e.clientX)}
          onPointerDown={(e) => point(e.clientX)}
          onPointerLeave={() => setAt(null)}
          onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            setAt((i) => Math.max(0, Math.min(count - 1, (i ?? -1) + (e.key === "ArrowRight" ? 1 : -1))));
          }}
        >
          <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
            {[0, 1, 2, 3, 4].map((n) => (
              <g key={n}>
                <line x1={left} x2={width} y1={y((max / 4) * n)} y2={y((max / 4) * n)} stroke="#EFE8D8" />
                <text x={left - 6} y={y((max / 4) * n) + 3} textAnchor="end" fontSize="10" fill="#8C5228">
                  {short((max / 4) * n)}
                </text>
              </g>
            ))}
            {labels.map((text, i) =>
              i % every === 0 ? (
                <text key={i} x={x(i)} y={height - 5} textAnchor={i === 0 ? "start" : x(i) > width - 24 ? "end" : "middle"} fontSize="10" fill="#8C5228">
                  {text}
                </text>
              ) : null,
            )}
            <path d={path(before)} fill="none" stroke={BEFORE} strokeWidth="2" strokeDasharray="4 4" />
            <path d={`${path(now)}L${x(drawn - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={LINE} opacity="0.1" />
            <path d={path(now)} fill="none" stroke={LINE} strokeWidth="2" strokeLinejoin="round" />
            {at !== null ? (
              <g>
                <line x1={x(at)} x2={x(at)} y1={top} y2={y(0)} stroke="#C9B99B" />
                {at < drawn ? <circle cx={x(at)} cy={y(now[at])} r="4.5" fill={LINE} stroke="#fff" strokeWidth="2" /> : null}
              </g>
            ) : null}
          </svg>
          {at !== null ? (
            <div
              aria-live="polite"
              className="pointer-events-none absolute top-0 z-10 rounded-lg border border-[#E8DFC8] bg-white px-2.5 py-1.5 text-xs whitespace-nowrap text-[#2A170D] shadow-md"
              style={x(at) > width / 2 ? { right: width - x(at) + 8 } : { left: x(at) + 8 }}
            >
              <p><strong>{at < drawn ? format(now[at]) : "Not yet"}</strong> · {labels[at]}</p>
              {beforeLabels[at] ? <p className="text-[#8C5228]">{format(before[at])} · {beforeLabels[at]}</p> : null}
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}

/** Up or down against the period before; nothing to compare with shows nothing. */
function Change({ value }: { value: number | null }) {
  if (value === null) return null;
  const rounded = Math.round(value);
  return (
    <span className={`text-xs font-bold ${rounded > 0 ? "text-[#1B4332]" : rounded < 0 ? "text-[#B42318]" : "text-[#8C5228]"}`}>
      {rounded > 0 ? "▲" : rounded < 0 ? "▼" : "•"} {Math.abs(rounded)}%
    </span>
  );
}

const change = (now: number, before: number) => (before ? ((now - before) / before) * 100 : null);

function Bars({ title, rows }: { title: string; rows: { id?: string; name: string; value: number; note: string }[] }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <div className={`${CARD} min-w-0`}>
      <h3 className="font-display text-base font-bold text-[#2A170D]">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-3 text-sm text-[#8C5228]">Nothing in this period.</p>
      ) : (
        <ul className="mt-2 space-y-2.5">
          {rows.map((row) => (
            <li key={row.id ?? row.name} className="text-sm text-[#2A170D]">
              <p className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{row.name}</span>
                <span className="shrink-0 font-semibold">{row.note}</span>
              </p>
              <div className="mt-1 h-2 rounded-r bg-[#7A451F]" style={{ width: `${(row.value / max) * 100}%` }} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export function Reports({ onSignedOut }: { onSignedOut: () => void }) {
  const [preset, setPreset] = useState("30");
  const [custom, setCustom] = useState(() => ({ from: addDays(pkDay(), -29), to: pkDay() }));
  const chosen = PRESETS.find((entry) => entry.id === preset);
  const [from, to] = chosen ? chosen.range(pkDay()) : [custom.from, custom.to];
  const { data, failed, reload } = useApi<Report>(`/api/admin/reports?from=${from}&to=${to}`, onSignedOut);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-[#5C4333]">
          Period
          <select className={`mt-1 ${FIELD}`} value={preset} onChange={(e) => setPreset(e.target.value)}>
            {PRESETS.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.label}</option>
            ))}
            <option value="custom">Custom dates</option>
          </select>
        </label>
        {chosen ? null : (["from", "to"] as const).map((end) => (
          <label key={end} className="text-xs font-semibold text-[#5C4333]">
            {end === "from" ? "From" : "To"}
            <input
              type="date"
              className={`mt-1 ${FIELD}`}
              value={custom[end]}
              max={pkDay()}
              onChange={(e) => e.target.value && setCustom({ ...custom, [end]: e.target.value })}
            />
          </label>
        ))}
        <button type="button" className={SECONDARY} onClick={() => void reload()}>
          Refresh
        </button>
      </div>

      {!data ? <Loading failed={failed} /> : <Figures data={data} />}
    </div>
  );
}

function Figures({ data }: { data: Report }) {
  const { current: now, previous: before, bucket, totals } = data;
  /* Today's series stops at this hour; the axis still runs the whole day. */
  const labels = now.series.map((p) => label(bucket, p.key));
  const beforeLabels = before.series.map((p) =>
    bucket === "hour" ? `${label(bucket, p.key)}, ${day(before.from)}` : label(bucket, p.key),
  );
  const average = (sales: number, orders: number) => (orders ? Math.round(sales / orders) : 0);
  const rate = (p: Period) => (p.visitors ? (p.orders / p.visitors) * 100 : 0);
  const line = (pick: (p: Point) => number) => ({ now: now.series.map(pick), before: before.series.map(pick), labels: bucket === "hour" ? before.series.map((p) => label(bucket, p.key)) : labels, beforeLabels });
  const range = (p: Period) => (p.from === p.to ? day(p.from, true) : `${day(p.from, true)} – ${day(p.to, true)}`);
  const live = data.live.reduce((sum, row) => sum + Number(row.n), 0);

  return (
    <>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5C4333]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-5 border-t-2" style={{ borderColor: LINE }} /> {range(now)}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: BEFORE }} /> compared with {range(before)}
        </span>
        <span className="font-semibold">{live} on the site now</span>
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <Chart title="Total sales" total={formatPkr(now.sales)} change={change(now.sales, before.sales)} format={formatPkr} {...line((p) => p.sales)} />
        <Chart title="Orders" total={String(now.orders)} change={change(now.orders, before.orders)} format={String} {...line((p) => p.orders)} />
        <Chart
          title="Average order value"
          total={formatPkr(average(now.sales, now.orders))}
          change={change(average(now.sales, now.orders), average(before.sales, before.orders))}
          format={formatPkr}
          {...line((p) => average(p.sales, p.orders))}
        />
        <Chart
          title="Daily visits (one per visitor per day)"
          total={String(now.visitors)}
          change={bucket === "hour" ? null : change(now.visitors, before.visitors)}
          format={String}
          empty={bucket === "hour" ? "Visits are counted per day. Pick a longer period for the graph." : undefined}
          {...line((p) => p.visitors)}
        />
      </div>

      <div className={`${CARD} grid grid-cols-2 gap-3 text-sm text-[#2A170D] sm:grid-cols-3`}>
        {[
          ["Orders per visit", `${rate(now).toFixed(1)}%`],
          ["Orders placed", Number(totals.placed)],
          ["Delivered", Number(totals.delivered)],
          ["Delivered sales", formatPkr(Number(totals.delivered_sales))],
          ["Cancelled", Number(totals.cancelled)],
          ["Refused", Number(totals.refused)],
        ].map(([name, value]) => (
          <p key={name}>
            <span className="block text-xs text-[#8C5228]">{name}</span>
            <strong>{value}</strong>
          </p>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Bars title="Best sellers" rows={data.products.map((r) => ({ id: r.id, name: `${r.name} (${r.size})`, value: Number(r.sales), note: `${formatPkr(Number(r.sales))} · ${r.units} sold` }))} />
        <Bars title="Sales by city" rows={data.cities.map((r) => ({ name: r.city, value: Number(r.sales), note: `${formatPkr(Number(r.sales))} · ${r.orders} orders` }))} />
        <Bars title="Pages being viewed now" rows={data.live.map((r) => ({ name: r.path, value: Number(r.n), note: String(r.n) }))} />
      </div>

      <details className={CARD}>
        <summary className="cursor-pointer text-sm font-bold text-[#2A170D]">Show the figures as a table</summary>
        <div className="mt-2 max-h-80 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-[#8C5228]">
                {["Period", "Sales", "Orders", ...(bucket === "hour" ? [] : ["Daily visits"])].map((head) => (
                  <th key={head} className="py-1 pr-3 font-semibold">{head}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {now.series.map((p, i) => (
                <tr key={p.key} className="border-t border-[#E8DFC8]/70">
                  <td className="py-1.5 pr-3">{labels[i]}</td>
                  <td className="py-1.5 pr-3">{formatPkr(p.sales)}</td>
                  <td className="py-1.5 pr-3">{p.orders}</td>
                  {bucket === "hour" ? null : <td className="py-1.5 pr-3">{p.visitors}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
