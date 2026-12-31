import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { dbConfigured, rows } from "@/lib/db";
import { emailConfigured } from "@/lib/email";

export const dynamic = "force-dynamic";

/**
 * GET /api/health - TEMPORARY setup check for the Hostinger test site.
 * Reports only yes/no and versions, never settings. Remove before launch.
 */
export async function GET() {
  let database = "not-configured";
  if (dbConfigured()) {
    try {
      const [row] = await rows<{ v: string }>("SELECT VERSION() AS v");
      database = `ok ${row.v}`;
    } catch (error) {
      /* MySQL's message names the user and host, never the password. */
      const { code, message } = error as { code?: string; message?: string };
      database = `failed ${code ?? ""}: ${message ?? ""}`.slice(0, 200);
    }
  }

  /* Does a file written outside the app folder survive a redeploy? */
  let storage = "failed";
  try {
    const folder = path.join(homedir(), "hafiz-uploads");
    const marker = path.join(folder, "first-written.txt");
    await mkdir(folder, { recursive: true });
    await writeFile(marker, new Date().toISOString(), { flag: "wx" }).catch(() => {});
    storage = `ok, first written ${await readFile(marker, "utf8")}`;
  } catch {
    /* reported as failed */
  }

  return Response.json({
    database,
    storage,
    email: emailConfigured() ? "configured" : "not-configured",
    adminPassword: process.env.ADMIN_PASSWORD ? "set" : "missing",
  });
}
