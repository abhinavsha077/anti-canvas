import { canvasHub, type NewBoard } from "@/server/canvas-hub";
import { guard, readJson } from "@/server/guard";

export async function GET(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  return Response.json({ artboards: canvasHub.list() });
}

export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<NewBoard & { author?: string }>(req);
  if (body instanceof Response) return body;
  if (typeof body.title !== "string" || typeof body.code !== "string" || !body.code.trim()) {
    return Response.json({ error: "title and code are required" }, { status: 400 });
  }
  const artboard = canvasHub.create(body, String(body.author ?? "REST client"));
  return Response.json({ artboard, render: await canvasHub.awaitRender(artboard.id) });
}
