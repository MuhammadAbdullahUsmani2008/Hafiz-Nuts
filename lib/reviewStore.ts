/** Reviews shown on the site (server only). */
import { dbConfigured, rows } from "@/lib/db";
import { SEED_REVIEWS, type Review } from "@/lib/reviews";

export async function getReviews(): Promise<readonly Review[]> {
  if (!dbConfigured() || process.env.NEXT_PHASE === "phase-production-build") {
    return SEED_REVIEWS;
  }
  /* Errors are left to Next, which keeps serving the last good page. */
  return rows<Review>(
    "SELECT quote, name, city, rating FROM reviews WHERE active = 1 ORDER BY sort, id",
  );
}
