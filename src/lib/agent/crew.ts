import { create } from "zustand";
import { canvasArea, fitView, isVisible } from "../camera";
import { calm, flyTo, headedFor } from "../fly";
import { locate } from "../frames";
import type { Rect, Site } from "../protocol";
import { useStudio } from "../store";
import type { Actor, AgentAct, HubAgent, Verb } from "./hub-types";

/**
 * The agents as the user sees them: one cursor each, going to where the agent is working.
 * It only shows real calls. Nothing here delays an agent, whose change is in the project already.
 */
export interface Member extends Actor {
  color: string;
  act?: AgentAct;
  /** Moving now, or did a moment ago. */
  busy: boolean;
  /** Quiet for a while. */
  idle: boolean;
}

interface CrewState {
  members: Member[];
  /** Agent the camera goes along with. */
  follow: string | null;
  /** Boards being drawn into view, with their agent's colour. */
  fresh: Record<string, string>;
}
export const useCrew = create<CrewState>(() => ({ members: [], follow: null, fresh: {} }));

const IDLE = 25_000;
const GONE = 3 * 60_000;
/** Height of the title above a board's page. */
const TITLE_H = 32;
const ARRIVE = 380;

/* ---------------- colours ---------------- */

// Dark enough for white text, bright enough for a dark canvas.
const BRAND: [RegExp, string][] = [
  [/claude/i, "#bd5b3a"], [/codex|gpt|openai/i, "#0e7c61"], [/gemini/i, "#3b6fe0"], [/antigravity/i, "#7a4fe0"],
  [/opencode/i, "#946300"], [/cursor/i, "#57534e"], [/windsurf/i, "#0f7484"],
];
const SPARE = ["#b4336d", "#5b6b1e", "#8f3fb8", "#2f6f8f", "#a8461f", "#4b5bc4", "#8a4b5e", "#2e7a45"];
export function pickColor(a: Actor, used: string[]): string {
  const brand = BRAND.find(([re]) => re.test(a.client))?.[1];
  if (brand && !used.includes(brand)) return brand;
  const from = [...a.id].reduce((n, c) => n + c.charCodeAt(0), 0);
  return SPARE.map((_, i) => SPARE[(from + i) % SPARE.length]!).find((c) => !used.includes(c)) ?? SPARE[from % SPARE.length]!;
}

/* ---------------- motion ---------------- */

/** A place to be from `at` ms on; with `to`, it moves there evenly over `ms`. */
export interface Step {
  at: number;
  x: number;
  y: number;
  to?: { x: number; y: number };
  ms?: number;
  /** Outline from here on; null removes it. */
  box?: Rect | null;
}
export interface Mover {
  x: number;
  y: number;
  vx: number;
  vy: number;
  box: Rect | null;
  steps: Step[];
  began: number;
  last: number;
}
const movers = new Map<string, Mover>();

/** Critically damped spring: keeps its speed when the goal changes, so a new order never jerks the cursor. */
function spring(x: number, v: number, goal: number, time: number, dt: number): [number, number] {
  const k = 2 / time;
  const e = Math.exp(-k * dt);
  const d = x - goal;
  const t = (v + k * d) * dt;
  return [goal + (d + t) * e, (v - k * t) * e];
}

/** Move one cursor to where it is at `now`. Returns whether it still has somewhere to go. */
export function advance(m: Mover, now: number): boolean {
  const t = now - m.began;
  const step = m.steps.findLast((s) => s.at <= t) ?? m.steps[0];
  if (!step) return false;
  for (const s of m.steps) if (s.at <= t && s.box !== undefined) m.box = s.box;
  const k = step.to ? Math.min(1, Math.max(0, (t - step.at) / (step.ms || 1))) : 0;
  const gx = step.x + ((step.to?.x ?? step.x) - step.x) * k;
  const gy = step.y + ((step.to?.y ?? step.y) - step.y) * k;
  const dt = Math.min(0.05, Math.max(0.001, (now - m.last) / 1000));
  m.last = now;
  // Sideways a little quicker than up and down: the path bends, like a hand's.
  [m.x, m.vx] = spring(m.x, m.vx, gx, 0.11, dt);
  [m.y, m.vy] = spring(m.y, m.vy, gy, 0.15, dt);
  const still = Math.abs(gx - m.x) + Math.abs(gy - m.y) < 0.3 && Math.abs(m.vx) + Math.abs(m.vy) < 1;
  return !still || k < (step.to ? 1 : 0) || t < m.steps.at(-1)!.at;
}

let wake = () => {};
/** The overlay that draws cursors is told when there is something to draw. */
export function onCrewMove(fn: () => void): () => void {
  wake = fn;
  return () => {
    if (wake === fn) wake = () => {};
  };
}
export const moverOf = (id: string): Mover | undefined => movers.get(id);

function go(id: string, steps: Step[]) {
  const m = movers.get(id);
  if (!m || !steps.length) return;
  const last = steps.at(-1)!;
  if (calm() || document.hidden) {
    Object.assign(m, { x: last.to?.x ?? last.x, y: last.to?.y ?? last.y, vx: 0, vy: 0, box: null, steps: [] });
    return wake();
  }
  const now = performance.now();
  m.steps = steps;
  m.box = null;
  m.began = now;
  m.last = Math.max(m.last, now - 16);
  wake();
}

/* ---------------- what each action looks like ---------------- */

/** Where the page itself reported the change: go there, and along the text while it is typed. */
function stepsFor(origin: { x: number; y: number }, sites: Site[]): Step[] {
  const steps = sites.flatMap((s): Step[] => {
    const box = { x: origin.x + s.x, y: origin.y + s.y, width: s.width, height: s.height };
    const y = box.y + Math.min(s.height * 0.7, s.height - 2);
    const from = { x: box.x + (s.typed ? 2 : s.width * 0.5), y };
    const go: Step = { at: Math.max(0, s.at - 320), ...from };
    return [go, { at: s.at, ...from, box, ...(s.typed ? { to: { x: box.x + s.width, y }, ms: s.ms } : {}) }];
  });
  const last = sites.at(-1)!;
  return rest(steps, last.at + last.ms, { x: origin.x + last.x + last.width, y: origin.y + last.y + last.height });
}

/** The outline stays a moment after the work is done; then the cursor steps off what it made, so it can be read. */
const rest = (steps: Step[], end: number, aside: { x: number; y: number }): Step[] => [...steps, { at: end + 900, ...aside, box: null }];

function stepsWithout(verb: Verb, b: Rect): Step[] {
  const at = (fx: number, fy: number) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy });
  const aside = at(0.94, 0.94);
  switch (verb) {
    case "draw": // pull the frame open, then let go inside it
      return rest([{ at: 0, ...at(0, 0) }, { at: ARRIVE, ...at(0, 0), to: at(1, 1), ms: 420 }, { at: ARRIVE + 560, ...at(0.62, 0.55) }], 900, aside);
    case "read":
      return rest([{ at: 0, ...at(0.12, 0.08) }, { at: ARRIVE, ...at(0.12, 0.08), to: at(0.2, 0.86), ms: 1100, box: b }], 1500, aside);
    case "look":
      return rest([{ at: 0, ...at(0.5, 0.5) }, { at: ARRIVE, ...at(0.5, 0.5), box: b }], 900, aside);
    case "delete":
      return rest([{ at: 0, ...at(0.5, 0.4), box: b }], 100, aside);
    default:
      return rest([{ at: 0, ...at(0.3, 0.3) }, { at: ARRIVE, ...at(0.3, 0.3), box: b }], 900, aside);
  }
}

const boardRect = (id: string | undefined): Rect | undefined => {
  const b = id ? useStudio.getState().project?.artboards.find((x) => x.id === id) : undefined;
  return b && { x: b.x, y: b.y + (b.kind === "note" ? 0 : TITLE_H), width: b.width, height: b.height };
};

/** A page showed where a change landed. Sharper than the guess the cursor set out with. */
export function landed(boardId: string, by: string, sites: Site[]): void {
  const rect = boardRect(boardId);
  // It may be busy elsewhere by now.
  if (useCrew.getState().members.find((m) => m.id === by)?.act?.board !== boardId) return;
  if (rect && sites.length) go(by, stepsFor(rect, sites));
}

/** A page that had to load again cannot say what changed; look for the new source in it instead. */
export const quietSites = (rects: Rect[]): Site[] => rects.slice(0, 5).map((r, i) => ({ ...r, at: ARRIVE + i * 520, ms: 300, typed: false }));

/** The agent whose change is arriving on this board right now, if it should be shown. */
export function changing(boardId: string, verbs: Verb[]): Member | undefined {
  if (calm()) return undefined;
  const now = Date.now();
  let last: { m: Member; at: number } | undefined;
  for (const m of useCrew.getState().members) {
    const at = seenAt.get(m.id) ?? 0;
    if (m.act?.board === boardId && verbs.includes(m.act.verb) && now - at < 4000 && at >= (last?.at ?? 0)) last = { m, at };
  }
  return last?.m;
}

/* ---------------- the crew ---------------- */

/** When this tab heard of each agent's last action, by its own clock. */
const seenAt = new Map<string, number>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let rounds: ReturnType<typeof setInterval> | undefined;

const patch = (id: string, change: Partial<Member>) =>
  useCrew.setState((s) => ({ members: s.members.map((m) => (m.id === id ? { ...m, ...change } : m)) }));

function dismiss(gone: (m: Member) => boolean) {
  const { members, follow } = useCrew.getState();
  const left = members.filter((m) => !gone(m));
  if (left.length === members.length) return;
  for (const m of members) if (!left.includes(m)) movers.delete(m.id);
  useCrew.setState({ members: left, follow: left.some((m) => m.id === follow) ? follow : null });
}

/** Quiet agents fade, then leave. */
function tidy() {
  const now = Date.now();
  dismiss((m) => now - seenAt.get(m.id)! > GONE);
  for (const m of useCrew.getState().members) if (!m.idle && now - seenAt.get(m.id)! > IDLE) patch(m.id, { idle: true });
  if (!useCrew.getState().members.length) {
    clearInterval(rounds);
    rounds = undefined;
  }
}

function join(agent: Actor, act: AgentAct, at: number): void {
  const { members } = useCrew.getState();
  seenAt.set(agent.id, at);
  const known = members.find((m) => m.id === agent.id);
  if (known) patch(agent.id, { name: agent.name, act });
  else {
    const color = pickColor(agent, members.map((m) => m.color));
    useCrew.setState({ members: [...members, { ...agent, color, act, busy: false, idle: Date.now() - at > IDLE }] });
  }
  rounds ??= setInterval(tidy, 5000);
}

function place(id: string, x: number, y: number) {
  movers.set(id, { x, y, vx: 0, vy: 0, box: null, steps: [], began: 0, last: 0 });
}

/** New agents come in from the agent bar, above the canvas. */
function enter(id: string) {
  const { view } = useStudio.getState();
  const w = canvasArea()?.width ?? 1200;
  const n = [...id].reduce((s, c) => s + c.charCodeAt(0) * 7, 0) % 60;
  place(id, (w * (0.2 + n / 100) - view.panX) / view.zoom, (-40 - view.panY) / view.zoom);
}

/** Show an agent doing something. */
export function perform(agent: Actor, act: AgentAct): void {
  if (!movers.has(agent.id)) enter(agent.id);
  join(agent, act, Date.now());
  const rect = boardRect(act.board) ?? (act.box && { ...act.box, y: act.box.y + TITLE_H });
  if (!rect) return;

  patch(agent.id, { busy: true, idle: false });
  go(agent.id, stepsWithout(act.verb, rect));
  settleLater(agent.id);

  if (act.verb === "draw" && act.board && !calm() && !document.hidden) {
    const id = act.board;
    useCrew.setState((s) => ({ fresh: { ...s.fresh, [id]: s.members.find((m) => m.id === agent.id)!.color } }));
    setTimeout(() => useCrew.setState((s) => ({ fresh: Object.fromEntries(Object.entries(s.fresh).filter(([k]) => k !== id)) })), 1600);
  }
  // Reading changes nothing, so the page has to be asked where that piece is.
  if (act.verb === "read" && act.board && act.hints?.length) {
    const board = act.board;
    void locate(board, act.hints).then((found) => {
      if (useCrew.getState().members.find((m) => m.id === agent.id)?.act === act) landed(board, agent.id, quietSites(found));
    });
  }
  accompany(agent.id, act.board, act.box, act.verb === "draw");
}

function settleLater(id: string) {
  clearTimeout(timers.get(id));
  const check = () => {
    const m = movers.get(id);
    const left = m?.steps.length ? m.steps.at(-1)!.at - (performance.now() - m.began) : 0;
    if (left > 0) return void timers.set(id, setTimeout(check, left + 50));
    timers.delete(id);
    patch(id, { busy: false });
  };
  timers.set(id, setTimeout(check, 1200));
}

/** What the hub knows of its agents: shows where they were when this tab opened, and drops those who left. */
export function syncCrew(agents: HubAgent[]): void {
  const now = Date.now();
  for (const a of agents) {
    if (!a.act || movers.has(a.id) || now - a.act.at > GONE) continue;
    const r = boardRect(a.act.board);
    if (!r) continue;
    place(a.id, r.x + r.width * 0.3, r.y + r.height * 0.3);
    join(a, a.act, a.act.at);
  }
  const here = new Set(agents.map((a) => a.id));
  dismiss((m) => fromHub.has(m.id) && !here.has(m.id));
  fromHub = here;
  wake();
}
let fromHub = new Set<string>();

export function clearCrew(): void {
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  movers.clear();
  seenAt.clear();
  fromHub = new Set();
  useCrew.setState({ members: [], follow: null, fresh: {} });
}

/* ---------------- following ---------------- */

let framed = "";
/** When the user last moved the camera. */
let steered = -Infinity;
const HANDS_OFF = 8000;
function accompany(id: string, board: string | undefined, box: Rect | undefined, isNew = false) {
  const { project, view } = useStudio.getState();
  const target = project?.artboards.find((b) => b.id === board) ?? box;
  const area = canvasArea();
  if (!target || !area || project?.presenting) return;
  if (useCrew.getState().follow !== id) {
    // A new board out of sight: make room for it, unless the user is busy or looking at something.
    if (!isNew || project?.selectedArtboardId || performance.now() - steered < HANDS_OFF || isVisible(target, headedFor(), area, 0.9)) return;
    const boards = project?.artboards.filter((b) => b.kind !== "note") ?? [];
    return flyTo(fitView(boards.length < 9 ? [...boards, target] : [target], area), 600);
  }
  if (framed === board && isVisible(target, view, area)) return;
  framed = board ?? "";
  flyTo(fitView([target], area, 90), 700);
}

export function followAgent(id: string | null): void {
  framed = "";
  useCrew.setState({ follow: id });
  const m = useCrew.getState().members.find((x) => x.id === id);
  if (m) accompany(m.id, m.act?.board, m.act?.box);
}

/** The user took the camera. */
export function unfollow(): void {
  steered = performance.now();
  if (useCrew.getState().follow) followAgent(null);
}
