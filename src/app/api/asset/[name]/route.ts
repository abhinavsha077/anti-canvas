import { readAsset } from "@/server/assets";
import { guardHost } from "@/server/guard";

/** Boards load these from frames without an origin, so any origin may read them; names cannot be guessed. */
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const refused = guardHost(req);
  if (refused) return refused;
  const hit = await readAsset((await params).name);
  if (!hit) return new Response("Not found", { status: 404 });
  return new Response(hit.data, {
    headers: {
      "content-type": hit.mime,
      "cache-control": "public, max-age=31536000, immutable",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
      // An SVG opened on its own must not run scripts as this site.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
}
