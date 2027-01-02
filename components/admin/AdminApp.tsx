"use client";

/**
 * HAFIZ NUTS - the admin: sign-in and its sections.
 */
import { useCallback, useEffect, useState } from "react";
import { LogOut, RefreshCw } from "lucide-react";

import { formatPkr } from "@/lib/catalog";
import {
  ORDER_STATUSES,
  STATUS_LABEL,
  type OrderSummary,
} from "@/lib/orderTypes";

import OrderView from "./OrderView";
import { Products, Reviews } from "./Catalog";
import { Reports } from "./Reports";
import { Customers } from "./Store";
import {
  api,
  CARD,
  FIELD,
  Loading,
  OrderList,
  PRIMARY,
  SECONDARY,
  SignedOut,
  useApi,
} from "./shared";

type Admin = { name: string; role: "owner" | "staff" };

type Overview = {
  admin: Admin;
  newOrders: number;
  paymentsToCheck: number;
  salesToday: number;
  ordersToday: number;
  deliveredThisMonth: number;
  visitorsNow: number;
  lowStock: { name: string; stock: number }[];
  queue: OrderSummary[];
};

type ScreenProps = { onOpen: (id: number) => void; onSignedOut: () => void };

export default function AdminApp() {
  const [state, setState] = useState<"checking" | "in" | "out">("checking");
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [tab, setTab] = useState("Today");
  const [openId, setOpenId] = useState<number | null>(null);

  const onSignedOut = useCallback(() => {
    setState("out");
    setOpenId(null);
    setTab("Today");
  }, []);

  const check = useCallback(async () => {
    try {
      const data = await api<Overview>("/api/admin/overview");
      setAdmin(data.admin);
      setState("in");
    } catch {
      setState("out");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- session check on mount
    void check();
  }, [check]);

  if (state === "checking") return <Loading />;
  if (state === "out") return <SignIn onSignedIn={check} />;

  const tabs = [
    "Today",
    "Orders",
    "Payments",
    "Customers",
    "Products",
    "Reviews",
    "Reports",
    ...(admin?.role === "owner" ? ["Staff"] : []),
  ];
  const screen: ScreenProps = { onOpen: setOpenId, onSignedOut };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Admin sections" className="flex flex-wrap gap-2">
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              aria-current={tab === name ? "page" : undefined}
              className={tab === name ? PRIMARY : SECONDARY}
              onClick={() => {
                setTab(name);
                setOpenId(null);
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className={SECONDARY}
          onClick={async () => {
            await fetch("/api/admin/login", { method: "DELETE" });
            onSignedOut();
          }}
        >
          <LogOut className="h-4 w-4" aria-hidden /> Sign out {admin?.name}
        </button>
      </div>

      {openId !== null ? (
        <OrderView id={openId} onBack={() => setOpenId(null)} onSignedOut={onSignedOut} />
      ) : tab === "Today" ? (
        <Today {...screen} />
      ) : tab === "Orders" ? (
        <Orders {...screen} />
      ) : tab === "Payments" ? (
        <Payments {...screen} />
      ) : tab === "Customers" ? (
        <Customers onSignedOut={onSignedOut} />
      ) : tab === "Products" ? (
        <Products onSignedOut={onSignedOut} canEdit={admin?.role === "owner"} />
      ) : tab === "Reviews" ? (
        <Reviews onSignedOut={onSignedOut} canEdit={admin?.role === "owner"} />
      ) : tab === "Reports" ? (
        <Reports onSignedOut={onSignedOut} />
      ) : (
        <Staff onSignedOut={onSignedOut} />
      )}
    </div>
  );
}

function SignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [username, setUsername] = useState("owner");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (response.ok) {
        await onSignedIn();
      } else {
        const { error: reason } = (await response.json()) as { error?: string };
        setError(
          reason === "locked"
            ? "Too many wrong attempts. Please wait 15 minutes."
            : reason === "not-configured"
              ? "The admin is not set up yet: the database or ADMIN_PASSWORD is missing."
              : reason === "database"
                ? "The database could not be reached."
                : "Wrong username or password.",
        );
      }
    } catch {
      setError("Could not reach the server.");
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className={`${CARD} mx-auto max-w-sm space-y-3`}>
      <h1 className="font-display text-xl font-bold text-[#2A170D]">Admin</h1>
      <label className="block text-xs font-semibold text-[#5C4333]">
        Username
        <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" className={`mt-1 ${FIELD}`} />
      </label>
      <label className="block text-xs font-semibold text-[#5C4333]">
        Password
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" className={`mt-1 ${FIELD}`} />
      </label>
      {error ? (
        <p role="alert" className="text-xs font-semibold text-[#B42318]">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy || !password} className={`w-full ${PRIMARY}`}>
        Sign in
      </button>
    </form>
  );
}

function Today({ onOpen, onSignedOut }: ScreenProps) {
  const { data, failed, reload } = useApi<Overview>("/api/admin/overview", onSignedOut);
  if (!data) return <Loading failed={failed} />;

  const tiles = [
    ["New orders", String(data.newOrders), "to confirm"],
    ["Payments", String(data.paymentsToCheck), "to check"],
    ["Sales today", formatPkr(data.salesToday), `${data.ordersToday} orders placed`],
    ["Delivered", formatPkr(data.deliveredThisMonth), "this month"],
    ["Visitors now", String(data.visitorsNow), "on the site"],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([title, value, hint]) => (
          <div key={title} className={CARD}>
            <p className="text-xs font-semibold text-[#8C5228]">{title}</p>
            <p className="mt-1 text-xl font-bold text-[#2A170D]">{value}</p>
            <p className="text-xs text-[#8C5228]">{hint}</p>
          </div>
        ))}
      </div>

      {data.lowStock.length > 0 ? (
        <p className={`${CARD} text-sm font-semibold text-[#92400E]`}>
          Low stock: {data.lowStock.map((item) => `${item.name} (${item.stock})`).join(", ")}
        </p>
      ) : null}

      <div className={CARD}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#2A170D]">Orders to act on</h2>
          <button type="button" className={SECONDARY} onClick={() => void reload()}>
            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
          </button>
        </div>
        <OrderList orders={data.queue} onOpen={onOpen} empty="Nothing waiting. New orders appear here." />
      </div>
    </div>
  );
}

function Orders({ onOpen, onSignedOut }: ScreenProps) {
  const [status, setStatus] = useState("");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const { data, failed } = useApi<{ orders: OrderSummary[] }>(
    `/api/admin/orders?${new URLSearchParams({ status, q: search })}`,
    onSignedOut,
  );

  return (
    <div className={`${CARD} space-y-3`}>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(typed);
        }}
      >
        <input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Order number, name, phone or city" aria-label="Search orders" className={`${FIELD} flex-1`} />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status" className={`${FIELD} !w-auto`}>
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((value) => (
            <option key={value} value={value}>
              {STATUS_LABEL[value]}
            </option>
          ))}
        </select>
        <button type="submit" className={PRIMARY}>
          Search
        </button>
      </form>
      {data ? (
        <OrderList orders={data.orders} onOpen={onOpen} empty="No orders found." />
      ) : (
        <Loading failed={failed} />
      )}
    </div>
  );
}

function Payments({ onOpen, onSignedOut }: ScreenProps) {
  const { data, failed } = useApi<{ orders: OrderSummary[] }>(
    "/api/admin/orders?payment=checking",
    onSignedOut,
  );

  return (
    <div className={CARD}>
      <h2 className="font-display text-lg font-bold text-[#2A170D]">Transfers to check</h2>
      <p className="text-xs text-[#8C5228]">
        Match each transaction ID in your EasyPaisa app, then open the order and mark the payment received.
      </p>
      {data ? (
        <ul className="divide-y divide-[#E8DFC8]/70">
          {data.orders.map((order) => (
            <li key={order.id}>
              <OrderList orders={[order]} onOpen={onOpen} empty="" />
              <p className="pb-2 text-xs font-semibold text-[#2A170D]">Transaction ID: {order.txnId}</p>
            </li>
          ))}
          {data.orders.length === 0 ? (
            <li className="py-8 text-center text-sm text-[#8C5228]">No transfers waiting.</li>
          ) : null}
        </ul>
      ) : (
        <Loading failed={failed} />
      )}
    </div>
  );
}

type StaffRow = { id: number; username: string; name: string; active: number };

function Staff({ onSignedOut }: { onSignedOut: () => void }) {
  const { data, failed, reload } = useApi<{ staff: StaffRow[] }>("/api/admin/staff", onSignedOut);
  const [form, setForm] = useState({ name: "", username: "", password: "" });
  const [message, setMessage] = useState("");

  const send = async (method: "POST" | "PATCH", body: unknown) => {
    setMessage("");
    try {
      await api("/api/admin/staff", method, body);
      if (method === "POST") setForm({ name: "", username: "", password: "" });
      await reload();
    } catch (error) {
      if (error instanceof SignedOut) return onSignedOut();
      const reason = error instanceof Error ? error.message : "";
      setMessage(
        reason === "taken"
          ? "That username is already used."
          : reason === "short-password"
            ? "The password needs at least 10 characters."
            : reason === "bad-username"
              ? "Enter a name, and a username of 3 to 30 small letters or numbers."
              : "Not saved. Please try again.",
      );
    }
  };

  return (
    <div className={`${CARD} space-y-4`}>
      <h2 className="font-display text-lg font-bold text-[#2A170D]">Staff logins</h2>
      {data ? (
        <ul className="divide-y divide-[#E8DFC8]/70 text-sm">
          {data.staff.map((person) => (
            <li key={person.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                <strong>{person.name}</strong> ({person.username}){person.active ? "" : " - turned off"}
              </span>
              <button type="button" className={SECONDARY} onClick={() => void send("PATCH", { id: person.id, active: !person.active })}>
                {person.active ? "Turn off" : "Turn on"}
              </button>
            </li>
          ))}
          {data.staff.length === 0 ? <li className="py-2 text-[#8C5228]">No staff yet.</li> : null}
        </ul>
      ) : (
        <Loading failed={failed} />
      )}

      <form
        className="grid gap-2 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send("POST", form);
        }}
      >
        <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Full name" aria-label="Full name" className={FIELD} />
        <input value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} placeholder="Username" aria-label="Username" autoComplete="off" className={FIELD} />
        <input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Password (10+ characters)" aria-label="Password" autoComplete="new-password" className={FIELD} />
        <button type="submit" className={`${PRIMARY} sm:col-span-3`}>
          Add staff login
        </button>
      </form>
      {message ? (
        <p role="alert" className="text-xs font-semibold text-[#B42318]">
          {message}
        </p>
      ) : null}
    </div>
  );
}
