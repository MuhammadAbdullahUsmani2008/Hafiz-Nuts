import { dbConfigured, run } from "@/lib/db";
import { isSameOrigin } from "@/lib/sameOrigin";

export const dynamic = "force-dynamic";

/** POST /api/visit {vid, path} - "this browser is on this page right now". */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { vid?: unknown; path?: unknown } | null;
  const { vid, path } = body ?? {};

  if (
    dbConfigured() &&
    isSameOrigin(request) &&
    typeof vid === "string" &&
    /^[0-9a-f]{32}$/.test(vid) &&
    typeof path === "string" &&
    path.startsWith("/")
  ) {
    /* The day is Pakistan's (UTC+5). */
    const day = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
    await run(
      `INSERT INTO visits (vid, day, path, seen_at) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE path = VALUES(path), seen_at = VALUES(seen_at)`,
      [vid, day, path.slice(0, 120), new Date()],
    ).catch((error) => console.error("Visit not saved", error));
  }
  return new Response(null, { status: 204 });
}
