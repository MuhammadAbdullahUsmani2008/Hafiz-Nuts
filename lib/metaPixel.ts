/**
 * HAFIZ NUTS - Meta (Facebook/Instagram) Pixel client helpers.
 *
 * Mirrors `lib/tiktokPixel.ts`. `NEXT_PUBLIC_META_PIXEL_ID` is read once at
 * build time (Next.js inlines `process.env.NEXT_PUBLIC_*` references), and
 * every helper below is a no-op when it is unset - so a missing pixel ID
 * disables tracking instead of breaking the site.
 *
 * Every call is wrapped in try/catch: a blocked script, an ad blocker, or a
 * malformed payload must never throw into the component that triggered it
 * (an add-to-cart click, a checkout submit, …).
 */

export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;

type Fbq = {
  (command: "track" | "trackCustom", event: string, data?: Record<string, unknown>): void;
  (command: "init", pixelId: string): void;
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
};

declare global {
  interface Window {
    fbq?: Fbq;
  }
}

/** A single line item in a Meta Pixel `contents` array. */
export type MetaContent = {
  id: string;
  quantity?: number;
  item_price?: number;
};

function withFbq(run: (fbq: Fbq) => void): void {
  if (!META_PIXEL_ID || typeof window === "undefined") return;

  try {
    const fbq = window.fbq;
    if (!fbq) return;
    run(fbq);
  } catch {
    /* Tracking must never break the site. */
  }
}

/** Fires a Meta Pixel page-view event. The base snippet fires the first one itself. */
export function trackMetaPageView(): void {
  withFbq((fbq) => fbq("track", "PageView"));
}

/** Fires a named Meta Pixel standard event with an optional data payload. */
export function trackMetaEvent(event: string, data?: Record<string, unknown>): void {
  withFbq((fbq) => fbq("track", event, data));
}
