"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Loader2,
  MessageCircle,
  ShoppingBag,
  Smartphone,
  Trash2,
  Wallet,
} from "lucide-react";

import { useCart } from "@/hooks/useCart";
import {
  DELIVERY_FEE_PKR,
  EASYPAISA_ACCOUNT,
  formatDeliveryFee,
  formatPkr,
  WHATSAPP_NUMBER,
} from "@/lib/catalog";
import { pushEcommerceEvent } from "@/lib/gtm";
import { trackMetaEvent } from "@/lib/metaPixel";
import { trackTikTokEvent } from "@/lib/tiktokPixel";

/**
 * HAFIZ NUTS - checkout.
 *
 * Client component: it reads the cart, owns the form state and places the
 * order with `POST /api/orders`. The server works out every price, saves the
 * order and returns a private confirmation page for it.
 *
 * If the order cannot be saved, the customer is offered WhatsApp with the same
 * order already written out, so a server problem never loses a sale.
 *
 * Fields are validated on submit, and re-validate on edit after that.
 */

const CITIES = [
  "Rahim Yar Khan",
  "Lahore",
  "Karachi",
  "Islamabad",
  "Rawalpindi",
  "Faisalabad",
  "Multan",
  "Peshawar",
  "Quetta",
  "Other",
] as const;

const FIELD =
  "w-full rounded-md border border-[#E8DFC8] bg-white px-3 py-2.5 text-sm text-[#2A170D] placeholder:text-[#8C5228]/50 focus:ring-1 focus:ring-[#7A451F] focus:outline-none";

const LABEL = "mb-1 block text-xs font-semibold text-[#5C4333]";

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8C5228]";

/**
 * The two payment routes offered at checkout.
 *
 * EasyPaisa is a manual bank/wallet transfer rather than an integrated
 * gateway: the customer sends the money themselves and pastes a receipt
 * screenshot into the WhatsApp thread. There is no callback to verify it, so
 * the order is only confirmed once the brand sees and trusts the receipt -
 * which is why the WhatsApp message says so explicitly when it is chosen.
 */
const PAYMENT_METHODS = {
  cod: {
    label: "Cash on Delivery (COD)",
    blurb: "Pay in cash when your order arrives",
    /* Text that goes into the WhatsApp order message. */
    messageLabel: "Cash on Delivery",
  },
  easypaisa: {
    label: "EasyPaisa / Online Mobile Transfer",
    blurb: "Transfer first, then enter the transaction ID",
    messageLabel: "EasyPaisa (Online Mobile Transfer)",
  },
} as const;

type PaymentMethod = keyof typeof PAYMENT_METHODS;

/**
 * EasyPaisa receiving account, shown once the customer picks this method. The
 * account itself comes from the catalog, which the Terms page also quotes.
 */
const EASYPAISA = {
  ...EASYPAISA_ACCOUNT,
  instructions:
    "Send the total to the EasyPaisa account above, then type the transaction ID from your receipt below. We check it before your order is sent.",
} as const;

type FormErrors = Partial<
  Record<"name" | "phone" | "email" | "address" | "city" | "cityOther" | "txnId", string>
>;

/**
 * Accepts the two forms a Pakistani customer is likely to type: `03XX XXXXXXX`
 * and `+92 3XX XXXXXXX`. Anything that is not 10–15 digits after stripping
 * separators is rejected.
 */
function isValidPhone(value: string): boolean {
  const digits = value.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  return /^\d{10,15}$/.test(digits);
}

/**
 * Collapses a user-entered value onto one line.
 *
 * The message is line-structured, so a stray newline in a pasted address or
 * note would splice a new line into the middle of a labelled field and make
 * the order harder to read. Runs of whitespace - including tabs, CRLF, and
 * pasted non-breaking spaces - collapse to a single space.
 */
function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Builds the order message for WhatsApp.
 *
 * ## Why there is no emoji here
 *
 * The original version prefixed every field with an emoji (📦, 👤, 💰 …).
 * Those code points sit in emoji presentation ranges that several WhatsApp
 * clients - and more importantly some older Android fonts and the desktop
 * app's fallback renderer - substitute with tofu boxes. The result is a
 * message the brand has to squint at to fulfil.
 *
 * So the format is plain text throughout, with no emoji anywhere. The
 * separators are ASCII `|` and `-` rather than a typographic dash, so the
 * only non-ASCII characters that can reach the message are the `•` bullet,
 * the `×` in pack names (for example "6 × 100g"), and the `→` on the
 * EasyPaisa reminder. Each is an ordinary typographic mark in every basic
 * font, none is subject to emoji substitution, and `encodeURIComponent`
 * percent-encodes them as plain UTF-8 (the bullet becomes `%E2%80%A2`),
 * which is what `wa.me` expects.
 *
 * `*bold*` is kept deliberately: WhatsApp renders single-asterisk runs as
 * bold, so the headings still carry weight in the thread.
 */
function buildOrderMessage(input: {
  name: string;
  phone: string;
  address: string;
  city: string;
  notes: string;
  paymentMethod: PaymentMethod;
  items: readonly { name: string; size: string; quantity: number; pricePkr: number }[];
  subtotalPkr: number;
  deliveryFeePkr: number;
}): string {
  const name = oneLine(input.name);
  const phone = oneLine(input.phone);
  const address = oneLine(input.address);
  const city = oneLine(input.city);
  const notes = oneLine(input.notes);
  const payment = PAYMENT_METHODS[input.paymentMethod].messageLabel;

  const lines = [
    "HAFIZ NUTS | *New Order Request*",
    "",
    "*Customer Details:*",
    `• Name: ${name}`,
    `• Phone: ${phone}`,
    `• Address: ${address}, ${city}`,
    `• Payment Method: ${payment}`,
  ];

  /* Only shown when the customer actually wrote something. */
  if (notes) lines.push(`• Notes: ${notes}`);

  lines.push(
    "",
    "*Order Summary:*",
    ...input.items.map(
      (item) =>
        `• ${item.name} (${item.size}) x ${item.quantity} | ${formatPkr(item.pricePkr * item.quantity)}`,
    ),
    "",
    `• Subtotal: ${formatPkr(input.subtotalPkr)}`,
    `• Delivery: ${formatDeliveryFee(input.deliveryFeePkr)}`,
    `*Total Amount:* ${formatPkr(input.subtotalPkr + input.deliveryFeePkr)}`,
  );

  /*
   * Prepended with an arrow rather than left to the customer: an EasyPaisa
   * order is not confirmed until the receipt arrives, so the reminder rides
   * along with the order instead of depending on them remembering it.
   */
  if (input.paymentMethod === "easypaisa") {
    lines.push(
      "",
      "→ Note: I will attach my EasyPaisa payment receipt screenshot right after sending this message.",
    );
  }

  lines.push("", "Please confirm my order and dispatch timeline.");

  return lines.join("\n");
}

export default function CheckoutClient() {
  const router = useRouter();
  const { items, subtotalPkr, clearCart } = useCart();

  /*
   * The flat delivery fee from the Shipping & Delivery Policy. It is shown and
   * added here, before the customer confirms, because the policy promises the
   * full payable total up front - no charge appears for the first time on
   * WhatsApp.
   */
  const totalPkr = subtotalPkr + DELIVERY_FEE_PKR;

  /*
   * InitiateCheckout - fired once per visit to this page, as long as the
   * customer actually arrived here with a cart. `hasFiredInitiateCheckout`
   * stops a re-render (e.g. a quantity-independent state update) from firing
   * it again, and the `items.length === 0` guard means it never fires for a
   * visitor who lands here with nothing in their cart.
   */
  const hasFiredInitiateCheckout = useRef(false);
  useEffect(() => {
    if (hasFiredInitiateCheckout.current) return;
    if (items.length === 0) return;

    hasFiredInitiateCheckout.current = true;
    trackTikTokEvent("InitiateCheckout", {
      contents: items.map((item) => ({
        content_id: item.id,
        content_name: item.name,
        quantity: item.quantity,
        price: item.pricePkr,
      })),
      value: subtotalPkr + DELIVERY_FEE_PKR,
      currency: "PKR",
    });
    trackMetaEvent("InitiateCheckout", {
      content_ids: items.map((item) => item.id),
      content_type: "product",
      contents: items.map((item) => ({
        id: item.id,
        quantity: item.quantity,
        item_price: item.pricePkr,
      })),
      num_items: items.reduce((sum, item) => sum + item.quantity, 0),
      value: subtotalPkr + DELIVERY_FEE_PKR,
      currency: "PKR",
    });
    pushEcommerceEvent("begin_checkout", {
      currency: "PKR",
      value: subtotalPkr + DELIVERY_FEE_PKR,
      items: items.map((item) => ({
        item_id: item.id,
        item_name: item.name,
        price: item.pricePkr,
        quantity: item.quantity,
      })),
    });
  }, [items, subtotalPkr]);

  const [form, setForm] = useState({
    name: "",
    phone: "",
    address: "",
    city: "" as (typeof CITIES)[number] | "",
    /** Free-text city name, used only when `city` is "Other". */
    cityOther: "",
    notes: "",
    email: "",
    /** EasyPaisa transaction ID. */
    txnId: "",
  });

  /** The city that actually goes into the message and the sheet. */
  const effectiveCity = (current: typeof form) =>
    current.city === "Other" ? current.cityOther.trim() : current.city;

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLTextAreaElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const txnRef = useRef<HTMLInputElement>(null);
  const cityRef = useRef<HTMLSelectElement>(null);
  const cityOtherRef = useRef<HTMLInputElement>(null);
  /* COD first - it needs no advance action from the customer. */
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cod");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  /* Set once the order is saved, while the confirmation page loads. */
  const [placed, setPlaced] = useState(false);
  const [problem, setProblem] = useState<null | { message: string; whatsappUrl?: string }>(null);
  /* One key per order, so a retry or double tap can't save it twice. */
  const attempt = useRef({ key: "", signature: "" });

  const setField = (key: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));

    /* Re-validate a field once the customer is already correcting it. */
    if (submitted) setErrors(validate({ ...form, [key]: value }));
  };

  function validate(current: typeof form): FormErrors {
    const next: FormErrors = {};

    if (!current.name.trim()) next.name = "Please enter your full name.";
    if (!current.phone.trim()) {
      next.phone = "Please enter your phone or WhatsApp number.";
    } else if (!isValidPhone(current.phone)) {
      next.phone = "Enter a valid number, e.g. 0300 1234567 or +92 300 1234567.";
    }
    if (!current.address.trim())
      next.address = "Please enter your complete delivery address.";
    if (!current.city) next.city = "Please select your city.";
    else if (current.city === "Other" && !current.cityOther.trim())
      next.cityOther = "Please enter your city's name.";

    if (current.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current.email.trim()))
      next.email = "Enter a valid email address, or leave it empty.";
    if (paymentMethod === "easypaisa" && !/^[A-Za-z0-9-]{6,40}$/.test(current.txnId.replace(/\s/g, "")))
      next.txnId = "Enter the transaction ID from your EasyPaisa receipt.";

    return next;
  }

  const trackPurchase = (orderNo: string) => {
    pushEcommerceEvent("purchase", {
      transaction_id: orderNo,
      currency: "PKR",
      value: totalPkr,
      items: items.map((item) => ({
        item_id: item.id,
        item_name: item.name,
        price: item.pricePkr,
        quantity: item.quantity,
      })),
    });
    trackMetaEvent("Purchase", {
      content_ids: items.map((item) => item.id),
      content_type: "product",
      contents: items.map((item) => ({ id: item.id, quantity: item.quantity })),
      value: totalPkr,
      currency: "PKR",
    });
    trackTikTokEvent("CompletePayment", {
      contents: items.map((item) => ({ content_id: item.id, quantity: item.quantity })),
      value: totalPkr,
      currency: "PKR",
    });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    setSubmitted(true);
    setProblem(null);

    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      /*
       * Jump to the first problem field rather than leaving the customer to
       * find it - the error text can sit well below the fold on a phone.
       */
      const fields = [
        ["name", nameRef],
        ["phone", phoneRef],
        ["email", emailRef],
        ["address", addressRef],
        ["city", cityRef],
        ["cityOther", cityOtherRef],
        ["txnId", txnRef],
      ] as const;
      fields.find(([key]) => found[key])?.[1].current?.focus();
      return;
    }

    const signature = JSON.stringify([form.phone, items.map((item) => [item.id, item.quantity])]);
    if (attempt.current.signature !== signature) {
      attempt.current = { key: crypto.randomUUID(), signature };
    }

    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
      buildOrderMessage({
        name: form.name,
        phone: form.phone,
        address: form.address,
        city: effectiveCity(form),
        notes: form.notes,
        paymentMethod,
        items,
        subtotalPkr,
        deliveryFeePkr: DELIVERY_FEE_PKR,
      }),
    )}`;
    const offline = {
      message: "We could not save your order just now. Please try again, or send it to us on WhatsApp.",
      whatsappUrl,
    };

    setSending(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idemKey: attempt.current.key,
          name: form.name,
          phone: form.phone,
          email: form.email,
          address: form.address,
          city: effectiveCity(form),
          notes: form.notes,
          paymentMethod,
          txnId: form.txnId,
          expectedTotal: totalPkr,
          items: items.map(({ id, quantity }) => ({ id, quantity })),
        }),
      });
      const result = (await response.json()) as {
        ok: boolean;
        token?: string;
        orderNo?: string;
        error?: string;
        detail?: string;
      };

      if (result.ok && result.token && result.orderNo) {
        trackPurchase(result.orderNo);
        setPlaced(true);
        clearCart();
        /* A full page load, so no tracking script is running on the private page. */
        const url = `/order/${result.token}`;
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- must reload, see above
        setTimeout(() => window.location.replace(url), 400);
        return;
      }

      const messages: Record<string, string> = {
        "price-changed": "A price has changed. Please check the new total and place your order again.",
        "sold-out": `Sorry, there is not enough stock of ${result.detail}. Please change your cart.`,
        unavailable: "An item in your cart is no longer sold. Please check your cart.",
        "duplicate-txn": "This transaction ID was already used. Please check it and try again.",
        "too-many": "Too many orders in a short time. Please message us on WhatsApp.",
        invalid: "Please check your details and try again.",
      };
      const message = result.error ? messages[result.error] : undefined;
      if (!message) setProblem(offline);
      else {
        setProblem({ message, whatsappUrl: result.error === "too-many" ? whatsappUrl : undefined });
        /* Fetch current prices and stock. */
        router.refresh();
      }
    } catch {
      setProblem(offline);
    }
    setSending(false);
  };

  /* This must come before the empty-cart check: the cart is already cleared. */
  if (placed) {
    return (
      <p role="status" className="flex items-center justify-center gap-2 py-24 text-sm text-[#5C4333]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        Order placed. Opening your confirmation…
      </p>
    );
  }

  /* Empty-cart protection. */
  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-[#E8DFC8]/70 bg-white p-10 text-center shadow-sm">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#FAF6F0] text-[#8C5228] ring-1 ring-[#E8DFC8]/70">
          <ShoppingBag className="h-6 w-6" aria-hidden />
        </span>

        <h1 className="mt-4 font-display text-2xl font-bold text-[#2A170D]">
          Your cart is empty
        </h1>

        <p className="mt-2 text-sm text-[#5C4333]">
          Add a pack or a bundle to your cart and your order summary will appear
          here.
        </p>

        <p className="mt-3 text-[11px] leading-relaxed text-[#8C5228]">
          We deliver all over Pakistan via standard courier services · Cash on
          Delivery and EasyPaisa accepted
        </p>

        <div className="mt-6 flex flex-col gap-3">
          <Link
            href="/products"
            className={`rounded-full bg-[#7A451F] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#603516] ${FOCUS_RING}`}
          >
            Browse Products
          </Link>
          <Link
            href="/"
            className={`inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#8C5228] transition-colors hover:text-[#2A170D] ${FOCUS_RING}`}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <Link
        href="/"
        className={`inline-flex items-center gap-1.5 text-xs font-medium text-[#8C5228] transition-colors hover:text-[#2A170D] ${FOCUS_RING}`}
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        Back to home
      </Link>

      <h1 className="mt-3 font-display text-3xl font-bold text-[#2A170D] md:text-4xl">
        Checkout
      </h1>
      <p className="mt-1 text-sm text-[#5C4333]">
        Free delivery all over Pakistan · No account needed
      </p>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Left - delivery details. */}
        <form
          onSubmit={handleSubmit}
          noValidate
          id="checkout-form"
          className="lg:col-span-7"
          aria-label="Delivery details"
        >
          <div className="rounded-2xl border border-[#E8DFC8]/70 bg-white p-6 shadow-sm">
            <h2 className="font-display text-xl font-bold text-[#2A170D]">
              Delivery Details
            </h2>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="checkout-name">
                  Full Name<span aria-hidden className="text-[#7A451F]">*</span>
                </label>
                <input
                  ref={nameRef}
                  id="checkout-name"
                  name="name"
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Your full name"
                  value={form.name}
                  onChange={(event) => setField("name", event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={
                    errors.name ? "checkout-name-error" : undefined
                  }
                  className={FIELD}
                />
                {errors.name ? (
                  <p
                    id="checkout-name-error"
                    role="alert"
                    className="mt-1 text-[11px] font-medium text-[#B42318]"
                  >
                    {errors.name}
                  </p>
                ) : null}
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="checkout-phone">
                  Phone / WhatsApp Number
                  <span aria-hidden className="text-[#7A451F]">*</span>
                </label>
                <input
                  ref={phoneRef}
                  id="checkout-phone"
                  name="phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  placeholder="03XX XXXXXXX  or  +92 3XX XXXXXXX"
                  value={form.phone}
                  onChange={(event) => setField("phone", event.target.value)}
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={
                    errors.phone ? "checkout-phone-error" : undefined
                  }
                  className={FIELD}
                />
                {errors.phone ? (
                  <p
                    id="checkout-phone-error"
                    role="alert"
                    className="mt-1 text-[11px] font-medium text-[#B42318]"
                  >
                    {errors.phone}
                  </p>
                ) : null}
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="checkout-email">
                  Email <span className="font-normal text-[#8C5228]">(optional, for your receipt)</span>
                </label>
                <input
                  ref={emailRef}
                  id="checkout-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(event) => setField("email", event.target.value)}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "checkout-email-error" : undefined}
                  className={FIELD}
                />
                {errors.email ? (
                  <p id="checkout-email-error" role="alert" className="mt-1 text-[11px] font-medium text-[#B42318]">
                    {errors.email}
                  </p>
                ) : null}
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor="checkout-address">
                  Complete Delivery Address
                  <span aria-hidden className="text-[#7A451F]">*</span>
                </label>
                <textarea
                  ref={addressRef}
                  id="checkout-address"
                  name="address"
                  required
                  rows={3}
                  placeholder="Street, house / apartment no., area"
                  value={form.address}
                  onChange={(event) => setField("address", event.target.value)}
                  aria-invalid={Boolean(errors.address)}
                  aria-describedby={
                    errors.address ? "checkout-address-error" : undefined
                  }
                  className={`${FIELD} resize-y`}
                />
                {errors.address ? (
                  <p
                    id="checkout-address-error"
                    role="alert"
                    className="mt-1 text-[11px] font-medium text-[#B42318]"
                  >
                    {errors.address}
                  </p>
                ) : null}
              </div>

              <div>
                <label className={LABEL} htmlFor="checkout-city">
                  City<span aria-hidden className="text-[#7A451F]">*</span>
                </label>
                <select
                  ref={cityRef}
                  id="checkout-city"
                  name="city"
                  required
                  value={form.city}
                  onChange={(event) => setField("city", event.target.value)}
                  aria-invalid={Boolean(errors.city)}
                  aria-describedby={
                    errors.city ? "checkout-city-error" : undefined
                  }
                  className={FIELD}
                >
                  <option value="">Select your city</option>
                  {CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
                {errors.city ? (
                  <p
                    id="checkout-city-error"
                    role="alert"
                    className="mt-1 text-[11px] font-medium text-[#B42318]"
                  >
                    {errors.city}
                  </p>
                ) : null}

                {/* Only "Other" needs a name typed in - every listed city is unambiguous on its own. */}
                {form.city === "Other" ? (
                  <div className="mt-2">
                    <label className="sr-only" htmlFor="checkout-city-other">
                      Your city&rsquo;s name
                    </label>
                    <input
                      ref={cityOtherRef}
                      id="checkout-city-other"
                      name="cityOther"
                      type="text"
                      required
                      placeholder="Enter your city's name"
                      value={form.cityOther}
                      onChange={(event) => setField("cityOther", event.target.value)}
                      aria-invalid={Boolean(errors.cityOther)}
                      aria-describedby={
                        errors.cityOther ? "checkout-city-other-error" : undefined
                      }
                      className={FIELD}
                    />
                    {errors.cityOther ? (
                      <p
                        id="checkout-city-other-error"
                        role="alert"
                        className="mt-1 text-[11px] font-medium text-[#B42318]"
                      >
                        {errors.cityOther}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div>
                <label className={LABEL} htmlFor="checkout-notes">
                  Delivery Instructions{" "}
                  <span className="font-normal text-[#8C5228]">(optional)</span>
                </label>
                <textarea
                  id="checkout-notes"
                  name="notes"
                  rows={3}
                  placeholder="Landmark, preferred timing…"
                  value={form.notes}
                  onChange={(event) => setField("notes", event.target.value)}
                  className={`${FIELD} resize-y`}
                />
              </div>
            </div>

            {/* Payment method selection. */}
            <fieldset className="mt-6 rounded-xl border border-[#E8DFC8] bg-[#FAF6F0] p-4">
              <legend className={LABEL}>Payment Method</legend>

              <div className="mt-2 space-y-2">
                {(Object.keys(PAYMENT_METHODS) as PaymentMethod[]).map((key) => {
                  const method = PAYMENT_METHODS[key];
                  const selected = paymentMethod === key;
                  const Icon = key === "cod" ? Wallet : Smartphone;

                  return (
                    <label
                      key={key}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${
                        selected
                          ? "border-[#7A451F] bg-white ring-1 ring-[#7A451F]"
                          : "border-transparent hover:bg-white/70"
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={key}
                        checked={selected}
                        onChange={() => setPaymentMethod(key)}
                        className="h-4 w-4 accent-[#7A451F]"
                      />
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#7A451F] ring-1 ring-[#E8DFC8]">
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-[#2A170D]">
                          {method.label}
                        </span>
                        <span className="block text-[11px] text-[#5C4333]">
                          {method.blurb}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>

              {/*
                EasyPaisa receiving details. Rendered only when selected -
                showing both sets of instructions at once invites the wrong
                transfer - and kept in the same card language as the payment
                picker so it reads as part of it.
              */}
              {paymentMethod === "easypaisa" ? (
                <div className="mt-2 rounded-xl border border-[#E8DFC8] bg-[#FAF6F0] p-4 text-xs md:text-sm">
                  <div className="space-y-1">
                    <p className="flex items-baseline justify-between gap-4">
                      <span className="font-semibold text-[#5C4333]">
                        Account Name
                      </span>
                      <span className="text-right font-bold text-[#2A170D]">
                        {EASYPAISA.accountName}
                      </span>
                    </p>
                    <p className="flex items-baseline justify-between gap-4">
                      <span className="font-semibold text-[#5C4333]">
                        Account Number
                      </span>
                      {/* `tabular-nums` keeps the digits evenly spaced for reading aloud. */}
                      <span className="text-right font-bold text-[#7A451F] tabular-nums">
                        {EASYPAISA.accountNumber}
                      </span>
                    </p>
                    <p className="flex items-baseline justify-between gap-4">
                      <span className="font-semibold text-[#5C4333]">
                        Bank / Wallet
                      </span>
                      <span className="text-right font-bold text-[#2A170D]">
                        {EASYPAISA.wallet}
                      </span>
                    </p>
                  </div>

                  <p className="mt-3 border-t border-[#E8DFC8] pt-3 text-[11px] leading-relaxed text-[#5C4333] md:text-xs">
                    {EASYPAISA.instructions}
                  </p>

                  <label className={`${LABEL} mt-3`} htmlFor="checkout-txn">
                    Transaction ID<span aria-hidden className="text-[#7A451F]">*</span>
                  </label>
                  <input
                    ref={txnRef}
                    id="checkout-txn"
                    name="txnId"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={form.txnId}
                    onChange={(event) => setField("txnId", event.target.value)}
                    aria-invalid={Boolean(errors.txnId)}
                    aria-describedby={errors.txnId ? "checkout-txn-error" : undefined}
                    className={FIELD}
                  />
                  {errors.txnId ? (
                    <p id="checkout-txn-error" role="alert" className="mt-1 text-[11px] font-medium text-[#B42318]">
                      {errors.txnId}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </fieldset>
          </div>
        </form>

        {/* Right - order summary. */}
        <aside className="lg:col-span-5">
          <div className="rounded-2xl border border-[#E8DFC8]/70 bg-white p-6 shadow-sm">
            <h2 className="font-display text-xl font-bold text-[#2A170D]">
              Order Summary
            </h2>

            <ul className="mt-5 divide-y divide-[#E8DFC8]/70">
              {items.map((item) => (
                <li key={item.id} className="flex items-start gap-3 py-3">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#FAF6F0] ring-1 ring-[#E8DFC8]/70">
                    <Image
                      src={item.image}
                      alt={item.name}
                      width={56}
                      height={56}
                      className="h-full w-full object-contain p-1"
                    />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#2A170D]">
                      {item.name}
                    </p>
                    <p className="text-[11px] font-medium text-[#8C5228]">
                      {item.size} · Qty {item.quantity}
                    </p>
                  </div>

                  <p className="shrink-0 text-sm font-bold text-[#2A170D]">
                    {formatPkr(item.pricePkr * item.quantity)}
                  </p>
                </li>
              ))}
            </ul>

            {/* Totals. */}
            <div className="mt-4 space-y-2 border-t border-[#E8DFC8] pt-4 text-sm">
              <div className="flex items-baseline justify-between">
                <span className="text-[#5C4333]">Subtotal</span>
                <span className="font-semibold text-[#2A170D]">
                  {formatPkr(subtotalPkr)}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-4">
                <span className="text-[#5C4333]">Delivery Charge</span>
                <span className="font-semibold text-[#1B4332]">
                  {formatDeliveryFee(DELIVERY_FEE_PKR)}
                </span>
              </div>

              <div className="flex items-baseline justify-between border-t border-[#E8DFC8] pt-3">
                <span className="text-base font-bold text-[#2A170D]">
                  Grand Total
                </span>
                <span className="text-xl font-bold text-[#7A451F]">
                  {formatPkr(totalPkr)}
                </span>
              </div>

              <p className="text-[11px] text-[#8C5228]">
                Free delivery, all over Pakistan. Estimated delivery 5–7
                business days.{" "}
                {paymentMethod === "cod"
                  ? "Payable in cash on delivery."
                  : "Transfer to the EasyPaisa account, then enter the transaction ID."}
              </p>
            </div>

            {problem ? (
              <div role="alert" className="mt-4 rounded-xl border border-[#B42318]/30 bg-[#B42318]/5 p-3 text-xs font-medium text-[#B42318]">
                <p>{problem.message}</p>
                {problem.whatsappUrl ? (
                  <a
                    href={problem.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`mt-2 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2 font-bold text-[#0B2E1A] ${FOCUS_RING}`}
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden />
                    Send order on WhatsApp
                  </a>
                ) : null}
              </div>
            ) : null}

            <button
              type="submit"
              form="checkout-form"
              disabled={sending}
              className={`mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#7A451F] px-6 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#603516] disabled:cursor-wait disabled:opacity-60 ${FOCUS_RING}`}
            >
              {sending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}
              {sending ? "Placing your order…" : "Place Order"}
            </button>

            <button
              type="button"
              onClick={clearCart}
              className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 text-xs font-medium text-[#8C5228] transition-colors hover:text-[#B42318] ${FOCUS_RING}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Clear cart
            </button>

            <p className="mt-3 text-center text-[11px] leading-relaxed text-[#5C4333]">
              {paymentMethod === "cod"
                ? "Nothing is charged now. We confirm your order by phone before sending it."
                : "Your order is sent after we have checked your transfer."}
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
