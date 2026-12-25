import { designTweaks, isDesignSource, parseDesign, resolvePath } from "../design/parse";
import { detectKind } from "../sandbox/compile";
import { parseTweaksSchema, schemaToMap } from "../tweaks";
import type { Artboard, ArtboardKind, ProjectFile, TweakMap, TweakSchema } from "../types";

/**
 * Turns files from Claude (a design canvas, an artifact, an export), or any set of pages, into boards.
 * Runs in the browser for the Import dialog and on the server for agents. Sources stay as written.
 */
export interface ImportFile {
  path: string;
  data: Uint8Array;
}

export interface ImportedBoard {
  title: string;
  kind: ArtboardKind;
  source: string;
  /** `<canvas folder>/<file>`: links between boards and re-imports go by it. */
  path?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tweaks: TweakMap;
  tweakSchema: TweakSchema;
  dcPath?: string;
}

export interface Imported {
  name: string;
  boards: ImportedBoard[];
  /** Only from this studio's own ZIP. */
  files: ProjectFile[];
  warnings: string[];
}

/** Stores an image or font once and returns the address boards use for it. */
export type SaveAsset = (data: Uint8Array, mime: string) => Promise<string>;

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif",
  svg: "image/svg+xml", ico: "image/x-icon", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
  mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav",
};
export const ASSET_TYPES = new Set(Object.values(MIME));
const PAGE = /\.(html?|jsx|tsx|svg|md|markdown|mermaid|mmd)$/i;
/** Everything an import may read. Agents pass folder paths, so nothing else is ever opened. */
export const IMPORTABLE = new RegExp(`(?:^|/)(?:canvas\\.json|[^/]+\\.(?:html?|jsx|tsx|css|m?js|md|markdown|mermaid|mmd|zip|${Object.keys(MIME).join("|")}))$`, "i");
export const SKIPPED = /(?:^|\/)(?:node_modules|__MACOSX|\.[^/]+)(?:\/|$)/;

const PAGE_GAP = 640;
const BOARD_GAP = 80;
const NAME_WIDTH = 1200;
const ext = (path: string) => /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? "";
const base = (path: string) => path.split("/").pop()!;
const dir = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "");
const text = (f: ImportFile) => new TextDecoder().decode(f.data).replace(/^\uFEFF/, "");
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback);
const size = (v: unknown, fallback: number, max: number) => Math.min(max, Math.max(40, num(v, fallback)));
const titleOf = (path: string) =>
  base(path).replace(/\.dc\.html$|\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim() || "Untitled";
const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 48) || "import";

/** Bytes that do not start like the type they claim are not stored under it. */
function mimeOf(f: ImportFile): string | null {
  const known = MIME[ext(f.path)];
  if (known) return known;
  const b = f.data;
  const head = String.fromCharCode(...b.slice(0, 12));
  if (head.startsWith("\x89PNG")) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (head.startsWith("GIF8")) return "image/gif";
  if (head.startsWith("RIFF") && head.endsWith("WEBP")) return "image/webp";
  if (head.startsWith("wOF2")) return "font/woff2";
  return null;
}

const MAX_UNZIPPED = 300_000_000;
const MAX_FILES = 3000;

/** Opens ZIPs; other files pass through. */
async function expand(files: ImportFile[]): Promise<ImportFile[]> {
  const out: ImportFile[] = [];
  let total = 0;
  const add = (f: ImportFile) => {
    total += f.data.length;
    if (total > MAX_UNZIPPED) throw new Error("These files are larger than 300 MB unpacked");
    if (out.length >= MAX_FILES) throw new Error(`More than ${MAX_FILES} files`);
    out.push(f);
  };
  for (const f of files) {
    const path = f.path.replace(/\\/g, "/").replace(/^\.?\//, "");
    if (SKIPPED.test(path)) continue;
    if (ext(path) !== "zip") {
      add({ path, data: f.data });
      continue;
    }
    const { default: JSZip } = await import("jszip"); // only when there is a ZIP
    const zip = await JSZip.loadAsync(f.data).catch(() => {
      throw new Error(`${base(path)} is not a readable ZIP file`);
    });
    for (const entry of Object.values(zip.files)) {
      const name = entry.name.replace(/\\/g, "/");
      if (entry.dir || SKIPPED.test(name) || name.split("/").includes("..") || ext(name) === "zip") continue;
      // The size a ZIP states can be false, so the count is of what really came out.
      add({ path: name, data: await entry.async("uint8array") });
    }
  }
  return out;
}

class Assets {
  private byPath = new Map<string, ImportFile>();
  private byName = new Map<string, ImportFile>();
  private byId = new Map<string, ImportFile>();
  private saved = new Map<ImportFile, Promise<string>>();
  missing = new Set<string>();

  constructor(files: ImportFile[], private save: SaveAsset) {
    for (const f of files) {
      this.byPath.set(f.path, f);
      if (!this.byName.has(base(f.path))) this.byName.set(base(f.path), f);
      // An uploaded picture is addressed as /_blob/<id>; exports name the file after that id.
      const id = /([a-f0-9]{16,})/i.exec(base(f.path))?.[1];
      if (id && mimeOf(f)) this.byId.set(id.toLowerCase(), f);
    }
  }

  file(ref: string, from: string): ImportFile | undefined {
    const blob = /\/?_blob\/([\w-]+)/.exec(ref)?.[1];
    if (blob) return this.byId.get(blob.toLowerCase());
    const path = resolvePath(ref, from);
    // "/x.png" is meant from the top of the site, which may be a folder inside what was dropped.
    return this.byPath.get(path) ?? this.byPath.get(ref.replace(/^\/|[?#].*$/g, "")) ?? this.byName.get(base(path));
  }

  async url(ref: string, from: string): Promise<string | null> {
    const f = this.file(ref, from);
    const mime = f && mimeOf(f);
    if (!f || !mime) return null;
    let url = this.saved.get(f);
    if (!url) this.saved.set(f, (url = this.save(f.data, mime)));
    return url;
  }

  /** Swap local addresses for stored ones. Web addresses, data URIs and links to pages stay. */
  async rewrite(source: string, from: string): Promise<string> {
    const refs = new Set<string>();
    const note = (raw: string | undefined) => {
      const ref = raw?.trim().replace(/&amp;/g, "&") ?? "";
      if (!ref || /^(?:[a-z][a-z\d+.-]*:|\/\/|#|\{)/i.test(ref) || ref.includes("{{")) return;
      if (/_blob\//.test(ref) || MIME[ext(ref.replace(/[?#].*$/, ""))]) refs.add(raw!.trim());
    };
    for (const m of source.matchAll(/\b(?:src|href|poster|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) note(m[1] ?? m[2]);
    for (const m of source.matchAll(/\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) for (const p of (m[1] ?? m[2])!.split(",")) note(p.trim().split(/\s+/)[0]);
    for (const m of source.matchAll(/url\(\s*(?:&quot;|["'])?([^"')]+?)(?:&quot;|["'])?\s*\)/gi)) note(m[1]);
    for (const m of source.matchAll(/["'`](\/?_blob\/[\w-]+)["'`]/g)) note(m[1]);
    let out = source;
    // Longest first, so "a.png" cannot eat part of "img/a.png".
    for (const ref of [...refs].sort((a, b) => b.length - a.length)) {
      const url = await this.url(ref.replace(/&amp;/g, "&"), from);
      if (!url) this.missing.add(ref);
      else out = out.replace(new RegExp(`(["'(\\s=,;]|^)${ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=["')\\s&,?#]|$)`, "g"), (_, lead: string) => lead + url);
    }
    return out;
  }
}

/** Put a page's own stylesheets and scripts inside it: a board is one document. */
async function inlineParts(html: string, from: string, assets: Assets): Promise<string> {
  let out = html;
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || !/stylesheet/i.test(tag) || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) continue;
    const css = assets.file(href, from);
    if (!css) assets.missing.add(href);
    else {
      const body = await assets.rewrite(text(css), css.path);
      out = out.replace(tag, () => `<style>\n${body.replace(/<\/style/gi, "<\\/style")}\n</style>`);
    }
  }
  for (const [tag, open] of html.matchAll(/(<script\b[^>]*>)\s*<\/script>/gi)) {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(open!)?.[1];
    if (!src || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(src)) continue;
    const js = assets.file(src, from);
    if (!js) assets.missing.add(src);
    else {
      const attrs = open!.replace(/\s*\bsrc\s*=\s*["'][^"']+["']/i, "").replace(/\s+(?:async|defer)\b(?:=(?:""|''))?/gi, "");
      const block = `${attrs}\n${text(js).replace(/<\/(script)/gi, "<\\/$1")}\n</script>`;
      // A deferred script waits for the page. An inline one runs at once, so it goes to the end.
      const late = /\sdefer\b/i.test(open!) && /<\/body>/i.test(out);
      out = late ? out.replace(tag, "").replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${block}\n</body>`) : out.replace(tag, () => block);
    }
  }
  return out;
}

const plain = (kind: ArtboardKind, b: Partial<ImportedBoard> & { source: string; title: string }): ImportedBoard => ({
  kind, x: 0, y: 0, width: 1280, height: 800, tweaks: {}, tweakSchema: {}, ...b,
});

async function toBoard(f: ImportFile, folder: string, root: string, assets: Assets): Promise<ImportedBoard> {
  const raw = text(f);
  const path = `${folder}/${f.path.slice(root.length)}`;
  if (/\.html?$/i.test(f.path) && isDesignSource(raw)) {
    const doc = parseDesign(raw);
    const schema = designTweaks(doc.props);
    return plain("design", {
      title: doc.title || titleOf(f.path),
      source: await assets.rewrite(raw, f.path),
      path,
      width: size(doc.preview?.width, 1280, 4000),
      height: size(doc.preview?.height, 800, 8000),
      tweakSchema: schema,
      tweaks: schemaToMap(schema),
    });
  }
  const kind = /\.html?$/i.test(f.path) ? (detectKind(raw) === "dc" ? "dc" : "html") : detectKind(raw, { mmd: "mermaid", md: "markdown" }[ext(f.path)] ?? ext(f.path).replace("tsx", "jsx"));
  const source = kind === "html" ? await assets.rewrite(await inlineParts(raw, f.path, assets), f.path) : await assets.rewrite(raw, f.path);
  const schema = kind === "html" ? parseTweaksSchema(source) : {};
  const named = kind === "html" ? /<title[^>]*>([^<]*)<\/title>/i.exec(raw)?.[1]?.trim() : "";
  return plain(kind, {
    title: named || titleOf(f.path), source, path, tweakSchema: schema, tweaks: schemaToMap(schema),
    ...(kind === "markdown" ? { width: 800, height: 1000 } : {}),
  });
}

/** Rows of boards, for files that say nothing about where they belong. */
function grid(boards: ImportedBoard[], y0 = 0): ImportedBoard[] {
  const widest = Math.max(4200, ...boards.map((b) => b.width));
  let x = 0, y = y0, row = 0;
  return boards.map((b) => {
    if (x > 0 && x + b.width > widest) [x, y, row] = [0, y + row + BOARD_GAP + 40, 0];
    const at = { ...b, x, y };
    x += b.width + BOARD_GAP;
    row = Math.max(row, b.height);
    return at;
  });
}

type Json = Record<string, unknown>;
const rec = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});

export const NOTE_FONT: Record<string, number> = { s: 16, m: 24, l: 40, xl: 64, title1: 96, title2: 56, page: 160 };

function noteBoard(n: Json): ImportedBoard | null {
  const kind = String(n.kind ?? "sticky");
  const body = String(n.text ?? "");
  const shape = kind === "rect" || kind === "oval" || kind === "section";
  // Pen strokes, arrows and pasted pictures carry geometry this canvas has no object for.
  if (!body && !shape) return null;
  if (!["sticky", "text", "link"].includes(kind) && !shape && !kind.startsWith("title")) return null;
  const font = typeof n.size === "number" ? Math.min(400, Math.max(8, n.size)) : NOTE_FONT[kind] ?? NOTE_FONT[String(n.size)] ?? 24;
  const lines = body.split("\n");
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const width = size(n.w, Math.min(num(n.maxW, 900), Math.ceil(longest * font * 0.6) + font), 8000);
  const perLine = Math.max(1, Math.floor((width - 32) / (font * 0.52)));
  const rows = lines.reduce((sum, l) => sum + Math.max(1, Math.ceil(l.length / perLine)), 0);
  const tweaks: TweakMap = { style: kind.startsWith("title") ? "title" : shape ? kind : "sticky", size: font };
  for (const key of ["color", "fill"]) if (typeof n[key] === "string" && /^(#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d\s,.%/deg]+\))$/i.test(n[key] as string)) tweaks[key] = n[key] as string;
  if (n.bold === true) tweaks.bold = true;
  if (n.italic === true) tweaks.italic = true;
  return plain("note", {
    title: (lines[0] || "Note").slice(0, 60), source: body,
    x: num(n.x, 0), y: num(n.y, 0), width, height: size(n.h, Math.ceil(rows * font * 1.35) + (kind.startsWith("title") ? 8 : 32), 8000), tweaks,
  });
}

/** Lays a canvas's pages out side by side and in rows, each under its name, because this canvas is one space. */
async function fromDesignCanvas(canvas: Json, root: string, folder: string, files: ImportFile[], assets: Assets, warnings: string[]) {
  const entries = rec(canvas.boards);
  const pages = (Array.isArray(canvas.pages) ? canvas.pages : []).map(rec).filter((p) => typeof p.id === "string");
  const first = String(pages[0]?.id ?? "");
  const pageOf = (e: Json) => (pages.some((p) => p.id === e.page) ? String(e.page) : first);
  const byPage = new Map<string, ImportedBoard[]>([[first, []], ...pages.map((p): [string, ImportedBoard[]] => [String(p.id), []])]);

  const listed = new Set<string>();
  const absent: string[] = [];
  const order = [...new Set([...(Array.isArray(canvas.order) ? canvas.order.map(String) : []), ...Object.keys(entries)])];
  for (const name of order) {
    if (!entries[name] || listed.has(name)) continue;
    listed.add(name);
    const file = files.find((f) => f.path === root + name);
    if (!file) {
      absent.push(name);
      continue;
    }
    const e = rec(entries[name]);
    const b = await toBoard(file, folder, root, assets);
    byPage.get(pageOf(e))!.push({
      ...b,
      title: typeof e.title === "string" && e.title ? e.title : b.title,
      x: num(e.x, 0), y: num(e.y, 0), width: size(e.w, b.width, 8000), height: size(e.h, b.height, 20000),
    });
  }
  // The canvas shows design files it does not list too; they go below the first page's boards.
  const loose = files.filter((f) => f.path.startsWith(root) && /\.dc\.html$/i.test(f.path) && !listed.has(f.path.slice(root.length)) && !f.path.slice(root.length).startsWith("ds/"));
  if (loose.length) {
    const at = byPage.get(first)!;
    const below = at.length ? Math.max(...at.map((b) => b.y + b.height)) + 160 : 0;
    at.push(...grid(await Promise.all(loose.map((f) => toBoard(f, folder, root, assets))), below));
  }
  let dropped = 0;
  for (const [id, raw] of Object.entries(rec(canvas.notes))) {
    const n = rec(raw);
    const note = noteBoard(n);
    if (note) byPage.get(pageOf(n))!.push({ ...note, path: `${folder}/notes/${id}` });
    else dropped++;
  }
  if (absent.length) {
    warnings.push(`${absent.length} board${absent.length === 1 ? " is" : "s are"} on the canvas but not in the files: ${absent.slice(0, 5).join(", ")}${absent.length > 5 ? "…" : ""}`);
  }
  if (dropped) warnings.push(`${dropped} drawn shape${dropped === 1 ? "" : "s"} (lines, arrows, pen, pictures) not brought over`);

  const out: ImportedBoard[] = [];
  const spans = [...byPage].filter(([, boards]) => boards.length).map(([id, boards]) => {
    const left = Math.min(...boards.map((b) => b.x));
    const up = Math.min(...boards.map((b) => b.y));
    return { id, boards, left, up, w: Math.max(pages.length > 1 ? NAME_WIDTH : 0, Math.max(...boards.map((b) => b.x + b.width)) - left), h: Math.max(...boards.map((b) => b.y + b.height)) - up };
  });
  // About as wide as a screen, so the whole canvas can be seen at once.
  const widest = Math.max(...spans.map((s) => s.w), Math.sqrt(1.6 * spans.reduce((sum, s) => sum + (s.w + PAGE_GAP) * (s.h + PAGE_GAP), 0)));
  let [x, top, row] = [0, 0, 0];
  for (const { id, boards, left, up, w, h } of spans) {
    if (x > 0 && x + w > widest) [x, top, row] = [0, top + row + PAGE_GAP, 0];
    let y = top;
    if (pages.length > 1) {
      const name = String(pages.find((p) => p.id === id)?.name ?? "Page");
      out.push(plain("note", { title: name, source: name, path: `${folder}/pages/${id}`, x, y, width: Math.max(NAME_WIDTH, w), height: 220, tweaks: { style: "page", size: NOTE_FONT.page! } }));
      y += 300;
    }
    // Claude's canvases often repeat the page name as a heading on the page.
    const own = (b: ImportedBoard) => pages.length > 1 && b.kind === "note" && b.tweaks.style === "title" && b.source.trim() === String(pages.find((p) => p.id === id)?.name).trim();
    out.push(...boards.filter((b) => !own(b)).map((b) => ({ ...b, x: b.x - left + x, y: b.y - up + y })));
    row = Math.max(row, y - top + h);
    x += w + PAGE_GAP;
  }
  return out;
}

/** This studio's own ZIP: `canvas.json` holds the boards themselves. */
async function fromOwnZip(canvas: Json, input: ImportFile[], save: SaveAsset): Promise<Pick<Imported, "boards" | "files">> {
  // Pictures travel in assets/; stored again, they usually get the same address.
  const moved = new Map<string, string>();
  for (const f of input) {
    const mime = /(?:^|\/)assets\/[\w.-]+$/.test(f.path) ? mimeOf(f) : null;
    if (mime) moved.set(`/api/asset/${base(f.path)}`, await save(f.data, mime));
  }
  const local = (source: string) => source.replace(/\/api\/asset\/[\w.-]+/g, (url) => moved.get(url) ?? url);
  const kinds: ArtboardKind[] = ["html", "react", "svg", "markdown", "mermaid", "dc", "design", "note"];
  const boards = (canvas.artboards as Partial<Artboard>[])
    .filter((b) => b && typeof b.source === "string" && kinds.includes(b.kind as ArtboardKind))
    .map((b) => ({
      ...plain(b.kind!, { title: String(b.title ?? "Untitled"), source: local(b.source!) }),
      ...(b.path ? { path: String(b.path) } : {}),
      ...(b.dcPath ? { dcPath: String(b.dcPath) } : {}),
      x: num(b.x, 0), y: num(b.y, 0), width: size(b.width, 1280, 8000), height: size(b.height, 800, 20000),
      tweaks: rec(b.tweaks) as TweakMap, tweakSchema: rec(b.tweakSchema) as TweakSchema,
    }));
  const files = (Array.isArray(canvas.files) ? canvas.files : []).map(rec)
    .filter((f) => typeof f.path === "string" && typeof f.content === "string")
    .map((f) => ({ path: String(f.path), content: String(f.content), updatedAt: Date.now() }));
  return { boards, files };
}

/**
 * Where an import goes: beside what is there. A file imported before replaces its board, which stays
 * where the user put it.
 */
export function placeImport<T extends { id: string; path?: string; x: number; y: number; width: number }>(
  now: T[],
  boards: ImportedBoard[],
): { fresh: ImportedBoard[]; again: { board: T; next: ImportedBoard }[] } {
  const known = new Map(now.filter((b) => b.path).map((b) => [b.path!, b]));
  const again = boards.flatMap((next) => {
    const board = next.path ? known.get(next.path) : undefined;
    return board ? [{ board, next }] : [];
  });
  const anchor = again[0];
  const left = Math.min(...boards.map((b) => b.x));
  const top = Math.min(...boards.map((b) => b.y));
  const dx = anchor ? anchor.board.x - anchor.next.x : now.length ? Math.max(...now.map((b) => b.x + b.width)) + 400 - left : 0;
  const dy = anchor ? anchor.board.y - anchor.next.y : now.length ? Math.min(...now.map((b) => b.y)) - top : 0;
  const old = new Set(again.map((a) => a.next));
  return { fresh: boards.filter((b) => !old.has(b)).map((b) => ({ ...b, x: b.x + dx, y: b.y + dy })), again };
}

type Placed = { x: number; y: number; path?: string };
const folderOf = (b: Placed) => b.path?.split("/")[0];

/** The page a board is on: the nearest page name above it and to its left. */
export function pageOf<T extends Placed>(b: Placed, headings: T[]): T | undefined {
  return headings.filter((h) => folderOf(h) === folderOf(b) && h.y <= b.y && h.x <= b.x).sort((p, q) => q.y - p.y || q.x - p.x)[0];
}

const key = (s: string) => decodeURIComponentSafe(s).replace(/\.dc\.html$|\.html?$/i, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const decodeURIComponentSafe = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The board a link inside another board leads to: by file, else by name ("Pricing.html" finds “Pricing”). */
export function linkedBoard<T extends { title: string; path?: string }>(boards: T[], from: T, href: string): T | undefined {
  const file = href.replace(/[?#].*$/, "");
  if (from.path) {
    const path = resolvePath(file, from.path);
    const hit = boards.find((b) => b.path === path || b.path === `${path}.dc.html`);
    if (hit) return hit;
  }
  const name = key(base(file));
  return name ? boards.find((b) => b !== from && (key(b.title) === name || (b.path && key(base(b.path)) === name))) : undefined;
}

function parseJson(f: ImportFile): Json {
  try {
    return rec(JSON.parse(text(f)));
  } catch {
    return {};
  }
}

export async function importFiles(input: ImportFile[], save: SaveAsset, name = ""): Promise<Imported> {
  const files = await expand(input);
  const assets = new Assets(files, save);
  const warnings: string[] = [];
  const done = (r: { name: string; boards: ImportedBoard[]; files?: ProjectFile[] }): Imported => {
    if (!r.boards.length) throw new Error("No pages found. Import takes a Claude design or artifact: HTML, JSX, TSX, SVG, Markdown, Mermaid, or a ZIP or folder of them.");
    const lost = [...assets.missing].filter((m) => !/support\.js$/.test(m));
    if (lost.length) warnings.unshift(`${lost.length} picture${lost.length === 1 ? "" : "s"} or file${lost.length === 1 ? "" : "s"} missing: ${lost.slice(0, 3).join(", ")}${lost.length > 3 ? "…" : ""}`);
    return { files: [], ...r, warnings };
  };

  for (const f of files.filter((x) => base(x.path).toLowerCase() === "canvas.json").sort((a, b) => a.path.length - b.path.length)) {
    const canvas = parseJson(f);
    if (Array.isArray(canvas.artboards)) return done({ name: String(canvas.name ?? name ?? "Import"), ...(await fromOwnZip(canvas, files, save)) });
    if (!canvas.boards && !canvas.pages) continue;
    const title = String(canvas.title || name || "Claude design");
    return done({ name: title, boards: await fromDesignCanvas(canvas, dir(f.path), slug(title), files, assets, warnings) });
  }

  const pages = files.filter((f) => PAGE.test(f.path));
  const html = pages.filter((f) => /\.html?$/i.test(f.path));
  // Beside a page, SVG and Markdown files are its pictures and notes, not boards of their own.
  const chosen = html.length ? [...html, ...pages.filter((f) => /\.[jt]sx$/i.test(f.path))] : pages;
  const root = commonRoot(chosen.map((f) => f.path));
  const title = name || (chosen.length === 1 ? titleOf(chosen[0]!.path) : titleOf(root.replace(/\/$/, "")) || "Import");
  chosen.sort((a, b) => Number(/(^|\/)(index|main)\.[^/]+$/i.test(b.path)) - Number(/(^|\/)(index|main)\.[^/]+$/i.test(a.path)) || a.path.localeCompare(b.path));
  const boards: ImportedBoard[] = [];
  for (const f of chosen) boards.push(await toBoard(f, slug(title), root, assets));
  return done({ name: title, boards: grid(boards) });
}

function commonRoot(paths: string[]): string {
  if (!paths.length) return "";
  let root = dir(paths[0]!);
  while (root && !paths.every((p) => p.startsWith(root))) root = dir(root.slice(0, -1));
  return root;
}

/** One pasted piece of code as a file. */
export function pastedFile(code: string): ImportFile {
  const fence = /^\s*```(\w*)\n([\s\S]*?)\n```\s*$/.exec(code);
  const body = fence ? fence[2]! : code;
  const kind = isDesignSource(body) ? "design" : detectKind(body, fence?.[1]);
  const name = { design: "Pasted.dc.html", dc: "Pasted.dc.html", html: "Pasted.html", react: "Pasted.jsx", svg: "Pasted.svg", markdown: "Pasted.md", mermaid: "Pasted.mermaid", note: "Pasted.md" }[
    /^\s*(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|mindmap)\b/.test(body) ? "mermaid" : kind
  ];
  return { path: name, data: new TextEncoder().encode(body) };
}

/** A link only its owner can open: the server has no Claude sign-in, and must not pretend to. */
export function isClaudeLink(url: string): boolean {
  try {
    return /(^|\.)(claude\.ai|claude\.site|claudeusercontent\.com|anthropic\.com)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export const agentPrompt = (link: string) =>
  `Bring this Claude artifact onto my Anti-Canvas: ${link || "<link>"}
1. With the Claude artifacts connector, list its files, then read them with "paths" so they are saved to disk (index.html too for a plain artifact). For pictures addressed as /_blob/<id>, read those assets as well.
2. Call canvas_import with the folder they were saved in. Do not paste the files into this chat.`;
