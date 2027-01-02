import { Leaf, Star } from "lucide-react";

import InfiniteCarousel from "@/components/InfiniteCarousel";
import { getReviews } from "@/lib/reviewStore";
import { isUrdu } from "@/lib/reviews";

/**
 * HAFIZ NUTS - "What Our Customers Say".
 *
 * ## An endless carousel
 *
 * The reviews sit in `InfiniteCarousel`: phones show ONE review at a time and
 * the visitor swipes; `md` shows two and `lg` three. It loops - after the last
 * review comes the first again, in both directions - and from `md` the chevrons
 * are real buttons that move one review per click.
 *
 * Reviews are added and hidden in the admin; the loop, arrows and phone
 * counter adapt to however many there are.
 *
 * Avatars: no customer photography exists in `public/`, so each card falls back
 * to the customer's initials on the neutral disc the layout calls for. Drop
 * `avatar-<name>.jpg` files in later and swap the initials for `<Image>` there.
 */

export default async function TestimonialsSection() {
  const reviews = await getReviews();
  if (reviews.length === 0) return null;

  const items = reviews.map(({ quote, name, city, rating }, index) => {
    const rtl = isUrdu(quote);
    return {
    key: `${name}-${index}`,
    node: (
      <>
        <span
          aria-hidden
          className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-200 text-sm font-bold text-[#5C4333]"
        >
          {name.trim().charAt(0).toUpperCase()}
        </span>

        <div>
          <div
            className="mb-2 flex gap-1"
            role="img"
            aria-label={`Rated ${rating} out of 5`}
          >
            {Array.from({ length: rating }, (_, star) => (
              <Star
                key={star}
                className="h-4 w-4 fill-amber-500 text-amber-500"
                aria-hidden
              />
            ))}
          </div>

          {/* `pre-line` keeps a customer's own line breaks, e.g. after a greeting. */}
          <blockquote
            dir={rtl ? "rtl" : undefined}
            lang={rtl ? "ur" : undefined}
            className="text-xs leading-relaxed whitespace-pre-line text-[#3D2518] md:text-sm"
          >
            &ldquo;{quote}&rdquo;
          </blockquote>

          <p className="mt-2 text-xs font-bold text-[#2A170D] md:text-sm">
            {name}
          </p>
          <p className="text-[11px] text-[#8C5228]">{city}</p>
        </div>
      </>
    ),
    };
  });

  return (
    <section
      id="reviews"
      className="relative scroll-mt-24 overflow-hidden bg-[#FAF6F0] px-4 py-12 md:px-8 md:py-16"
    >
      <div className="relative z-10 mx-auto max-w-7xl">
        <div className="text-center">
          <Leaf className="mx-auto h-5 w-5 text-[#8C5228]" aria-hidden />

          <h2 className="mt-2 text-2xl font-bold text-[#2A170D] md:text-4xl">
            What Our Customers Say
          </h2>

          <p className="mt-1 mb-8 text-xs text-[#5C4333] md:text-sm">
            Trusted by families who choose health and quality.
          </p>
        </div>

        <InfiniteCarousel
          label="Customer reviews"
          items={items}
          arrows
          counter
          listClassName="gap-4 md:gap-6"
          itemClassName="flex w-full items-start gap-4 rounded-2xl border border-[#E8DFC8]/70 bg-white p-6 shadow-sm md:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)]"
        />
      </div>
    </section>
  );
}
