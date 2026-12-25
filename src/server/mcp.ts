import path from "node:path";
import { saveAsset } from "./assets";
import { canvasHub, type CanvasHub } from "./canvas-hub";
import { readImport } from "./import-path";
import TOOLS from "./mcp-tools.json";
import { TWENTYONE_COMPONENTS } from "@/lib/twentyone/catalog";
import { editElided, elide, outline, unelide, type Edit } from "@/lib/edits";
import { importFiles, pageOf } from "@/lib/import";
import type { ArtboardKind, TweakMap } from "@/lib/types";
import type { Actor, HubBoard } from "@/lib/agent/hub-types";

/**
 * MCP over HTTP. Replies are plain text, not JSON: an agent pays for every character, so each
 * answer carries only what the next step needs, and code never travels when a line range will do.
 */
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const READ_LIMIT = 24_000;

export interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
interface ToolResult {
  content: Content[];
  isError?: boolean;
}

const text = (t: string): ToolResult => ({ content: [{ type: "text", text: t }] });
const fail = (t: string): ToolResult => ({ content: [{ type: "text", text: t }], isError: true });
const lineCount = (s: string) => s.split("\n").length;

/** Past this many, a list names boards by page and leaves the details to `find`. */
const LONG_LIST = 40;

function listBoards(hub: CanvasHub, origin: string, agent: Actor, find = ""): string {
  const all = hub.list();
  const boards = all.filter((b) => b.kind !== "note");
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const out = [`${hub.projectName} · ${boards.length} board${boards.length === 1 ? "" : "s"}`];
  const shown = boards.filter((b) => words.every((w) => `${b.id} ${b.title} ${b.path ?? ""}`.toLowerCase().includes(w)));
  if (words.length && !shown.length) out.push(`none match "${find}"`);
  if (shown.length > LONG_LIST) {
    const pages = all.filter((b) => b.kind === "note" && b.tweaks.style === "page");
    const groups = Map.groupBy(shown, (b) => pageOf(b, pages)?.title ?? "");
    for (const [page, list] of groups) out.push(`${page ? `[${page}] ` : ""}${list.map((b) => `${b.id} ${b.title}`).join(", ")}`);
    out.push("Pass find for sizes and revisions.");
  } else for (const b of shown) out.push(`${b.id} | ${b.title} | ${b.kind} ${b.width}x${b.height} | ${lineCount(b.source)} lines | rev ${b.rev}`);
  const sel = hub.selection;
  const picked = sel && boards.find((b) => b.id === sel.id);
  const notes = all.filter((b) => b.kind === "note" && b.tweaks.style !== "page" && b.tweaks.style !== "title" && b.source.trim());
  if (notes.length && notes.length <= LONG_LIST) for (const n of notes) out.push(`note ${n.id}: ${n.source.replace(/\s+/g, " ").slice(0, 160)}`);
  if (picked) out.push(`selected: ${picked.id}${sel.selector ? ` → ${sel.selector}` : ""}`);
  for (const b of boards) if (b.error) out.push(`error in ${b.id}: ${b.error}`);
  for (const b of boards) {
    for (const c of b.comments) {
      if (!c.resolved && c.body) out.push(`comment ${c.id} on ${b.id}${c.selector ? ` (${c.selector})` : ""}: ${c.body}`);
    }
  }
  for (const { name, act } of hub.others(agent)) out.push(`${name} is working on ${act.board}`);
  if (!hub.studioOpen) out.push(`No studio tab is open. Ask the user to open ${origin}/studio/${hub.projectId}`);
  return out.join("\n");
}

const AGENTS: [RegExp, string][] = [
  [/^codex/i, "Codex"], [/^claude-code/i, "Claude Code"], [/^gemini-cli/i, "Gemini CLI"], [/^opencode/i, "OpenCode"],
  [/^antigravity/i, "Antigravity"], [/^cursor/i, "Cursor"], [/^windsurf/i, "Windsurf"], [/^visual studio code/i, "VS Code"],
];
/** The name the user knows the agent by, not its client library's. */
const agentLabel = (name = "Agent") => AGENTS.find(([re]) => re.test(name))?.[1] ?? name.slice(0, 40);

/** A line, or on a very long one the text around each match: imported designs are often a single line. */
function around(line: string, needle: string): string {
  if (line.length <= 400) return line;
  const low = line.toLowerCase();
  const spans: [number, number][] = [];
  for (let at = low.indexOf(needle); at >= 0 && spans.length < 6; at = low.indexOf(needle, at + needle.length)) {
    const from = Math.max(0, at - 160);
    const to = Math.min(line.length, at + needle.length + 160);
    const last = spans.at(-1);
    if (last && from <= last[1]) last[1] = to;
    else spans.push([from, to]);
  }
  if (!spans.length) return `${line.slice(0, 200)}…`;
  return spans.map(([from, to]) => `${from ? "…" : ""}${line.slice(from, to)}${to < line.length ? "…" : ""}`).join("\n");
}

function readBoard(b: HubBoard, args: Record<string, unknown>): string {
  if (typeof args.rev === "number" && args.rev === b.rev) return `unchanged (rev ${b.rev})`;
  const source = elide(b.source);
  const lines = source.split("\n");
  const knobs = Object.entries(b.tweakSchema)
    .filter(([k]) => !k.startsWith("fx"))
    .slice(0, 16)
    .map(([k, f]) => `${k}=${String(b.tweaks[k])}${f.options ? `[${f.options.join("|")}]` : f.type === "range" ? `[${f.min}..${f.max}]` : ""}`)
    .join(" ");
  const head = (range: string) => `${b.id} rev ${b.rev} · ${range} of ${lines.length} lines${knobs ? `\nknobs: ${knobs}` : ""}\n`;

  if (typeof args.find === "string" && args.find) {
    const needle = args.find.toLowerCase();
    const hits = lines.flatMap((l, i) => (l.toLowerCase().includes(needle) ? [i] : []));
    if (hits.length === 0) return `${b.id} rev ${b.rev}: "${args.find}" not found`;
    const show = new Set(hits.slice(0, 12).flatMap((i) => [i - 2, i - 1, i, i + 1, i + 2]));
    const body: string[] = [];
    let last = -2;
    for (const i of [...show].filter((i) => i >= 0 && i < lines.length).sort((x, y) => x - y)) {
      if (i !== last + 1) body.push(`— line ${i + 1}`);
      body.push(around(lines[i]!, needle));
      last = i;
    }
    return head(`${hits.length} match${hits.length === 1 ? "" : "es"}`) + body.join("\n");
  }

  const range = /^(\d+)\s*-\s*(\d+)$/.exec(String(args.lines ?? ""));
  if (range) {
    const from = Math.max(1, Number(range[1]));
    const to = Math.min(lines.length, Number(range[2]));
    return head(`${from}-${to}`) + lines.slice(from - 1, to).join("\n");
  }
  if (args.lines !== "all" && source.length > READ_LIMIT) {
    return `${head("outline")}${outline(source)}\nAsk for lines "a-b", find, or lines "all" (~${Math.round(source.length / 4)} tokens).`;
  }
  return head("all") + source;
}

/** Enough of the source to find the element it draws. */
const HINT = 400;
function readHints(b: HubBoard, args: Record<string, unknown>): string[] | undefined {
  if (typeof args.find === "string" && args.find) return [args.find.slice(0, HINT)];
  const from = /^(\d+)\s*-/.exec(String(args.lines ?? ""));
  return from ? [elide(b.source).split("\n").slice(Number(from[1]) - 1).join("\n").slice(0, HINT)] : undefined;
}

function renderNote(hub: CanvasHub, origin: string, r: { ok: boolean; error: string | null } | null): string {
  if (r?.error) return ` · RENDER ERROR: ${r.error}`;
  if (r) return " · rendered";
  return hub.studioOpen ? "" : ` · not drawn yet: no studio tab. Open ${origin}/studio/${hub.projectId}`;
}

export async function callTool(
  hub: CanvasHub,
  name: string,
  args: Record<string, unknown>,
  agent: Actor,
  origin: string,
): Promise<ToolResult> {
  if (name === "canvas_list") return text(listBoards(hub, origin, agent, typeof args.find === "string" ? args.find : ""));

  if (name === "canvas_import") {
    const target = String(args.path ?? "").trim();
    if (/^https?:/i.test(target)) return fail("path is a folder or file on this machine. For a claude.ai link, first save the artifact's files with the Claude artifacts connector, then pass that folder.");
    const folder = path.basename(target).replace(/\.[a-z0-9]+$/i, "");
    const found = await importFiles(await readImport(target), saveAsset, String(args.name ?? "") || (/^[\da-f-]{32,}$|^project$/i.test(folder) ? "" : folder));
    const { added, updated } = hub.importBoards(found, agent);
    const notes = found.boards.filter((b) => b.kind === "note").length;
    const lines = [`ok “${found.name}”: ${found.boards.length - notes} boards${notes ? `, ${notes} notes` : ""} (${added} new, ${updated} updated)`];
    if (found.warnings.length) lines.push(...found.warnings);
    if (found.warnings.some((w) => /_blob\//.test(w))) lines.push("Read those assets with the Claude artifacts connector into the same folder, then import it again: boards update in place.");
    if (!hub.studioOpen) lines.push(`No studio tab is open. Ask the user to open ${origin}/studio/${hub.projectId}`);
    return text(lines.join("\n"));
  }

  if (name === "canvas_block") {
    if (!args.id) {
      const q = String(args.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const hay = (c: (typeof TWENTYONE_COMPONENTS)[number]) => `${c.name} ${c.category} ${c.description}`.toLowerCase();
      const hits = TWENTYONE_COMPONENTS.filter((c) => q.some((w) => hay(c).includes(w)));
      return text((hits.length ? hits : TWENTYONE_COMPONENTS).map((c) => `${c.id}: ${c.description}`).join("\n"));
    }
    const block = TWENTYONE_COMPONENTS.find((c) => c.id === args.id);
    if (!block) return fail(`No block "${String(args.id)}". Have: ${TWENTYONE_COMPONENTS.map((c) => c.id).join(", ")}`);
    const b = hub.create({ title: String(args.title ?? block.name), code: block.code, kind: "react", width: 1200, height: 760, tweaks: block.tweaks }, agent);
    return text(`ok ${b.id} rev 1${renderNote(hub, origin, await hub.awaitRender(b.id))}`);
  }

  if (name === "canvas_write" && !args.id) {
    if (typeof args.code !== "string" || !args.code.trim()) return fail("code is required");
    const b = hub.create(
      {
        title: String(args.title ?? "Untitled"),
        code: args.code,
        kind: args.kind as ArtboardKind | undefined,
        width: args.width as number | undefined,
        height: args.height as number | undefined,
      },
      agent,
    );
    if (b.kind === "note") return text(`ok ${b.id} rev 1`);
    return text(`ok ${b.id} rev 1${renderNote(hub, origin, await hub.awaitRender(b.id))}`);
  }

  if (!TOOLS.some((t) => t.name === name)) return fail(`Unknown tool ${name}`);
  const board = hub.find(String(args.id ?? ""));
  if (!board) {
    const have = hub.list().map((b) => `${b.id} (${b.title})`).slice(0, 20).join(", ");
    return fail(`No board "${String(args.id ?? "")}". ${have ? `Have: ${have}` : "The canvas is empty."}`);
  }

  const size = (v: unknown, now: number) => (typeof v === "number" && v >= 100 && v <= 8000 ? Math.round(v) : now);

  switch (name) {
    case "canvas_read":
      hub.know(agent, board);
      hub.show(agent, { verb: "read", board: board.id, box: { x: board.x, y: board.y, width: board.width, height: board.height }, hints: readHints(board, args) });
      return text(readBoard(board, args));

    case "canvas_write": {
      if (typeof args.code !== "string" || !args.code.trim()) return fail("code is required");
      if (board.kind === "dc") return fail("This board is built from a component file; use canvas_edit.");
      if (hub.isStale(agent, board)) return fail(`${board.id} changed after you read it (now rev ${board.rev}, last by ${board.by}). Read it again, or use canvas_edit.`);
      const { board: b, render } = await hub.update(
        board,
        {
          source: unelide(args.code, board.source),
          ...(args.title ? { title: String(args.title) } : {}),
          ...(args.kind ? { kind: args.kind as ArtboardKind } : {}),
          width: size(args.width, board.width),
          height: size(args.height, board.height),
        },
        agent,
        `rewrote “${board.title}”`,
        undefined,
        { verb: "write" },
      );
      return text(`ok ${b.id} rev ${b.rev}${renderNote(hub, origin, render)}`);
    }

    case "canvas_edit": {
      const edits = (Array.isArray(args.edits) ? args.edits : []) as Edit[];
      if (edits.some((e) => typeof e?.find !== "string" || typeof e?.replace !== "string")) {
        return fail('each edit needs string "find" and "replace"');
      }
      const res = editElided(board.source, edits);
      if (edits.length && res.source === board.source && res.errors.length) {
        return fail(res.errors.join("\n") + (hub.isStale(agent, board) ? `\nThe board changed after you read it (now rev ${board.rev}, last by ${board.by}).` : ""));
      }
      const settled = new Set(Array.isArray(args.resolve) ? args.resolve.map(String) : []);
      const at = res.ranges.map((r) => (r.start === r.end ? `${r.start}` : `${r.start}-${r.end}`)).join(", ");
      const { board: b, render } = await hub.update(
        board,
        {
          ...(res.source !== board.source ? { source: res.source } : {}),
          ...(args.title ? { title: String(args.title) } : {}),
          ...(settled.size ? { comments: board.comments.map((c) => (settled.has(c.id) ? { ...c, resolved: true, queued: false } : c)) } : {}),
          width: size(args.width, board.width),
          height: size(args.height, board.height),
        },
        agent,
        at ? `edited “${board.title}” lines ${at}` : `updated “${board.title}”`,
        res.ranges.length ? { start: res.ranges[0]!.start, end: res.ranges.at(-1)!.end } : undefined,
        { hints: edits.slice(0, 5).map((e) => (e.replace.trim() ? e.replace : e.find).slice(0, HINT)) },
      );
      const skipped = res.errors.length ? `\nskipped: ${res.errors.join("; ")}` : "";
      return text(`ok ${b.id} rev ${b.rev}${at ? ` · lines ${at}` : ""}${renderNote(hub, origin, render)}${skipped}`);
    }

    case "canvas_tweak": {
      const values: TweakMap = {};
      const bad: string[] = [];
      for (const [k, v] of Object.entries((args.values ?? {}) as Record<string, unknown>)) {
        const field = board.tweakSchema[k];
        const type = typeof v;
        if (!field || (type !== "string" && type !== "number" && type !== "boolean")) bad.push(k);
        else if (field.options && !field.options.includes(String(v))) bad.push(`${k} (one of ${field.options.join("|")})`);
        else values[k] = v as string | number | boolean;
      }
      if (bad.length) return fail(`Not valid: ${bad.join(", ")}. Knobs: ${Object.keys(board.tweakSchema).join(", ") || "none"}`);
      hub.tweak(board, values, agent);
      return text(`ok ${board.id} rev ${board.rev + 1}`);
    }

    case "canvas_screenshot":
      if (board.kind === "note") return fail("A note is text; canvas_read shows it.");
      hub.show(agent, { verb: "look", board: board.id, box: { x: board.x, y: board.y, width: board.width, height: board.height } });
      try {
        const width = Math.min(1600, Math.max(200, Number(args.width) || 768));
        const shot = await hub.capture(board.id, width);
        return { content: [{ type: "image", data: shot.data, mimeType: shot.mime }] };
      } catch (err) {
        return fail(`No screenshot: ${err instanceof Error ? err.message : String(err)}`);
      }

    case "canvas_delete":
      hub.remove(board, agent);
      return text(`deleted ${board.id}`);
  }
  return fail(`Unknown tool ${name}`);
}

/** Handles one JSON-RPC message. Returns null for notifications, which get no reply. */
export async function handleRpc(
  req: RpcRequest,
  ctx: { session: string; origin: string; hub?: CanvasHub },
): Promise<Record<string, unknown> | null> {
  const hub = ctx.hub ?? canvasHub;
  const id = req.id ?? null;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const error = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
  if (typeof req?.method !== "string") return error(-32600, "Invalid request");
  if (req.id === undefined) return null;

  switch (req.method) {
    case "initialize": {
      const info = req.params?.clientInfo as { name?: string; title?: string } | undefined;
      const wanted = String(req.params?.protocolVersion ?? "");
      hub.seen(ctx.session, agentLabel(info?.title || info?.name));
      return ok({
        protocolVersion: PROTOCOLS.includes(wanted) ? wanted : PROTOCOLS[0],
        serverInfo: { name: "anti-canvas", version: "2.0.0" },
        capabilities: { tools: {} },
        instructions:
          "A live design canvas the user is watching. canvas_list first. Files on disk or a claude.ai artifact go through canvas_import, never pasted. Prefer canvas_edit over rewriting. Address the user's comments and pass their ids in resolve. Other agents may be working here too: canvas_list names them and their boards. Only subagents that share one connection pass \"as\", each its own short name.",
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
      const agent = hub.worker(ctx.session, typeof args.as === "string" ? args.as.trim().slice(0, 24) : "");
      try {
        return ok(await callTool(hub, String(req.params?.name ?? ""), args, agent, ctx.origin));
      } catch (err) {
        return ok(fail(err instanceof Error ? err.message : String(err)));
      }
    }
    default:
      return error(-32601, `Method not found: ${req.method}`);
  }
}
