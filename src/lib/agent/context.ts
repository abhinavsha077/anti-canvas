import { elide, outline, type LineRange } from "../edits";
import type { Artboard, ChatMessage, Project } from "../types";

/**
 * What the model is told each turn. The canvas is described once, in the newest message, so old
 * turns stay small: a long session costs about the same per request as a short one.
 */
const FULL_SOURCE = 60_000;
const NEAR = 40;
const HISTORY = 8;
const MANY = 40;

export function boardCode(p: Pick<Project, "files">, b: Artboard): string {
  return (b.dcPath ? p.files.find((f) => f.path === b.dcPath)?.content : undefined) ?? b.source;
}

export interface TurnTarget {
  boardId?: string;
  lines?: LineRange;
}

/** Boards whose code the request is about: the one named, selected or mentioned, else the only one. */
function boardsInQuestion(p: Project, request: string, target: TurnTarget): Artboard[] {
  const byId = (id: string | null | undefined) => p.artboards.filter((b) => b.id === id);
  if (target.boardId) return byId(target.boardId);
  const text = request.toLowerCase();
  const named = p.artboards.filter((b) => b.title.length > 2 && text.includes(b.title.toLowerCase()));
  const pinned = p.artboards.filter((b) => b.comments.some((c) => c.queued && !c.resolved && c.body));
  const direct = [...byId(p.selectedArtboardId), ...named];
  // Code of commented boards is worth its tokens only when the request is about the comments.
  const aboutNotes = !direct.length || /comment|note|pin|feedback|批注|笔记/i.test(request);
  const picked = [...new Set([...direct, ...(aboutNotes ? pinned : [])])].slice(0, 2);
  return picked.length ? picked : p.artboards.length === 1 ? p.artboards : [];
}

function sourceBlock(p: Project, b: Artboard, lines?: LineRange): string {
  const code = elide(boardCode(p, b));
  const all = code.split("\n");
  const where = b.dcPath ? `path="${b.dcPath}"` : `board="${b.id}"`;
  if (lines && code.length > 12_000) {
    const from = Math.max(1, lines.start - NEAR);
    const to = Math.min(all.length, lines.end + NEAR);
    return `<source ${where} lines="${from}-${to} of ${all.length}">\n${all.slice(from - 1, to).join("\n")}\n</source>`;
  }
  if (code.length > FULL_SOURCE) {
    return `<source ${where} outline="too long to show: ask the user to select the lines to change">\n${outline(code)}\n</source>`;
  }
  return `<source ${where}>\n${code}\n</source>`;
}

export function buildContext(p: Project, request: string, target: TurnTarget = {}): string {
  const boards = boardsInQuestion(p, request, target);
  const full = (b: Artboard) => `${b.id} | ${b.title} | ${b.kind} | ${b.width}x${b.height}${b.error ? ` | ERROR: ${b.error}` : ""}`;
  const out = [`boards (id | title | kind | size):`];
  if (p.artboards.length <= MANY) out.push(...p.artboards.map(full));
  else {
    // An imported canvas can hold hundreds: details only for what the request is about.
    const detailed = p.artboards.filter((b) => b.error || boards.includes(b));
    const rest = p.artboards.filter((b) => !detailed.includes(b) && b.kind !== "note");
    out.push(...detailed.map(full), `others (id title): ${rest.map((b) => `${b.id} ${b.title.slice(0, 40)}`).join(", ")}`);
  }
  if (!p.artboards.length) out.push("none yet");

  const selected = p.artboards.find((b) => b.id === p.selectedArtboardId);
  if (selected) {
    out.push(`selected: ${selected.id}`);
    if (p.selectedSelector && !target.lines) {
      const html = elide(p.selectedHtml ?? "").slice(0, 500);
      out.push(`selected element: <${p.selectedTag ?? "?"}> at ${p.selectedSelector}, containing: ${html}`);
    }
  }
  const comments = p.artboards.flatMap((b) =>
    b.comments
      .filter((c) => c.queued && !c.resolved && c.body)
      .map((c) => `${c.id} on ${b.id}${c.selector ? ` at ${c.selector}` : ""}: ${c.body}`),
  );
  if (comments.length) out.push("open comments:", ...comments);
  if (p.designSystem?.tokens.length) {
    out.push(`design tokens to use (${p.designSystem.name}): ${p.designSystem.tokens.map((t) => `${t.name}=${t.value}`).join(", ")}`);
  }
  for (const b of boards) out.push(sourceBlock(p, b, target.lines));
  if (target.lines && boards[0]) {
    const picked = elide(boardCode(p, boards[0])).split("\n").slice(target.lines.start - 1, target.lines.end).join("\n");
    out.push(`<selected-code>\n${picked}\n</selected-code>\nChange only the selected code unless the request cannot work without more.`);
  }
  return `<canvas>\n${out.join("\n")}\n</canvas>\n\n${request}`;
}

const BLOCKS = /<(artboard|dc-write|dc-set-props|file|edit)\b([^>]*)>[\s\S]*?<\/\1>/gi;
const titleIn = (attrs: string) => /\b(?:title|board|path)=["']([^"']+)["']/i.exec(attrs)?.[1] ?? "";
const DONE: Record<string, string> = {
  artboard: "Drew",
  "dc-write": "Wrote component",
  "dc-set-props": "Set props on",
  file: "Wrote file",
  edit: "Edited",
};

/** A reply without its code, for the chat panel and for later turns. */
export function withoutCode(content: string, ended = false): string {
  return content
    .replace(BLOCKS, (_, tag: string, attrs: string) => `\n[${DONE[tag.toLowerCase()]} ${titleIn(attrs)}]\n`)
    .replace(/<resolve-comment\b[^>]*\/?>/gi, "")
    .replace(/<(artboard|dc-write|dc-set-props|file|edit)\b([^>]*)(>[\s\S]*)?$/i, (_, _tag, attrs: string) => `\n[${ended ? "Did not finish" : "Working on"} ${titleIn(attrs) || "the canvas"}${ended ? "" : "…"}]`)
    .replace(/<\/?[a-z-]*$/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Earlier turns, code removed. The canvas block already shows the result of that code. */
export function recentHistory(messages: ChatMessage[]): { role: "user" | "assistant"; content: string }[] {
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of messages) {
    const content = m.role === "assistant" ? withoutCode(m.content) : m.content;
    if (m.role === "system" || !content.trim()) continue;
    turns.push({ role: m.role, content: content.length > 4000 ? `${content.slice(0, 4000)}…` : content });
  }
  // Drop old turns in steps rather than one by one, so the start stays the same and remains cached.
  const skip = Math.max(0, Math.ceil((turns.length - HISTORY * 2) / HISTORY) * HISTORY);
  const kept = turns.slice(skip);
  while (kept[0]?.role === "assistant") kept.shift();
  return kept;
}
