/**
 * Find/replace edits: the cheap way for any agent to change a board.
 * Shared by the in-app chat, the MCP endpoint and the REST routes. No DOM, no Node APIs.
 */
export interface Edit {
  find: string;
  replace: string;
  all?: boolean;
}

export interface LineRange {
  start: number;
  end: number;
}

export interface EditResult {
  source: string;
  /** 1-based line ranges that changed, in the new source. */
  ranges: LineRange[];
  errors: string[];
}

const lineAt = (s: string, index: number) => s.slice(0, index).split("\n").length;

/** Locate `find` ignoring leading/trailing whitespace on each line. Models often get indentation wrong. */
function looseMatches(source: string, find: string): { from: number; to: number }[] {
  const want = find.trim().split("\n").map((l) => l.trim());
  if (!want[0]) return [];
  const lines = source.split("\n");
  const starts: number[] = [];
  let offset = 0;
  for (const l of lines) {
    starts.push(offset);
    offset += l.length + 1;
  }
  const out: { from: number; to: number }[] = [];
  for (let i = 0; i + want.length <= lines.length; i++) {
    if (!want.every((w, j) => lines[i + j]!.trim() === w)) continue;
    const last = i + want.length - 1;
    const indent = lines[i]!.length - lines[i]!.trimStart().length;
    out.push({ from: starts[i]! + indent, to: starts[last]! + lines[last]!.trimEnd().length });
  }
  return out;
}

/** Applies edits in order. A failed edit is reported and skipped; the others still apply. */
export function applyEdits(source: string, edits: Edit[]): EditResult {
  let cur = source;
  const errors: string[] = [];
  let ranges: LineRange[] = [];

  edits.forEach((edit, n) => {
    const label = edits.length > 1 ? `edit ${n + 1}: ` : "";
    if (!edit.find) {
      errors.push(`${label}"find" is empty`);
      return;
    }
    let hits: { from: number; to: number }[] = [];
    for (let at = cur.indexOf(edit.find); at !== -1; at = cur.indexOf(edit.find, at + edit.find.length)) {
      hits.push({ from: at, to: at + edit.find.length });
    }
    if (hits.length === 0) hits = looseMatches(cur, edit.find);
    if (hits.length === 0) {
      errors.push(`${label}text not found: ${JSON.stringify(edit.find.slice(0, 80))}`);
      return;
    }
    if (hits.length > 1 && !edit.all) {
      const at = hits.slice(0, 6).map((h) => lineAt(cur, h.from)).join(", ");
      errors.push(`${label}matches ${hits.length} places (lines ${at}); add context or set all`);
      return;
    }
    // Back to front so earlier offsets stay valid.
    for (const hit of [...hits].reverse()) {
      const start = lineAt(cur, hit.from);
      const removed = cur.slice(hit.from, hit.to).split("\n").length;
      const added = edit.replace.split("\n").length;
      cur = cur.slice(0, hit.from) + edit.replace + cur.slice(hit.to);
      const shift = added - removed;
      ranges = ranges.map((r) => (r.start > start ? { start: r.start + shift, end: r.end + shift } : r));
      ranges.push({ start, end: start + added - 1 });
    }
  });

  return { source: cur, ranges: ranges.sort((a, b) => a.start - b.start), errors };
}

/** Replace a 1-based inclusive line range. */
export function replaceLines(source: string, start: number, end: number, code: string): string {
  const lines = source.split("\n");
  const from = Math.min(Math.max(1, Math.floor(start)), lines.length + 1);
  const to = Math.min(Math.max(from - 1, Math.floor(end)), lines.length);
  lines.splice(from - 1, to - from + 1, ...code.split("\n"));
  return lines.join("\n");
}

/** The single span that differs between two sources, as lines of `next`. */
export function changedLines(prev: string, next: string): LineRange | null {
  if (prev === next) return null;
  const a = prev.split("\n");
  const b = next.split("\n");
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { start: head + 1, end: Math.max(head + 1, b.length - tail) };
}

const DATA_URI = /data:[\w/+.-]+;base64,[A-Za-z0-9+/=]{200,}/g;
const ELIDED = /data:elided-(\d+)/g;

/** Embedded images cost thousands of tokens and mean nothing to a model: swap them for short markers. */
export function elide(source: string): string {
  let n = 0;
  return source.replace(DATA_URI, () => `data:elided-${n++}`);
}

/** Put embedded images back after a model edited the elided text. */
export function unelide(text: string, original: string): string {
  const uris = original.match(DATA_URI) ?? [];
  return text.replace(ELIDED, (m, i: string) => uris[Number(i)] ?? m);
}

/** Edit through the elided view, so `find` strings copied from it match. */
export function editElided(source: string, edits: Edit[]): EditResult {
  const res = applyEdits(elide(source), edits);
  return { ...res, source: unelide(res.source, source) };
}

/** Structure of a long source in a few lines: headings, sections, ids, functions, style and script blocks. */
export function outline(source: string, max = 60): string {
  const out: string[] = [];
  source.split("\n").forEach((line, i) => {
    if (out.length >= max) return;
    const m =
      /<(?:section|header|main|footer|nav|article|aside|style|script|h[1-3])\b[^>]*>[^<]{0,50}/i.exec(line) ??
      /<\w+[^>]*\s(?:id|data-section)=["'][^"']+["']/i.exec(line) ??
      /^\s*(?:export\s+(?:default\s+)?)?(?:function|class|const)\s+[A-Z]\w*/.exec(line) ??
      /^#{1,3} .+/.exec(line);
    if (m) out.push(`${i + 1}: ${m[0].trim().slice(0, 100)}`);
  });
  return out.join("\n");
}
