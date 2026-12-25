import { readFile } from "node:fs/promises";
import path from "node:path";
import { guard } from "@/server/guard";

const DIR = path.join(process.cwd(), ".data", "shares");

export async function GET(
  req: Request,
  ctx: { params: Promise<{ token: string }> },
) {
  const refused = guard(req);
  if (refused) return refused;
  const { token } = await ctx.params;
  if (!/^[A-Za-z0-9_-]+$/.test(token)) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  try {
    const raw = await readFile(path.join(DIR, `${token}.json`), "utf8");
    return new Response(raw, { headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "not found" }, { status: 404 });
  }
}
