/**
 * HAFIZ NUTS - admin sign-in (server only).
 *
 * The owner signs in with the username "owner" and the `ADMIN_PASSWORD`
 * environment variable. Staff accounts are created by the owner and their
 * passwords are stored as scrypt hashes. A session is a random token in an
 * HttpOnly cookie; only its hash is stored, and it expires after 12 hours.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

import type { NextRequest } from "next/server";

import { rows, run } from "@/lib/db";
import { isSameOrigin } from "@/lib/sameOrigin";

export const ADMIN_COOKIE = "hn_admin";
export const ADMIN_COOKIE_MAX_AGE = 60 * 60 * 12;

export type Admin = { id: number | null; name: string; role: "owner" | "staff" };

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** A salted hash of the visitor's address: enough to rate-limit, not to identify. */
export function ipHash(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  return sha256(`${process.env.DATABASE_URL ?? process.env.DB_PASSWORD ?? ""}:${ip}`);
}

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = await derive(password, Buffer.from(salt, "hex"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function ownerPasswordMatches(password: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return timingSafeEqual(Buffer.from(sha256(password)), Buffer.from(sha256(expected)));
}

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
/* Per username, whatever address the request claims to come from. */
const MAX_FAILURES_PER_USER = 30;

export type SignInResult =
  | { ok: true; token: string }
  | { ok: false; reason: "wrong-password" | "locked" };

export async function signIn(
  username: string,
  password: string,
  request: Request,
): Promise<SignInResult> {
  const user = username.trim().toLowerCase() || "owner";
  const key = `login:${ipHash(request)}`;
  const userKey = `login-user:${sha256(user)}`;
  const since = new Date(Date.now() - WINDOW_MS);
  const [failed] = await rows<{ hits: number }>(
    "SELECT hits FROM throttle WHERE k = ? AND window_start > ?",
    [key, since],
  );
  if (failed && failed.hits >= MAX_FAILURES) return { ok: false, reason: "locked" };
  const [targeted] = await rows<{ hits: number }>(
    "SELECT hits FROM throttle WHERE k = ? AND window_start > ?",
    [userKey, since],
  );
  if (targeted && targeted.hits >= MAX_FAILURES_PER_USER) return { ok: false, reason: "locked" };

  let adminId: number | null = null;
  let fingerprint = "";

  if (user === "owner") {
    if (ownerPasswordMatches(password)) {
      /* Changing ADMIN_PASSWORD signs the owner out everywhere. */
      fingerprint = sha256(`owner:${process.env.ADMIN_PASSWORD}`);
    }
  } else {
    const [admin] = await rows<{ id: number; pass_hash: string }>(
      "SELECT id, pass_hash FROM admins WHERE username = ? AND active = 1",
      [user],
    );
    if (admin && (await passwordMatches(password, admin.pass_hash))) {
      adminId = admin.id;
      fingerprint = sha256(admin.pass_hash);
    }
  }

  if (!fingerprint) {
    for (const k of [key, userKey]) {
      await run(
        `INSERT INTO throttle (k, hits, window_start) VALUES (?, 1, ?)
         ON DUPLICATE KEY UPDATE
           hits = IF(window_start > ?, hits + 1, 1),
           window_start = IF(window_start > ?, window_start, VALUES(window_start))`,
        [k, new Date(), since, since],
      );
    }
    return { ok: false, reason: "wrong-password" };
  }

  await run("DELETE FROM throttle WHERE k = ?", [key]);
  await run("DELETE FROM sessions WHERE expires_at < ?", [new Date()]);

  const token = randomBytes(32).toString("hex");
  await run(
    "INSERT INTO sessions (token_hash, admin_id, fingerprint, expires_at) VALUES (?, ?, ?, ?)",
    [sha256(token), adminId, fingerprint, new Date(Date.now() + ADMIN_COOKIE_MAX_AGE * 1000)],
  );
  return { ok: true, token };
}

export async function getAdmin(request: NextRequest): Promise<Admin | null> {
  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  if (!token) return null;

  const [session] = await rows<{ admin_id: number | null; fingerprint: string }>(
    "SELECT admin_id, fingerprint FROM sessions WHERE token_hash = ? AND expires_at > ?",
    [sha256(token), new Date()],
  );
  if (!session) return null;

  if (session.admin_id === null) {
    return session.fingerprint === sha256(`owner:${process.env.ADMIN_PASSWORD}`)
      ? { id: null, name: "Owner", role: "owner" }
      : null;
  }

  const [admin] = await rows<{ id: number; name: string; pass_hash: string }>(
    "SELECT id, name, pass_hash FROM admins WHERE id = ? AND active = 1",
    [session.admin_id],
  );
  return admin && session.fingerprint === sha256(admin.pass_hash)
    ? { id: admin.id, name: admin.name, role: "staff" }
    : null;
}

export async function signOut(request: NextRequest): Promise<void> {
  const token = request.cookies.get(ADMIN_COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const age = token ? ADMIN_COOKIE_MAX_AGE : 0;
  return `${ADMIN_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`;
}

/**
 * Wraps an admin API handler: signed-in only, same-origin for anything that
 * changes data, and database errors reported as 503.
 */
export function adminRoute(
  handler: (request: NextRequest, admin: Admin) => Promise<Response>,
) {
  return async (request: NextRequest): Promise<Response> => {
    try {
      if (request.method !== "GET" && !isSameOrigin(request)) {
        return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
      }
      const admin = await getAdmin(request);
      if (!admin) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
      return await handler(request, admin);
    } catch (error) {
      console.error("Admin API failed", error);
      return Response.json({ ok: false, error: "database" }, { status: 503 });
    }
  };
}
