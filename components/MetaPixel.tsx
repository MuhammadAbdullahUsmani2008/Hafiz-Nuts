"use client";

import Script from "next/script";
import { TRACKING_ALLOWED_JS } from "@/lib/tracking";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { META_PIXEL_ID, trackMetaPageView } from "@/lib/metaPixel";

/**
 * HAFIZ NUTS - Meta (Facebook/Instagram) Pixel.
 *
 * Mirrors `TikTokPixel.tsx`. Mounted once in the root layout, inside the
 * body, so it loads on every route without ever being re-inserted by a
 * client-side navigation (the root layout does not remount between routes).
 *
 * Renders nothing when `NEXT_PUBLIC_META_PIXEL_ID` is unset - tracking is
 * simply disabled, and the rest of the site is unaffected.
 *
 * The base snippet below calls `fbq('track', 'PageView')` itself once it
 * loads, which is the initial PageView. `hasMounted` skips that same event
 * firing a second time from this component's own effect, so only
 * *subsequent* client-side navigations call `trackMetaPageView()` here.
 */
export default function MetaPixel() {
  const pathname = usePathname();
  const hasMounted = useRef(false);

  useEffect(() => {
    if (!META_PIXEL_ID) return;

    if (!hasMounted.current) {
      hasMounted.current = true;
      return;
    }

    trackMetaPageView();
  }, [pathname]);

  if (!META_PIXEL_ID) return null;

  return (
    <>
      <Script id="meta-pixel-base" strategy="afterInteractive">
        {`
          if (${TRACKING_ALLOWED_JS}) {
          !(function (f, b, e, v, n, t, s) {
            if (f.fbq) return;
            n = f.fbq = function () {
              n.callMethod
                ? n.callMethod.apply(n, arguments)
                : n.queue.push(arguments);
            };
            if (!f._fbq) f._fbq = n;
            n.push = n;
            n.loaded = !0;
            n.version = "2.0";
            n.queue = [];
            t = b.createElement(e);
            t.async = !0;
            t.src = v;
            s = b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t, s);
          })(
            window,
            document,
            "script",
            "https://connect.facebook.net/en_US/fbevents.js"
          );

          try {
            fbq("init", "${META_PIXEL_ID}");
            fbq("track", "PageView");
          } catch (err) {
            /* Tracking must never break the site. */
          }
          }
        `}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element -- Meta's standard 1x1 tracking beacon, not a real image; next/image doesn't apply. */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
    </>
  );
}
