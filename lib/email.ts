/**
 * HAFIZ NUTS - order emails over SMTP (server only).
 *
 * Optional: without SMTP_HOST, SMTP_USER and SMTP_PASS nothing is sent, and a
 * failed email never affects the order itself.
 */
import nodemailer from "nodemailer";

import { formatDeliveryFee, formatPkr, SITE_URL } from "@/lib/catalog";
import { localPhone, PAYMENT_METHOD_LABEL, type OrderDetail } from "@/lib/orderTypes";

export function emailConfigured(): boolean {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

function transport() {
  const port = Number(process.env.SMTP_PORT) || 465;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 8000,
  });
}

function lines(order: OrderDetail): string {
  return [
    ...order.items.map(
      (item) =>
        `${item.quantity} x ${item.name} (${item.size}): ${formatPkr(item.unitPrice * item.quantity)}`,
    ),
    "",
    `Delivery: ${formatDeliveryFee(order.deliveryFee)}`,
    `Total: ${formatPkr(order.total)}`,
    `Payment: ${PAYMENT_METHOD_LABEL[order.paymentMethod]}`,
  ].join("\n");
}

/** Alerts the shop, and confirms to the customer if they gave an email. */
export async function sendOrderEmails(order: OrderDetail, origin: string): Promise<void> {
  if (!emailConfigured()) return;

  const mailer = transport();
  const from = `Hafiz Nuts <${process.env.SMTP_USER}>`;
  const link = `${origin || SITE_URL}/order/${order.token}`;

  const messages = [
    {
      from,
      to: process.env.ORDER_ALERT_EMAIL || process.env.SMTP_USER,
      subject: `New order ${order.orderNo} - ${formatPkr(order.total)}`,
      text: `${order.name}\n${localPhone(order.phone)}\n${order.address}, ${order.city}\n${order.notes}\n\n${lines(order)}${order.txnId ? `\nTransaction ID: ${order.txnId}` : ""}\n\nOpen the admin to confirm it.`,
    },
  ];
  if (order.email) {
    messages.push({
      from,
      to: order.email,
      subject: `Your Hafiz Nuts order ${order.orderNo}`,
      text: `Thank you, ${order.name}. We have your order ${order.orderNo}.\n\n${lines(order)}\n\nWe will confirm it by phone. Delivery takes 5-7 business days.\nYour order: ${link}`,
    });
  }

  for (const message of messages) {
    try {
      await mailer.sendMail(message);
    } catch (error) {
      console.error("Order email failed", error);
    }
  }
}
