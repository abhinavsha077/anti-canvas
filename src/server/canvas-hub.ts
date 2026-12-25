import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { applyTweaksToSource, parseTweaksSchema, schemaToMap } from "@/lib/tweaks";
import { changedProps, designTweaks, parseDesign } from "@/lib/design/parse";
import { placeImport, type Imported } from "@/lib/import";
import { layoutNewArtboards } from "@/lib/agent/parse";
import { detectKind } from "@/lib/sandbox/compile";
import type { ArtboardKind, TweakMap, TweakSchema } from "@/lib/types";
import type { Actor, AgentAct, HubActivity, HubAgent, HubBoard, HubEvent, SyncRequest, SyncResponse } from "@/lib/agent/hub-types";

/** Project used when agents draw before any studio tab has been opened. */
export const AGENT_PROJECT = "agent-canvas";
const AGENT_TTL = 10 * 60_000;
/** After this long without a call, an agent's name is free for another. */
const NAME_TTL = 2 * 60_000;
const MAX_ROOMS = 12;
const MAX_CLIENTS = 40;

/** Callers without a session, such as REST, are known by name alone. */
export type Who = Actor | string;
const actorOf = (who: Who): Actor => (typeof who === "string" ? { id: who, name: who, client: who } : who);

interface Worker extends HubAgent {
  session: string;
  /** Revision of each board as this agent last saw it. */
  read: Map<string, number>;
}

interface Room {
  id: string;
  name: string;
  boards: Map<string, HubBoard>;
  /** Agent changes by board id, kept until a tab says it has them. */
  pending: Map<string, number>;
  deleted: Map<string, number>;
  selection: { id: string; selector: string | null } | null;
  usedAt: number;
}

type Listener = { project: string; client: string; send: (e: HubEvent) => void };
type Render = { ok: boolean; error: string | null };

export interface NewBoard {
  title: string;
  code: string;
  kind?: ArtboardKind;
  width?: number;
  height?: number;
  tweaks?: TweakSchema;
}

/** Knobs an agent's code declares. */
function declared(kind: ArtboardKind, code: string): TweakSchema {
  if (kind === "note") return {};
  return kind === "design" ? designTweaks(parseDesign(code).props) : parseTweaksSchema(code);
}

/** Live mirror of the open project. Agents edit the mirror; tabs apply the change and push their own edits back. */
export class CanvasHub {
  private rooms = new Map<string, Room>();
  private active = AGENT_PROJECT;
  private listeners = new Set<Listener>();
  /** By session, plus the name a worker gave itself when several share one. */
  private agents = new Map<string, Worker>();
  /** Which program a session belongs to. Outlives the agent's idle time and a restart. */
  private clients = new Map<string, string>();
  private activity: HubActivity[] = [];
  private renders = new Map<string, Set<(r: Render) => void>>();
  private captures = new Map<string, (r: NonNullable<SyncRequest["capture"]>) => void>();
  private seq = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private file: string | null) {
    this.load();
  }

  /* ---------------- tabs ---------------- */

  subscribe(project: string, client: string, send: (e: HubEvent) => void): () => void {
    const l = { project, client, send };
    this.listeners.add(l);
    send({ type: "hello", seq: this.seq });
    send(this.presence());
    return () => void this.listeners.delete(l);
  }

  get studioOpen(): boolean {
    return [...this.listeners].some((l) => l.project === this.active);
  }

  get projectId(): string {
    return this.active;
  }

  get projectName(): string {
    return this.room().name;
  }

  sync(req: SyncRequest): SyncResponse {
    const room = this.room(req.projectId, req.name);
    room.usedAt = Date.now();
    if (req.name) room.name = req.name;
    let missed: HubBoard[] = [];
    let gone: string[] = [];
    const before = room.boards;
    if (req.ack) this.ack(room, req.ack);

    if (req.attach) {
      this.active = room.id;
      const since = req.attach.seq;
      const newer = (m: Map<string, number>) => [...m].filter(([, seq]) => seq > since).map(([id]) => id);
      missed = newer(room.pending).map((id) => room.boards.get(id)).filter((b): b is HubBoard => Boolean(b));
      gone = newer(room.deleted);
      // The tab owns everything it has seen; only agent changes it missed survive.
      room.boards = new Map(missed.map((b) => [b.id, b]));
    }

    const keep = new Set([...missed.map((b) => b.id), ...gone]);
    for (const b of req.boards ?? []) {
      if (keep.has(b.id)) continue;
      const prev = before.get(b.id);
      const same = prev && prev.source === b.source && prev.title === b.title;
      const board: HubBoard = same ? { ...b, rev: prev.rev, by: prev.by } : { ...b, rev: (prev?.rev ?? 0) + 1, by: "user" };
      room.boards.set(b.id, board);
      if (!req.attach) this.emit(room.id, { type: "board", seq: this.seq, board }, req.clientId);
    }
    for (const id of req.deleted ?? []) {
      room.boards.delete(id);
      room.pending.delete(id);
      this.emit(room.id, { type: "deleted", seq: this.seq, id }, req.clientId);
    }
    if (req.selection !== undefined) {
      room.selection = req.selection;
      this.active = room.id; // the tab being worked in is the one agents should follow
    }
    for (const r of req.rendered ?? []) {
      const b = room.boards.get(r.id);
      if (b) b.error = r.error;
      this.renders.get(r.id)?.forEach((fn) => fn({ ok: !r.error, error: r.error }));
    }
    if (req.capture) this.captures.get(req.capture.requestId)?.(req.capture);
    this.save();
    return { seq: this.seq, boards: missed, deleted: gone, agents: this.liveAgents(), activity: this.activity };
  }

  /* ---------------- agents ---------------- */

  list(): HubBoard[] {
    return [...this.room().boards.values()];
  }

  get selection() {
    return this.room().selection;
  }

  /** By id, exact title, or an unambiguous part of a title. */
  find(ref: string): HubBoard | undefined {
    const boards = this.list();
    const t = String(ref ?? "").trim().toLowerCase();
    const part = boards.filter((b) => b.title.toLowerCase().includes(t));
    return (
      boards.find((b) => b.id === ref) ??
      boards.find((b) => b.title.trim().toLowerCase() === t) ??
      (t && part.length === 1 ? part[0] : undefined)
    );
  }

  create(input: NewBoard, agent: Who): HubBoard {
    const room = this.room();
    const kind = input.kind ?? detectKind(input.code);
    const schema = { ...declared(kind, input.code), ...input.tweaks };
    const preview = kind === "design" ? parseDesign(input.code).preview : null;
    const title = input.title.trim() || "Untitled";
    const width = clamp(input.width, preview?.width ?? (kind === "note" ? 480 : 1280), 160, 4000);
    const height = clamp(input.height, preview?.height ?? (kind === "note" ? 160 : 800), 60, 8000);
    const at = layoutNewArtboards([...room.boards.values()], [{ title: "", kind, source: "", width, height }])[0]!;
    const board: HubBoard = {
      id: newId(),
      title,
      ...(kind === "design" ? { path: this.designPath(room, title) } : {}),
      kind,
      source: input.code,
      ...at,
      width,
      height,
      tweaks: kind === "note" ? { style: "sticky", size: 24 } : schemaToMap(schema),
      tweakSchema: schema,
      comments: [],
      error: null,
      rev: 1,
      by: actorOf(agent).name,
    };
    this.know(agent, board);
    this.show(agent, { verb: "draw", board: board.id, box: boxOf(board) });
    this.commit(room, board, agent, `added “${board.title}”`);
    return board;
  }

  /** Many boards as one change: one event, one undo step, one line of activity. */
  importBoards({ name, boards }: Imported, agent: Who): { added: number; updated: number } {
    const room = this.room();
    const by = actorOf(agent).name;
    const { fresh, again } = placeImport([...room.boards.values()], boards);
    const seq = this.tick();
    const changed: HubBoard[] = [
      ...fresh.map((b): HubBoard => ({ ...b, id: newId(), comments: [], error: null, rev: 1, by })),
      ...again.map(({ board, next: { title, kind, source, width, height, tweaks, tweakSchema } }): HubBoard => ({
        ...board, title, kind, source, width, height, tweakSchema, error: null, rev: board.rev + 1, by,
        tweaks: kind === "note" ? tweaks : { ...tweaks, ...changedProps(board.tweaks, board.tweakSchema) },
      })),
    ];
    for (const b of changed) {
      room.boards.set(b.id, b);
      room.deleted.delete(b.id);
      room.pending.set(b.id, seq);
    }
    if (changed[0]) this.show(agent, { verb: "import", box: boxOf(changed[0]) });
    this.log(agent, `imported “${name}”: ${changed.length} boards`);
    this.emit(room.id, { type: "boards", seq, boards: changed });
    this.save();
    return { added: fresh.length, updated: again.length };
  }

  /** Returns after the tab drew the change, or with null when no tab is open or it took too long. */
  async update(
    board: HubBoard,
    patch: Partial<Pick<HubBoard, "source" | "title" | "kind" | "width" | "height" | "comments">>,
    agent: Who,
    what: string,
    range?: { start: number; end: number },
    act: Partial<AgentAct> = {},
  ): Promise<{ board: HubBoard; render: Render | null }> {
    const next: HubBoard = { ...board, ...patch, rev: board.rev + 1, by: actorOf(agent).name };
    if (patch.source !== undefined) {
      const schema = declared(patch.kind ?? board.kind, patch.source);
      next.tweakSchema = { ...board.tweakSchema, ...schema };
      next.tweaks = { ...board.tweaks, ...schemaToMap(schema) };
      next.error = null;
    }
    const drawn = patch.source !== undefined ? this.awaitRender(board.id) : Promise.resolve(null);
    this.know(agent, next, board.rev);
    this.show(agent, { verb: "edit", board: board.id, box: boxOf(next), ...act });
    this.commit(this.room(), next, agent, what, range);
    return { board: next, render: await drawn };
  }

  tweak(board: HubBoard, values: TweakMap, agent: Who): void {
    const room = this.room();
    const tweaks = { ...board.tweaks, ...values };
    const next: HubBoard = {
      ...board,
      tweaks,
      source: board.kind === "html" ? applyTweaksToSource(board.source, tweaks, board.tweakSchema) : board.source,
      rev: board.rev + 1,
      by: actorOf(agent).name,
    };
    this.know(agent, next, board.rev);
    this.show(agent, { verb: "tune", board: board.id, box: boxOf(board), hints: Object.keys(values).slice(0, 4).map((k) => `data-tweak="${k}"`) });
    room.boards.set(board.id, next);
    room.pending.set(board.id, this.tick());
    this.log(agent, `tuned “${board.title}”: ${Object.keys(values).join(", ")}`);
    // The tab runs the knob itself, so linked boards follow too.
    this.emit(room.id, { type: "tweaks", seq: this.seq, id: board.id, values });
    this.save();
  }

  remove(board: HubBoard, agent: Who): void {
    const room = this.room();
    room.boards.delete(board.id);
    room.pending.delete(board.id);
    room.deleted.set(board.id, this.tick());
    this.show(agent, { verb: "delete", board: board.id, box: boxOf(board) });
    this.log(agent, `deleted “${board.title}”`);
    this.emit(room.id, { type: "deleted", seq: this.seq, id: board.id });
    this.save();
  }

  awaitRender(id: string, timeout = 2500): Promise<Render | null> {
    if (!this.studioOpen) return Promise.resolve(null);
    return new Promise((resolve) => {
      const set = this.renders.get(id) ?? new Set();
      this.renders.set(id, set);
      const done = (r: Render | null) => {
        clearTimeout(timer);
        set.delete(done);
        if (set.size === 0) this.renders.delete(id);
        resolve(r);
      };
      const timer = setTimeout(() => done(null), timeout);
      set.add(done);
    });
  }

  capture(id: string, maxWidth: number): Promise<{ data: string; mime: string }> {
    if (!this.studioOpen) return Promise.reject(new Error("no studio tab is open"));
    const requestId = nanoid(8);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.captures.delete(requestId);
        reject(new Error("the studio tab did not answer; it may be in the background"));
      }, 16_000);
      this.captures.set(requestId, (r) => {
        clearTimeout(timer);
        this.captures.delete(requestId);
        const m = /^data:([^;]+);base64,(.+)$/.exec(r.data ?? "");
        if (m) resolve({ mime: m[1]!, data: m[2]! });
        else reject(new Error(r.error ?? "capture failed"));
      });
      this.emit(this.active, { type: "capture", requestId, id, maxWidth });
    });
  }

  /** A client introduced itself. */
  seen(session: string, client: string): void {
    this.clients.delete(session); // to the end: the oldest go first
    this.clients.set(session, client);
    for (const old of [...this.clients.keys()].slice(0, -MAX_CLIENTS)) this.clients.delete(old);
    this.worker(session);
    this.save();
  }

  /** Who is calling. Subagents share their parent's session and tell themselves apart with a name. */
  worker(session: string, as = ""): Actor {
    const now = Date.now();
    const key = as ? `${session}/${as}` : session;
    const client = this.clients.get(session) ?? "Agent";
    const known = this.agents.get(key);
    const taken = new Set([...this.agents].filter(([k, a]) => k !== key && a.act && now - a.lastSeen < NAME_TTL).map(([, a]) => a.name));
    const base = as && as.toLowerCase() !== client.toLowerCase() ? `${client} · ${as}` : client;
    let name = known?.act ? known.name : base;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
    const next: Worker = known ?? { id: nanoid(6), session, client, name, lastSeen: now, read: new Map() };
    const news = !known || known.name !== name;
    Object.assign(next, { name, client, lastSeen: now });
    this.agents.set(key, next);
    if (news) this.broadcastPresence();
    return { id: next.id, name, client };
  }

  leave(session: string): void {
    let left = false;
    for (const [k, a] of this.agents) if (a.session === session) left = this.agents.delete(k) || left;
    if (left) this.broadcastPresence();
  }

  /** Let open tabs show where an agent is at work. */
  show(who: Who, act: Omit<AgentAct, "at">): void {
    const agent = actorOf(who);
    const full: AgentAct = { ...act, at: Date.now() };
    const w = this.byId(agent.id);
    if (w) w.act = full;
    this.emit(this.active, { type: "act", agent, act: full });
  }

  /** What the other agents did last, for those still at it. */
  others(who: Who): { name: string; act: AgentAct }[] {
    const { id } = actorOf(who);
    const since = Date.now() - 60_000;
    return [...this.agents.values()].flatMap((a) => (a.id !== id && a.act?.board && a.act.at > since ? [{ name: a.name, act: a.act }] : []));
  }

  /** This agent has now seen the board. After its own change, only if nobody else's came before it. */
  know(who: Who, board: HubBoard, was?: number): void {
    const read = this.byId(actorOf(who).id)?.read;
    if (read && (was === undefined || read.get(board.id) === was)) read.set(board.id, board.rev);
  }

  /** Whether someone changed the board after this agent last read it. */
  isStale(who: Who, board: HubBoard): boolean {
    return (this.byId(actorOf(who).id)?.read.get(board.id) ?? board.rev) < board.rev;
  }

  /* ---------------- internals ---------------- */

  private byId(id: string): Worker | undefined {
    return [...this.agents.values()].find((a) => a.id === id);
  }

  /** Design files find each other by path, so a new one joins the folder already in use. */
  private designPath(room: Room, title: string): string {
    const paths = new Set([...room.boards.values()].flatMap((b) => b.path ?? []));
    const folder = [...room.boards.values()].findLast((b) => b.kind === "design" && b.path)?.path?.split("/")[0] ?? "canvas";
    const name = title.replace(/\.dc\.html$/i, "").replace(/[^\p{L}\p{N}_-]+/gu, "") || "Board";
    let path = `${folder}/${name}.dc.html`;
    for (let n = 2; paths.has(path); n++) path = `${folder}/${name}${n}.dc.html`;
    return path;
  }

  private commit(room: Room, board: HubBoard, agent: Who, what: string, range?: { start: number; end: number }) {
    room.boards.set(board.id, board);
    room.deleted.delete(board.id);
    room.pending.set(board.id, this.tick());
    this.log(agent, what);
    this.emit(room.id, { type: "board", seq: this.seq, board, range });
    this.save();
  }

  private room(id = this.active, name = ""): Room {
    let room = this.rooms.get(id);
    if (!room) {
      room = {
        id,
        name: name || (id === AGENT_PROJECT ? "Agent canvas" : id),
        boards: new Map(),
        pending: new Map(),
        deleted: new Map(),
        selection: null,
        usedAt: Date.now(),
      };
      this.rooms.set(id, room);
      if (this.rooms.size > MAX_ROOMS) {
        // Never drop agent work that no tab has picked up yet.
        const old = [...this.rooms.values()].filter((r) => r !== room && r.id !== this.active && r.pending.size === 0);
        const oldest = old.sort((a, b) => a.usedAt - b.usedAt)[0];
        if (oldest) this.rooms.delete(oldest.id);
      }
    }
    return room;
  }

  /** Time-based, so numbers keep rising across restarts. */
  private tick(): number {
    this.seq = Math.max(this.seq + 1, Date.now());
    return this.seq;
  }

  private emit(project: string, event: HubEvent, except?: string) {
    for (const l of this.listeners) if (l.project === project && l.client !== except) l.send(event);
  }

  private log(agent: Who, text: string) {
    this.activity = [{ agent: actorOf(agent).name, text, at: Date.now() }, ...this.activity].slice(0, 30);
    this.broadcastPresence();
  }

  private liveAgents(): HubAgent[] {
    const now = Date.now();
    for (const [k, a] of this.agents) if (now - a.lastSeen > AGENT_TTL) this.agents.delete(k);
    const out: HubAgent[] = [];
    // A client that reconnects leaves its old session behind: show it once unless both are at work.
    for (const { id, name, client, lastSeen, act } of [...this.agents.values()].sort((a, b) => b.lastSeen - a.lastSeen)) {
      if (out.some((o) => o.client === client) && (!act || now - lastSeen > NAME_TTL)) continue;
      out.push({ id, name, client, lastSeen, act });
    }
    return out;
  }

  private presence(): HubEvent {
    return { type: "presence", agents: this.liveAgents(), activity: this.activity };
  }

  private broadcastPresence() {
    const e = this.presence();
    for (const l of this.listeners) l.send(e);
  }

  /** A tab saved everything up to `seq`; stop holding it. */
  private ack(room: Room, seq: number) {
    for (const m of [room.pending, room.deleted]) for (const [id, s] of m) if (s <= seq) m.delete(id);
  }

  private save() {
    if (!this.file || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      void this.write();
    }, 400);
  }

  private async write() {
    const file = this.file!;
    const rooms = [...this.rooms.values()].map((r) => ({
      ...r,
      boards: [...r.boards.values()],
      pending: [...r.pending],
      deleted: [...r.deleted],
    }));
    try {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      // Write aside, then swap: a crash cannot leave half a file.
      await fs.promises.writeFile(`${file}.tmp`, JSON.stringify({ version: 2, active: this.active, seq: this.seq, clients: [...this.clients], rooms }));
      await fs.promises.rename(`${file}.tmp`, file);
    } catch (err) {
      console.error("Could not save hub state:", err);
    }
  }

  private load() {
    if (!this.file || !fs.existsSync(this.file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as {
        active?: string;
        seq?: number;
        clients?: [string, string][];
        rooms?: (Omit<Room, "boards" | "pending" | "deleted"> & {
          boards: HubBoard[];
          pending: [string, number][];
          deleted: [string, number][];
        })[];
        artboards?: { id: string; title: string; source: string; kind: ArtboardKind; width: number; height: number; tweaks?: TweakSchema }[];
      };
      this.seq = raw.seq ?? 0;
      this.clients = new Map(raw.clients);
      for (const r of raw.rooms ?? []) {
        this.rooms.set(r.id, {
          ...r,
          boards: new Map(r.boards.map((b) => [b.id, b])),
          pending: new Map(r.pending),
          deleted: new Map(r.deleted),
        });
      }
      if (raw.active) this.active = raw.active;
      // First format: a flat list that no tab ever read. Keep it as the agent project.
      for (const b of raw.artboards ?? []) {
        this.create({ title: b.title, code: b.source, kind: b.kind, width: b.width, height: b.height, tweaks: b.tweaks }, "earlier session");
      }
    } catch (err) {
      console.error("Could not read hub state, starting empty:", err);
    }
  }
}

const boxOf = ({ x, y, width, height }: HubBoard) => ({ x, y, width, height });
const newId = () => `b${nanoid(5).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;

function clamp(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

// Route handlers are bundled separately, so the instance has to live on globalThis in every mode.
const shared = globalThis as unknown as { __antiCanvasHub?: CanvasHub };
export const canvasHub = (shared.__antiCanvasHub ??= new CanvasHub(process.env.VITEST ? null : path.join(process.cwd(), ".data", "hub-state.json")));
