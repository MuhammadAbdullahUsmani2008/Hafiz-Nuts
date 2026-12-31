import { adminRoute, hashPassword, type Admin } from "@/lib/adminAuth";
import { errorCode, rows, run } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Staff logins - only the owner can see or change them. */
const forbidden = () => Response.json({ ok: false, error: "owner-only" }, { status: 403 });
const isOwner = (admin: Admin) => admin.role === "owner";

export const GET = adminRoute(async (_request, admin) => {
  if (!isOwner(admin)) return forbidden();
  const staff = await rows("SELECT id, username, name, active FROM admins ORDER BY id");
  return Response.json({ ok: true, staff });
});

export const POST = adminRoute(async (request, admin) => {
  if (!isOwner(admin)) return forbidden();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!/^[a-z0-9._-]{3,30}$/.test(username) || username === "owner" || !name) {
    return Response.json({ ok: false, error: "bad-username" }, { status: 400 });
  }
  if (password.length < 10 || password.length > 200) {
    return Response.json({ ok: false, error: "short-password" }, { status: 400 });
  }

  try {
    await run(
      "INSERT INTO admins (username, name, pass_hash, created_at) VALUES (?, ?, ?, ?)",
      [username, name, await hashPassword(password), new Date()],
    );
  } catch (error) {
    if (errorCode(error) !== "ER_DUP_ENTRY") throw error;
    return Response.json({ ok: false, error: "taken" }, { status: 409 });
  }
  return Response.json({ ok: true });
});

/** Turns a staff login off or on; turning it off signs that person out. */
export const PATCH = adminRoute(async (request, admin) => {
  if (!isOwner(admin)) return forbidden();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = Number(body.id);
  if (!Number.isInteger(id)) {
    return Response.json({ ok: false, error: "bad-request" }, { status: 400 });
  }
  await run("UPDATE admins SET active = ? WHERE id = ?", [body.active ? 1 : 0, id]);
  if (!body.active) await run("DELETE FROM sessions WHERE admin_id = ?", [id]);
  return Response.json({ ok: true });
});
