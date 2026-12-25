import { canvasHub } from "@/server/canvas-hub";
import { guard } from "@/server/guard";

export async function GET(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  return Response.json({
    project: { id: canvasHub.projectId, name: canvasHub.projectName, open: canvasHub.studioOpen },
    selection: canvasHub.selection,
    artboards: canvasHub.list(),
  });
}
