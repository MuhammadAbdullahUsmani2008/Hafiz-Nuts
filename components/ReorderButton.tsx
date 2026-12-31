"use client";

/** Puts a past order's items back in the cart at today's prices. */
import { RotateCcw } from "lucide-react";

import { useCart } from "@/hooks/useCart";

export default function ReorderButton({
  items,
}: {
  items: readonly { id: string; quantity: number }[];
}) {
  const { addItem } = useCart();

  return (
    <button
      type="button"
      onClick={() => {
        /* The cart takes names, prices and photos from the live catalog. */
        for (const item of items) {
          addItem({ id: item.id, name: "", size: "", pricePkr: 0, image: "" }, item.quantity);
        }
      }}
      className="inline-flex items-center justify-center gap-2 rounded-full border border-[#7A451F] px-6 py-3 text-sm font-bold text-[#7A451F]"
    >
      <RotateCcw className="h-4 w-4" aria-hidden /> Order these again
    </button>
  );
}
