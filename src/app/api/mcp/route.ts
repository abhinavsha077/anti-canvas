import { nanoid } from "nanoid";
import { canvasHub } from "@/server/canvas-hub";
import { guard, readJson } from "@/server/guard";
import { handleRpc, type RpcRequest } from "@/server/mcp";

export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<RpcRequest | RpcRequest[]>(req);
  if (body instanceof Response) return body;
  const origin = `http://${req.headers.get("host")}`;
  const batch = Array.isArray(body) ? body : [body];
  // A client that never sends its session back is one agent, not a new one on every call.
  const session = req.headers.get("mcp-session-id") ?? (batch.some((m) => m?.method === "initialize") ? nanoid(16) : "none");
  const replies = [];
  for (const msg of batch) {
    const reply = await handleRpc(msg, { session, origin });
    if (reply) replies.push(reply);
  }
  const headers = { "mcp-session-id": session };
  if (replies.length === 0) return new Response(null, { status: 202, headers });
  return Response.json(Array.isArray(body) ? replies : replies[0], { headers });
}

/** No server-initiated stream; the spec asks for 405. */
export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST, DELETE" } });
}

export function DELETE(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  canvasHub.leave(req.headers.get("mcp-session-id") ?? "");
  return new Response(null, { status: 204 });
}
