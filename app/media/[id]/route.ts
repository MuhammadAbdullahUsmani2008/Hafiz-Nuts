import { dbConfigured, rows } from "@/lib/db";

/** Serves a product photo uploaded in the admin. A new upload gets a new id. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!dbConfigured() || !Number.isInteger(id)) return new Response(null, { status: 404 });

  const [photo] = await rows<{ data: Buffer }>("SELECT data FROM media WHERE id = ?", [id]);
  if (!photo) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
