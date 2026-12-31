/**
 * HAFIZ NUTS - order vocabulary shared by the server and the browser.
 */

export const ORDER_STATUSES = [
  "new",
  "confirmed",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Refused",
};

/** The normal next steps, plus one step back to undo a mistake. */
export const STATUS_MOVES: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["packed", "cancelled", "new"],
  packed: ["shipped", "cancelled", "confirmed"],
  shipped: ["delivered", "returned", "packed"],
  delivered: ["returned", "shipped"],
  cancelled: [],
  returned: [],
};

export const PAYMENT_STATUSES = ["unpaid", "checking", "paid", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  checking: "Waiting for check",
  paid: "Paid",
  refunded: "Refunded",
};

export type PaymentMethod = "cod" | "easypaisa";

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cod: "Cash on Delivery",
  easypaisa: "EasyPaisa",
};

export type OrderLine = {
  productId: string;
  name: string;
  size: string;
  unitPrice: number;
  quantity: number;
};

export type OrderSummary = {
  id: number;
  orderNo: string;
  createdAt: string;
  name: string;
  phone: string;
  city: string;
  total: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  txnId: string;
};

export type OrderDetail = OrderSummary & {
  token: string;
  email: string;
  address: string;
  notes: string;
  subtotal: number;
  deliveryFee: number;
  customerId: number;
  items: OrderLine[];
  events: { at: string; actor: string; action: string }[];
};

/** `0300 1801416`, `+92 300...` and `92300...` all become `923001801416`. */
export function normalizePhone(value: string): string | null {
  let digits = value.replace(/[\s\-().]/g, "").replace(/^\+/, "").replace(/^00/, "");
  if (/^03\d{9}$/.test(digits)) digits = `92${digits.slice(1)}`;
  return /^\d{10,15}$/.test(digits) ? digits : null;
}

export function localPhone(phone: string): string {
  return /^923\d{9}$/.test(phone) ? `0${phone.slice(2)}` : `+${phone}`;
}
