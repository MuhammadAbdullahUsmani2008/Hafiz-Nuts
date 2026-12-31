/**
 * HAFIZ NUTS - orders in the database (server only).
 *
 * Prices and totals are always worked out here from the products table. The
 * browser sends ids and quantities, never prices.
 */
import { randomBytes } from "node:crypto";

import { DELIVERY_FEE_PKR } from "@/lib/catalog";
import type { ProductRow } from "@/lib/catalogStore";
import { errorCode, rows, transaction, type Param, type Tx } from "@/lib/db";
import {
  STATUS_LABEL,
  STATUS_MOVES,
  PAYMENT_STATUS_LABEL,
  type OrderDetail,
  type OrderStatus,
  type OrderSummary,
  type PaymentMethod,
  type PaymentStatus,
} from "@/lib/orderTypes";

/** New numbers start well above the ones already used in the old order sheet. */
const ORDER_NUMBER_BASE = 10000;

const MAX_ORDERS_PER_PHONE_HOUR = 5;
const MAX_ORDERS_PER_IP_HOUR = 20;

export type OrderErrorCode =
  | "empty"
  | "unavailable"
  | "sold-out"
  | "price-changed"
  | "duplicate-txn"
  | "too-many";

export class OrderError extends Error {
  constructor(
    readonly code: OrderErrorCode,
    readonly detail: string = "",
  ) {
    super(code);
  }
}

export type NewOrder = {
  idemKey: string;
  name: string;
  /** Already normalized with `normalizePhone`. */
  phone: string;
  email: string;
  city: string;
  address: string;
  notes: string;
  paymentMethod: PaymentMethod;
  txnId: string;
  /** The total the customer saw on screen. */
  expectedTotal: number;
  items: readonly { id: string; quantity: number }[];
  ipHash: string;
};

export type CreatedOrder = { token: string; orderNo: string; isNew: boolean };

async function existing(tx: Tx, idemKey: string): Promise<CreatedOrder | null> {
  const [row] = await tx.rows<{ token: string; order_no: string }>(
    "SELECT token, order_no FROM orders WHERE idem_key = ?",
    [idemKey],
  );
  return row ? { token: row.token, orderNo: row.order_no, isNew: false } : null;
}

function addEvent(tx: Tx, orderId: number, actor: string, action: string) {
  return tx.run(
    "INSERT INTO order_events (order_id, actor, action, created_at) VALUES (?, ?, ?, ?)",
    [orderId, actor, action.slice(0, 255), new Date()],
  );
}

async function insertOrder(tx: Tx, order: NewOrder): Promise<CreatedOrder> {
  const found = await existing(tx, order.idemKey);
  if (found) return found;

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const [recent] = await tx.rows<{ by_phone: number; by_ip: number }>(
    `SELECT COALESCE(SUM(phone = ?), 0) AS by_phone, COALESCE(SUM(ip_hash = ?), 0) AS by_ip
       FROM orders WHERE created_at > ?`,
    [order.phone, order.ipHash, hourAgo],
  );
  if (
    Number(recent.by_phone) >= MAX_ORDERS_PER_PHONE_HOUR ||
    Number(recent.by_ip) >= MAX_ORDERS_PER_IP_HOUR
  ) {
    throw new OrderError("too-many");
  }

  /* Lock every product and jar this order touches, so stock can't go negative. */
  const wanted = order.items.map((item) => item.id);
  if (wanted.length === 0) throw new OrderError("empty");
  const lock = (ids: string[]) =>
    tx.rows<ProductRow>(
      `SELECT * FROM products WHERE id IN (${ids.map(() => "?").join(",")}) ORDER BY id FOR UPDATE`,
      ids,
    );
  const products = new Map((await lock(wanted)).map((row) => [row.id, row]));
  const unitIds = [...products.values()]
    .map((row) => row.unit_id)
    .filter((id): id is string => Boolean(id) && !products.has(id as string));
  if (unitIds.length > 0) {
    for (const row of await lock(unitIds)) products.set(row.id, row);
  }

  let subtotal = 0;
  const needed = new Map<string, number>();
  const lines: Param[][] = [];

  for (const item of order.items) {
    const product = products.get(item.id);
    if (!product || !product.active) throw new OrderError("unavailable");
    if (!product.in_stock) throw new OrderError("sold-out", product.name);

    const stockId = product.kind === "bundle" ? product.unit_id : product.id;
    const stockRow = stockId ? products.get(stockId) : undefined;
    const tracked = stockRow !== undefined && stockRow.stock !== null;
    const stockQty = item.quantity * (product.kind === "bundle" ? (product.unit_count ?? 1) : 1);

    if (tracked) {
      const total = (needed.get(stockRow.id) ?? 0) + stockQty;
      if (total > (stockRow.stock as number)) throw new OrderError("sold-out", product.name);
      needed.set(stockRow.id, total);
    }

    subtotal += product.price * item.quantity;
    lines.push([
      product.id,
      product.name,
      product.size,
      product.price,
      item.quantity,
      tracked ? stockRow.id : null,
      tracked ? stockQty : 0,
    ]);
  }

  const total = subtotal + DELIVERY_FEE_PKR;
  if (total !== order.expectedTotal) throw new OrderError("price-changed");

  if (order.txnId) {
    const [used] = await tx.rows("SELECT id FROM orders WHERE txn_id = ?", [order.txnId]);
    if (used) throw new OrderError("duplicate-txn");
  }

  const now = new Date();
  await tx.run(
    `INSERT INTO customers (phone, name, email, city, address, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), city = VALUES(city),
       address = VALUES(address), email = IF(VALUES(email) = '', email, VALUES(email))`,
    [order.phone, order.name, order.email, order.city, order.address, now],
  );
  const [customer] = await tx.rows<{ id: number }>("SELECT id FROM customers WHERE phone = ?", [
    order.phone,
  ]);

  const token = randomBytes(16).toString("hex");
  const { insertId } = await tx.run(
    `INSERT INTO orders
      (token, idem_key, customer_id, name, phone, email, city, address, notes,
       payment_method, payment_status, txn_id, status, subtotal, delivery_fee, total,
       ip_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?)`,
    [
      token,
      order.idemKey,
      customer.id,
      order.name,
      order.phone,
      order.email,
      order.city,
      order.address,
      order.notes,
      order.paymentMethod,
      order.paymentMethod === "easypaisa" ? "checking" : "unpaid",
      order.txnId || null,
      subtotal,
      DELIVERY_FEE_PKR,
      total,
      order.ipHash,
      now,
      now,
    ],
  );

  const orderNo = `HN-${ORDER_NUMBER_BASE + insertId}`;
  await tx.run("UPDATE orders SET order_no = ? WHERE id = ?", [orderNo, insertId]);

  for (const line of lines) {
    await tx.run(
      `INSERT INTO order_items
        (order_id, product_id, name, size, unit_price, quantity, stock_id, stock_qty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [insertId, ...line],
    );
  }
  for (const [id, quantity] of needed) {
    await tx.run("UPDATE products SET stock = stock - ? WHERE id = ?", [quantity, id]);
  }
  await addEvent(tx, insertId, "Customer", "Order placed on the website");

  return { token, orderNo, isNew: true };
}

export async function createOrder(order: NewOrder): Promise<CreatedOrder> {
  try {
    return await transaction((tx) => insertOrder(tx, order));
  } catch (error) {
    /* A double tap: the other request saved it first. */
    if (errorCode(error) === "ER_DUP_ENTRY") {
      const found = await transaction((tx) => existing(tx, order.idemKey));
      if (found) return found;
      throw new OrderError("duplicate-txn");
    }
    throw error;
  }
}

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

type OrderRow = {
  id: number;
  order_no: string;
  token: string;
  customer_id: number;
  name: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  notes: string;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  txn_id: string | null;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  total: number;
  created_at: Date;
};

function summary(row: OrderRow): OrderSummary {
  return {
    id: row.id,
    orderNo: row.order_no,
    createdAt: row.created_at.toISOString(),
    name: row.name,
    phone: row.phone,
    city: row.city,
    total: row.total,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    txnId: row.txn_id ?? "",
  };
}

async function detail(row: OrderRow): Promise<OrderDetail> {
  const items = await rows<{
    product_id: string;
    name: string;
    size: string;
    unit_price: number;
    quantity: number;
  }>("SELECT * FROM order_items WHERE order_id = ? ORDER BY id", [row.id]);
  const events = await rows<{ created_at: Date; actor: string; action: string }>(
    "SELECT * FROM order_events WHERE order_id = ? ORDER BY id",
    [row.id],
  );

  return {
    ...summary(row),
    token: row.token,
    email: row.email,
    address: row.address,
    notes: row.notes,
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    customerId: row.customer_id,
    items: items.map((item) => ({
      productId: item.product_id,
      name: item.name,
      size: item.size,
      unitPrice: item.unit_price,
      quantity: item.quantity,
    })),
    events: events.map((event) => ({
      at: event.created_at.toISOString(),
      actor: event.actor,
      action: event.action,
    })),
  };
}

export async function getOrderByToken(token: string): Promise<OrderDetail | null> {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  const [row] = await rows<OrderRow>("SELECT * FROM orders WHERE token = ?", [token]);
  return row ? detail(row) : null;
}

export async function getOrder(id: number): Promise<OrderDetail | null> {
  const [row] = await rows<OrderRow>("SELECT * FROM orders WHERE id = ?", [id]);
  return row ? detail(row) : null;
}

export type OrderFilter = {
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  search?: string;
};

export async function listOrders(filter: OrderFilter, limit = 100): Promise<OrderSummary[]> {
  const where: string[] = [];
  const params: Param[] = [];

  if (filter.status) {
    where.push("status = ?");
    params.push(filter.status);
  }
  if (filter.paymentStatus) {
    where.push("payment_status = ?", "status NOT IN ('cancelled','returned')");
    params.push(filter.paymentStatus);
  }
  if (filter.search) {
    const like = `%${filter.search.replace(/[\\%_]/g, "\\$&")}%`;
    const digits = filter.search.replace(/\D/g, "").replace(/^0/, "");
    where.push(
      `(order_no LIKE ? OR name LIKE ? OR city LIKE ? OR txn_id LIKE ?${digits.length >= 4 ? " OR phone LIKE ?" : ""})`,
    );
    params.push(like, like, like, like);
    if (digits.length >= 4) params.push(`%${digits}%`);
  }

  const result = await rows<OrderRow>(
    `SELECT * FROM orders ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY id DESC LIMIT ?`,
    [...params, limit],
  );
  return result.map(summary);
}

export type Overview = {
  newOrders: number;
  paymentsToCheck: number;
  salesToday: number;
  ordersToday: number;
  deliveredThisMonth: number;
  visitorsNow: number;
  lowStock: { name: string; stock: number }[];
  queue: OrderSummary[];
};

/** Midnight in Pakistan (UTC+5, no daylight saving), as a UTC instant. */
function pakistanStart(unit: "day" | "month"): Date {
  const local = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const start = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    unit === "day" ? local.getUTCDate() : 1,
  );
  return new Date(start - 5 * 60 * 60 * 1000);
}

export async function overview(): Promise<Overview> {
  const [counts] = await rows<{ new_orders: number; checking: number }>(
    `SELECT COALESCE(SUM(status = 'new'), 0) AS new_orders,
            COALESCE(SUM(payment_status = 'checking' AND status NOT IN ('cancelled','returned')), 0) AS checking
       FROM orders`,
  );
  const [today] = await rows<{ n: number; sales: number }>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS sales FROM orders
      WHERE created_at >= ? AND status NOT IN ('cancelled','returned')`,
    [pakistanStart("day")],
  );
  const [delivered] = await rows<{ sales: number }>(
    `SELECT COALESCE(SUM(total), 0) AS sales FROM orders
      WHERE created_at >= ? AND status = 'delivered'`,
    [pakistanStart("month")],
  );
  const lowStock = await rows<{ name: string; stock: number }>(
    "SELECT name, stock FROM products WHERE active = 1 AND stock IS NOT NULL AND stock <= 5 ORDER BY stock",
  );
  const queue = await rows<OrderRow>(
    "SELECT * FROM orders WHERE status IN ('new','confirmed','packed') ORDER BY id LIMIT 50",
  );

  const [live] = await rows<{ n: number }>(
    "SELECT COUNT(*) AS n FROM visits WHERE seen_at >= ?",
    [new Date(Date.now() - 70_000)],
  );

  return {
    visitorsNow: Number(live.n),
    newOrders: Number(counts.new_orders),
    paymentsToCheck: Number(counts.checking),
    salesToday: Number(today.sales),
    ordersToday: Number(today.n),
    deliveredThisMonth: Number(delivered.sales),
    lowStock,
    queue: queue.map(summary),
  };
}

/* -------------------------------------------------------------------------- */
/* Changing                                                                   */
/* -------------------------------------------------------------------------- */

export type OrderChange = {
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  note?: string;
};

/** Returns false when the order is missing or the move isn't allowed. */
export async function changeOrder(
  id: number,
  change: OrderChange,
  actor: string,
): Promise<boolean> {
  return transaction(async (tx) => {
    const [order] = await tx.rows<OrderRow>("SELECT * FROM orders WHERE id = ? FOR UPDATE", [id]);
    if (!order) return false;

    let payment = change.paymentStatus ?? order.payment_status;

    if (change.status && change.status !== order.status) {
      if (!STATUS_MOVES[order.status].includes(change.status)) return false;

      /* Cancelled and refused parcels put their jars back on the shelf. */
      if (change.status === "cancelled" || change.status === "returned") {
        const items = await tx.rows<{ stock_id: string; stock_qty: number }>(
          "SELECT stock_id, stock_qty FROM order_items WHERE order_id = ? AND stock_id IS NOT NULL",
          [id],
        );
        for (const item of items) {
          await tx.run("UPDATE products SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL", [
            item.stock_qty,
            item.stock_id,
          ]);
        }
      }

      /* Cash on Delivery is collected when the parcel is delivered. */
      if (order.payment_method === "cod" && !change.paymentStatus) {
        if (change.status === "delivered") payment = "paid";
        else if (order.status === "delivered") payment = "unpaid";
      }

      await tx.run("UPDATE orders SET status = ? WHERE id = ?", [change.status, id]);
      await addEvent(tx, id, actor, `Status: ${STATUS_LABEL[change.status]}`);
    }

    if (payment !== order.payment_status) {
      await tx.run("UPDATE orders SET payment_status = ? WHERE id = ?", [payment, id]);
      await addEvent(tx, id, actor, `Payment: ${PAYMENT_STATUS_LABEL[payment]}`);
    }

    if (change.note) await addEvent(tx, id, actor, `Note: ${change.note}`);

    await tx.run("UPDATE orders SET updated_at = ? WHERE id = ?", [new Date(), id]);
    return true;
  });
}
