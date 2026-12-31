import { adminRoute } from "@/lib/adminAuth";
import { overview } from "@/lib/orderStore";

export const dynamic = "force-dynamic";

/** GET /api/admin/overview - what needs action today. */
export const GET = adminRoute(async (_request, admin) =>
  Response.json({ ok: true, admin, ...(await overview()) }),
);
