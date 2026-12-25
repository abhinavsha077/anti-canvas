import { canvasHub } from "@/server/canvas-hub";
import { guard, readJson } from "@/server/guard";
import type { SyncRequest } from "@/lib/agent/hub-types";

/** A studio tab reports its edits here. Agents should use /api/mcp. */
export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<SyncRequest>(req, 50_000_000);
  if (body instanceof Response) return body;
  if (!body.projectId || !body.clientId) return Response.json({ error: "projectId and clientId are required" }, { status: 400 });
  return Response.json(canvasHub.sync(body));
}
