"use client";

/**
 * HAFIZ NUTS - tells our own server a visitor is on the site, for the live
 * count in the admin. Sends only a random id and the page address.
 */
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const KEY = "hafiz_nuts_vid";

export default function VisitorPing() {
  const path = usePathname();

  useEffect(() => {
    if (/^\/(admin|order)(\/|$)/.test(path)) return;

    let vid: string;
    try {
      vid = localStorage.getItem(KEY) ?? crypto.randomUUID().replace(/-/g, "");
      localStorage.setItem(KEY, vid);
    } catch {
      return; /* Storage blocked: this visitor is simply not counted. */
    }
    const send = () => {
      if (document.visibilityState !== "visible") return;
      void fetch("/api/visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vid, path }),
        keepalive: true,
      }).catch(() => {});
    };
    send();
    const timer = setInterval(send, 30_000);
    return () => clearInterval(timer);
  }, [path]);

  return null;
}
