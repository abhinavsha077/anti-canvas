import { canvasHub } from "@/server/canvas-hub";
import { guard, readJson } from "@/server/guard";
import { editElided, replaceLines, type Edit } from "@/lib/edits";

interface Body {
  artboard_id: string;
  edits?: Edit[];
  target_range?: { start_line: number; end_line: number };
  replacement_code?: string;
  author?: string;
}

/** Find/replace edits, a line range, or a full replacement. */
export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<Body>(req);
  if (body instanceof Response) return body;
  const board = canvasHub.find(body.artboard_id);
  if (!board) return Response.json({ error: "Artboard not found" }, { status: 404 });

  let source: string;
  let errors: string[] = [];
  if (Array.isArray(body.edits) && body.edits.every((e) => typeof e?.find === "string" && typeof e?.replace === "string")) {
    ({ source, errors } = editElided(board.source, body.edits));
  } else if (typeof body.replacement_code === "string") {
    const { start_line, end_line } = body.target_range ?? {};
    if (body.target_range && !(Number(start_line) >= 1 && Number(end_line) >= Number(start_line))) {
      return Response.json({ error: "target_range needs 1 <= start_line <= end_line" }, { status: 400 });
    }
    source = body.target_range ? replaceLines(board.source, start_line!, end_line!, body.replacement_code) : body.replacement_code;
  } else {
    return Response.json({ error: "Send edits, or replacement_code" }, { status: 400 });
  }
  if (source === board.source) return Response.json({ error: errors.join("; ") || "Nothing changed" }, { status: 422 });
  const res = await canvasHub.update(board, { source }, String(body.author ?? "REST client"), `edited “${board.title}”`);
  return Response.json({ artboard: res.board, render: res.render, errors });
}
