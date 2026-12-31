import type { NextRequest } from "next/server";

import { sessionCookie, signIn, signOut } from "@/lib/adminAuth";
import { dbConfigured } from "@/lib/db";
import { isSameOrigin } from "@/lib/sameOrigin";

/**
 * POST   /api/admin/login - check the username and password, start a session.
 * DELETE /api/admin/login - end it.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  if (!dbConfigured() || !process.env.ADMIN_PASSWORD) {
    return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
  }

  let username = "";
  let password = "";
  try {
    const body = (await request.json()) as { username?: unknown; password?: unknown };
    if (typeof body.username === "string") username = body.username.slice(0, 40);
    if (typeof body.password === "string") password = body.password.slice(0, 200);
  } catch {
    /* treated as a wrong password */
  }

  try {
    const result = await signIn(username, password, request);
    if (!result.ok) {
      return Response.json(
        { ok: false, error: result.reason },
        { status: result.reason === "locked" ? 429 : 401 },
      );
    }
    return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(result.token) } });
  } catch (error) {
    console.error("Admin sign-in failed", error);
    return Response.json({ ok: false, error: "database" }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  await signOut(request).catch(() => {});
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie("") } });
}
