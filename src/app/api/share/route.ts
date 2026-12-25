import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { guard, readJson } from "@/server/guard";
import type { Project } from "@/lib/types";

const DIR = path.join(process.cwd(), ".data", "shares");

export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const p = await readJson<Project>(req);
  if (p instanceof Response) return p;
  const valid =
    typeof p.name === "string" &&
    Array.isArray(p.artboards) &&
    p.artboards.length > 0 &&
    p.artboards.every((b) => typeof b?.id === "string" && typeof b.source === "string");
  if (!valid) return Response.json({ error: "Nothing to share" }, { status: 400 });
  // Whoever opens the link should not also get the chat, old versions or the author's notes.
  const snapshot = {
    ...p,
    messages: [],
    versions: [],
    themeUndo: [],
    themeRedo: [],
    artboards: p.artboards.map((b) => ({ ...b, comments: [], tweakUndo: [], tweakRedo: [] })),
  };
  await mkdir(DIR, { recursive: true });
  const token = nanoid(16);
  await writeFile(path.join(DIR, `${token}.json`), JSON.stringify(snapshot), "utf8");
  return Response.json({ token });
}
