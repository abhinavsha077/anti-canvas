import type { ArtboardKind, TweakMap } from "../types";
import { detectKind } from "../sandbox/compile";
import { parsePropsAttr } from "../dc/parse";
import type { Edit } from "../edits";

export interface ParsedArtboard {
  title: string;
  kind: ArtboardKind;
  width: number;
  height: number;
  source: string;
  dcPath?: string;
  dcProps?: TweakMap;
}

export interface ParsedDcWrite {
  path: string;
  title: string;
  width: number;
  height: number;
  mount: boolean;
  source: string;
}

export interface ParsedDcSetProps {
  path: string;
  instance?: string;
  props: TweakMap;
}

export interface ParsedEdit {
  /** Artboard id or title, or a project file path. */
  target: string;
  edits: Edit[];
}

export interface ParsedCommand {
  /** Completed <edit> blocks, in order. Not idempotent: callers apply each once. */
  edits: ParsedEdit[];
  resolveCommentIds: string[];
  artboards: ParsedArtboard[];
  files: { path: string; content: string }[];
  dcWrites: ParsedDcWrite[];
  dcSetProps: ParsedDcSetProps[];
  prose: string;
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][\w:.-]*)=(["'])([\s\S]*?)\2/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) {
    out[m[1].toLowerCase()] = m[3];
  }
  return out;
}

function normalizeKind(raw: string | undefined, source: string): ArtboardKind {
  return detectKind(source, raw);
}

export function parseAgentOutput(text: string): ParsedCommand {
  const artboards: ParsedArtboard[] = [];
  const files: { path: string; content: string }[] = [];
  const resolveCommentIds: string[] = [];
  const dcWrites: ParsedDcWrite[] = [];
  const dcSetProps: ParsedDcSetProps[] = [];

  const boardRe = /<artboard\b([^>]*)>([\s\S]*?)<\/artboard>/gi;
  let m: RegExpExecArray | null;
  while ((m = boardRe.exec(text))) {
    const a = attrs(m[1]);
    const source = stripFence(m[2].trim());
    artboards.push({
      title: a.title || a.name || "Untitled",
      kind: normalizeKind(a.kind || a.type, source),
      width: num(a.width, 1280),
      height: num(a.height, 800),
      source,
      dcPath: a.src || a.path || a.dcpath,
      dcProps: a.props ? parsePropsAttr(a.props) : undefined,
    });
  }

  const fileRe = /<file\s+path=["']([^"']+)["'][^>]*>([\s\S]*?)<\/file>/gi;
  while ((m = fileRe.exec(text))) {
    files.push({ path: m[1], content: stripFence(m[2].trim()) });
  }

  const resRe = /<resolve-comment\s+id=["']([^"']+)["']\s*\/>/gi;
  while ((m = resRe.exec(text))) {
    resolveCommentIds.push(m[1]);
  }

  const writeRe = /<dc-write\b([^>]*)>([\s\S]*?)<\/dc-write>/gi;
  while ((m = writeRe.exec(text))) {
    const a = attrs(m[1]);
    dcWrites.push({
      path: a.path || a.filename || "Component.dc.html",
      title: a.title || a.name || basenameTitle(a.path || a.filename),
      width: num(a.width, 960),
      height: num(a.height, 640),
      mount: a.mount !== "false",
      source: stripFence(m[2].trim()),
    });
  }

  const setRe = /<dc-set-props\b([^>]*)>([\s\S]*?)<\/dc-set-props>/gi;
  while ((m = setRe.exec(text))) {
    const a = attrs(m[1]);
    dcSetProps.push({
      path: a.path || a.filename || "",
      instance: a.instance || a.artboard,
      props: parsePropsAttr(stripFence(m[2].trim()) || a.props || "{}"),
    });
  }

  const edits: ParsedEdit[] = [];
  const editRe = /<edit\b([^>]*)>([\s\S]*?)<\/edit>/gi;
  while ((m = editRe.exec(text))) {
    const a = attrs(m[1]);
    const pairs: Edit[] = [];
    const pairRe = /<find>([\s\S]*?)<\/find>\s*<replace(\s+all)?>([\s\S]*?)<\/replace>/gi;
    let q: RegExpExecArray | null;
    while ((q = pairRe.exec(m[2]))) {
      pairs.push({ find: trimLine(q[1]), replace: trimLine(q[3]), all: Boolean(q[2]) });
    }
    if (pairs.length) edits.push({ target: a.title || a.board || a.path || "", edits: pairs });
  }

  const prose = text
    .replace(/<artboard\b([^>]*)>([\s\S]*?)<\/artboard>/gi, "")
    .replace(/<edit\b([^>]*)>([\s\S]*?)<\/edit>/gi, "")
    .replace(/<file\s+path=["']([^"']+)["'][^>]*>([\s\S]*?)<\/file>/gi, "")
    .replace(/<resolve-comment\s+id=["']([^"']+)["']\s*\/>/gi, "")
    .replace(/<dc-write\b([^>]*)>([\s\S]*?)<\/dc-write>/gi, "")
    .replace(/<dc-set-props\b([^>]*)>([\s\S]*?)<\/dc-set-props>/gi, "")
    .trim();

  return { artboards, edits, files, resolveCommentIds, dcWrites, dcSetProps, prose };
}

/** Drop the line break next to a tag, keep indentation. */
function trimLine(s: string): string {
  return s.replace(/^\r?\n/, "").replace(/\r?\n[ \t]*$/, "");
}

function basenameTitle(path?: string): string {
  if (!path) return "Component";
  return path.replace(/^.*\//, "").replace(/\.dc\.html$/i, "");
}

/** Incremental parse while the model is still streaming — include an unclosed last artboard. */
export function parseStreaming(text: string): ParsedCommand {
  const complete = parseAgentOutput(text);
  const openedWrites = text.match(/<dc-write\b/gi)?.length ?? 0;
  if (complete.dcWrites.length < openedWrites) {
    const open = text.match(/<dc-write\b([^>]*)>([\s\S]*)$/i);
    if (open) {
      const a = attrs(open[1]);
      const source = stripFence(open[2].replace(/<\/dc-write>\s*$/i, "").trim());
      if (source) {
        complete.dcWrites.push({
          path: a.path || a.filename || "Streaming.dc.html",
          title: a.title || a.name || basenameTitle(a.path),
          width: num(a.width, 960),
          height: num(a.height, 640),
          mount: a.mount !== "false",
          source,
        });
      }
    }
  }
  const opened = text.match(/<artboard\b/gi)?.length ?? 0;
  if (complete.artboards.length === opened) return complete;

  const open = text.match(/<artboard\b([^>]*)>([\s\S]*)$/i);
  if (!open) return complete;
  const a = attrs(open[1]);
  const source = stripFence(open[2].replace(/<\/artboard>\s*$/i, "").trim());
  if (!source) return complete;
  complete.artboards.push({
    title: a.title || a.name || "Streaming",
    kind: normalizeKind(a.kind || a.type, source),
    width: num(a.width, 1280),
    height: num(a.height, 800),
    source,
  });
  return complete;
}

function num(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function stripFence(s: string): string {
  return s
    .replace(/^```(?:html|jsx|tsx|svg|markdown|md|mermaid)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();
}

export function layoutNewArtboards(
  existing: { x: number; y: number; width: number }[],
  incoming: ParsedArtboard[],
): { x: number; y: number }[] {
  const gap = 80;
  let cursorX = 80;
  let cursorY = 80;
  if (existing.length > 0) {
    const maxRight = Math.max(...existing.map((a) => a.x + a.width));
    cursorX = maxRight + gap;
    cursorY = Math.min(...existing.map((a) => a.y));
  }
  return incoming.map((board) => {
    const pos = { x: cursorX, y: cursorY };
    cursorX += board.width + gap;
    return pos;
  });
}
