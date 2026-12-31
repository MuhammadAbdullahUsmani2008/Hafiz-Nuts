/**
 * HAFIZ NUTS - Google Tag Manager config and event push.
 *
 * `NEXT_PUBLIC_GTM_ID` is read once at build time (Next.js inlines
 * `process.env.NEXT_PUBLIC_*` references), so a missing id disables the
 * container instead of breaking the site.
 */
export const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID;

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
  }
}

/** One line item in a GA4 Enhanced Ecommerce `items` array. */
export type GtmEcommerceItem = {
  item_id: string;
  item_name: string;
  price?: number;
  quantity?: number;
};

/**
 * Pushes a GA4 Enhanced Ecommerce event onto `dataLayer`.
 *
 * `GoogleTagManager` only mounts the container itself - which tags actually
 * fire still depends on the triggers configured inside it in the GTM UI - but
 * without this, no event-based tag (an "Add to Cart" GA4 tag, say) can ever
 * fire, because nothing ever pushes the event it listens for. A no-op when
 * `GTM_ID` is unset, same as the container, so calling it is always safe.
 *
 * GA4's own events clear `ecommerce` before pushing a new one, since a value
 * on an *older* push is still read for a field a *newer* one leaves unset -
 * https://developers.google.com/tag-platform/tag-manager/datalayer#clearing_ecommerce_objects
 */
export function pushEcommerceEvent(
  event: string,
  ecommerce: {
    currency: string;
    value: number;
    items: readonly GtmEcommerceItem[];
    /** Order number, on `purchase` only. */
    transaction_id?: string;
  },
): void {
  if (!GTM_ID || typeof window === "undefined") return;

  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ ecommerce: null });
    window.dataLayer.push({ event, ecommerce });
  } catch {
    /* Tracking must never break the site. */
  }
}
