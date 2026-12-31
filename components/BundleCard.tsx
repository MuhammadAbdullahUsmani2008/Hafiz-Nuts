"use client";

import Image from "next/image";
import { Package, Tag } from "lucide-react";

import { useCart } from "@/hooks/useCart";
import { formatPkr, type Bundle } from "@/lib/catalog";
import { pushEcommerceEvent } from "@/lib/gtm";
import { trackMetaEvent } from "@/lib/metaPixel";
import { trackTikTokEvent } from "@/lib/tiktokPixel";

/**
 * HAFIZ NUTS - bundle card.
 *
 * Client component, split out of `BundleOffersSection` (which stays a server
 * component) because it calls `addItem()` from the cart context. The section
 * resolves the photograph at prerender time and passes the URL in as a prop,
 * so nothing here touches the filesystem.
 *
 * The savings pill is computed from the catalog rather than stored: with
 * `compareAtPricePkr` and `pricePkr` both canonical, a "Save PKR X" label can
 * never drift from the two prices beside it.
 */
export default function BundleCard({
  bundle,
  image,
  compactMobile = false,
}: {
  bundle: Bundle;
  image: string | null;
  /** Tighter padding and type below `sm`, for two-up phone grids. */
  compactMobile?: boolean;
}) {
  const { addItem } = useCart();

  const savingsPkr = bundle.compareAtPricePkr - bundle.pricePkr;

  const handleOrderBundle = () => {
    addItem({
      id: bundle.id,
      name: bundle.title,
      size: `${bundle.unitCount} × ${bundle.unitSize}`,
      pricePkr: bundle.pricePkr,
      image: image ?? bundle.image,
    });
    trackTikTokEvent("AddToCart", {
      contents: [
        { content_id: bundle.id, content_name: bundle.title, quantity: 1, price: bundle.pricePkr },
      ],
      value: bundle.pricePkr,
      currency: "PKR",
    });
    trackMetaEvent("AddToCart", {
      content_ids: [bundle.id],
      content_name: bundle.title,
      content_type: "product",
      contents: [{ id: bundle.id, quantity: 1, item_price: bundle.pricePkr }],
      value: bundle.pricePkr,
      currency: "PKR",
    });
    pushEcommerceEvent("add_to_cart", {
      currency: "PKR",
      value: bundle.pricePkr,
      items: [{ item_id: bundle.id, item_name: bundle.title, price: bundle.pricePkr, quantity: 1 }],
    });
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#E8DFC8]/70 bg-white shadow-sm transition-shadow hover:shadow-md">
      <div
        className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-t-xl bg-[#FAF6F0] ${compactMobile ? "p-2 sm:p-4" : "p-4"}`}
      >
        {image ? (
          <Image
            src={image}
            alt={bundle.title}
            width={320}
            height={320}
            className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          /* Deliberate placeholder until the bundle photography is added. */
          <div className="flex flex-col items-center gap-2 text-center">
            <Package
              className="h-10 w-10 text-[#8C5228]/35 transition-transform duration-300 group-hover:scale-105"
              aria-hidden
            />
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#8C5228]/60">
              Bundle Image Coming Soon
            </span>
          </div>
        )}

        {/*
          Savings pill - floats over the top-left corner of the image.
          Deep green reads as "deal" against the warm cream and bronze card,
          and the drop shadow keeps it legible over any photograph.
        */}
        {savingsPkr > 0 ? (
        <span
          className={`absolute rounded-full bg-[#1B4332] font-bold tracking-wider text-white uppercase shadow-[0_2px_6px_rgba(0,0,0,0.25)] ${compactMobile ? "top-2 left-2 px-2 py-0.5 text-[10px] sm:top-3 sm:left-3 sm:px-3 sm:py-1 sm:text-xs" : "top-3 left-3 px-3 py-1 text-xs"}`}
        >
          Save {formatPkr(savingsPkr)}
        </span>
        ) : null}
      </div>

      <div
        className={`flex flex-1 flex-col ${compactMobile ? "px-2.5 pt-2 pb-3 sm:px-4 sm:pt-3 sm:pb-4" : "px-4 pt-3 pb-4"}`}
      >
        <h3
          className={`font-semibold text-[#2A170D] ${compactMobile ? "mt-1 text-sm leading-snug sm:mt-3 sm:text-base" : "mt-3 text-base"}`}
        >
          {bundle.title}
        </h3>
        <p className="mt-0.5 text-xs font-medium text-[#8C5228]">
          {bundle.pack}
        </p>

        {/*
          Compare-at price struck through in muted gray, then the offer price
          beside it in brand brown. `gap-2` keeps them from running together.
        */}
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
          {savingsPkr > 0 ? (
            <del className="text-[12px] font-medium text-[#717171] md:text-[14px]">
              {formatPkr(bundle.compareAtPricePkr)}
            </del>
          ) : null}
          <span
            className={`font-bold text-[#2A1810] md:text-lg ${compactMobile ? "text-sm sm:text-base" : "text-base"}`}
          >
            {formatPkr(bundle.pricePkr)}
          </span>
        </div>

        {/* `mt-auto` keeps every button on one line across the row, whatever the title wraps to. */}
        <div className={`mt-auto ${compactMobile ? "pt-3 sm:pt-4" : "pt-4"}`}>
          <button
            type="button"
            onClick={handleOrderBundle}
            disabled={bundle.inStock === false}
            className={`disabled:cursor-not-allowed disabled:bg-[#7A451F]/40 flex w-full items-center justify-center rounded-xl bg-[#7A451F] py-2.5 text-xs ${compactMobile ? "gap-1.5 px-2 sm:gap-2 sm:px-4" : "gap-2 px-4"} font-medium text-white transition-colors hover:bg-[#603516] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A451F] md:text-sm`}
          >
            <Tag className="h-4 w-4" aria-hidden />
            {bundle.inStock === false ? "Out of Stock" : "Order Bundle"}
          </button>
        </div>
      </div>
    </article>
  );
}
