import { saveAsset } from "@/server/assets";
import { guard, readJson } from "@/server/guard";

/** The Import dialog stores one picture or font. */
export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<{ data?: string; mime?: string }>(req, 80_000_000);
  if (body instanceof Response) return body;
  if (typeof body.data !== "string" || typeof body.mime !== "string") return Response.json({ error: "data and mime are required" }, { status: 400 });
  try {
    return Response.json({ url: await saveAsset(Buffer.from(body.data, "base64"), body.mime) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Could not store the file" }, { status: 400 });
  }
}
