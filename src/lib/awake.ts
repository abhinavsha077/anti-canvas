import { create } from "zustand";
import type { Artboard, CanvasState } from "./types";

/**
 * A page per board is fine for a dozen boards, not for two hundred. On a large canvas only boards
 * big enough to read run as pages; the rest are pictures of themselves, drawn once each.
 */
export const MAX_LIVE = 24;
export const SHOT_WIDTH = 480;
/** Boards woken at a time only to have their picture taken, and pictures taken at once: few, so frames keep coming. */
export const DRAWING = 4;
export const SHOOTING = 2;

type Box = Pick<Artboard, "id" | "x" | "y" | "width" | "height">;
export interface Shot {
  url: string;
  /** What it shows, by reference: a board with other content needs a new one. */
  source: string;
  tweaks: Artboard["tweaks"];
}

interface AwakeState {
  /** Null while every board is live. */
  live: ReadonlySet<string> | null;
  shots: Record<string, Shot>;
  /** Boards kept live for a while, whatever the camera shows: being photographed or checked for errors. */
  held: Record<string, number>;
}
export const useAwake = create<AwakeState>(() => ({ live: null, shots: {}, held: {} }));

export const shotOf = (b: Pick<Artboard, "id" | "source" | "tweaks">, shots: Record<string, Shot>): Shot | undefined => {
  const s = shots[b.id];
  return s && s.source === b.source && s.tweaks === b.tweaks ? s : undefined;
};

/** Which boards run as pages now. */
export function planLive(
  boards: Box[],
  view: CanvasState,
  area: { width: number; height: number },
  opts: { forced: ReadonlySet<string>; hasShot: (id: string) => boolean; now?: ReadonlySet<string>; density?: number },
): Set<string> | null {
  if (boards.length <= MAX_LIVE) return null;
  const live = new Set(opts.forced);
  const midX = (area.width / 2 - view.panX) / view.zoom;
  const midY = (area.height / 2 - view.panY) / view.zoom;
  const away = (b: Box) => Math.hypot(b.x + b.width / 2 - midX, b.y + b.height / 2 - midY);
  // A margin, so a board is ready before it slides in.
  const reach = (b: Box) => {
    const l = b.x * view.zoom + view.panX;
    const t = b.y * view.zoom + view.panY;
    return l < area.width * 1.4 && l + b.width * view.zoom > area.width * -0.4 && t < area.height * 1.4 && t + b.height * view.zoom > area.height * -0.4;
  };
  const near = boards.filter(reach).sort((a, b) => away(a) - away(b));
  for (const b of near) {
    if (live.size >= MAX_LIVE) break;
    // Already live boards stay a little longer when zooming out, so they do not flicker at the edge.
    const sharp = Math.min(0.4, SHOT_WIDTH / b.width);
    const need = view.zoom * (opts.density ?? 1) > sharp * (opts.now?.has(b.id) ? 0.7 : 1);
    if (need) live.add(b.id);
  }
  let drawing = 0;
  for (const b of near) {
    if (drawing >= DRAWING) break;
    if (opts.hasShot(b.id)) continue;
    drawing++;
    live.add(b.id);
  }
  return live;
}

/** Keep a board running until the returned function is called. */
export function holdAwake(id: string): () => void {
  const step = (by: number) =>
    useAwake.setState((s) => {
      const { [id]: n = 0, ...rest } = s.held;
      return { held: n + by > 0 ? { ...rest, [id]: n + by } : rest };
    });
  step(1);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    step(-1);
  };
}

export function keepShot(id: string, shot: Shot): void {
  useAwake.setState((s) => ({ shots: { ...s.shots, [id]: shot } }));
}
