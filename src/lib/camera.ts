import type { Artboard, CanvasState } from "./types";

export const ZOOM_MIN = 0.02;
export const ZOOM_MAX = 4;

type Size = { width: number; height: number };

/** Zoom while the point (cx, cy) of the viewport stays where it is. */
export function zoomAt(v: CanvasState, zoom: number, cx: number, cy: number): CanvasState {
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  return { zoom: next, panX: cx - ((cx - v.panX) / v.zoom) * next, panY: cy - ((cy - v.panY) / v.zoom) * next };
}

/** The view part way from a to b. Zoom grows evenly, and one point of the screen stays still, so it never swings. */
export function between(a: CanvasState, b: CanvasState, t: number): CanvasState {
  if (t >= 1) return b;
  const flat = Math.abs(b.zoom - a.zoom) < a.zoom * 1e-4;
  const zoom = flat ? b.zoom : a.zoom * (b.zoom / a.zoom) ** t;
  const k = flat ? t : (zoom - a.zoom) / (b.zoom - a.zoom);
  return { zoom, panX: a.panX + (b.panX - a.panX) * k, panY: a.panY + (b.panY - a.panY) * k };
}

export function fitView(boards: Pick<Artboard, "x" | "y" | "width" | "height">[], area: Size, pad = 64): CanvasState {
  const minX = Math.min(...boards.map((b) => b.x));
  const minY = Math.min(...boards.map((b) => b.y));
  const w = Math.max(1, Math.max(...boards.map((b) => b.x + b.width)) - minX);
  // Room for the title above each board.
  const h = Math.max(1, Math.max(...boards.map((b) => b.y + b.height + 30)) - minY);
  const fit = Math.min((area.width - pad * 2) / w, (area.height - pad * 2) / h);
  const zoom = Math.min(1, Math.max(ZOOM_MIN, fit));
  return { zoom, panX: (area.width - w * zoom) / 2 - minX * zoom, panY: (area.height - h * zoom) / 2 - minY * zoom };
}

/** Whether at least that share of the board's area is on screen. */
export function isVisible(b: Pick<Artboard, "x" | "y" | "width" | "height">, v: CanvasState, area: Size, share = 1 / 3): boolean {
  const span = (from: number, size: number, limit: number) => Math.max(0, Math.min(from + size, limit) - Math.max(from, 0));
  const w = b.width * v.zoom;
  const h = b.height * v.zoom;
  return (span(b.x * v.zoom + v.panX, w, area.width) * span(b.y * v.zoom + v.panY, h, area.height)) / (w * h) > share;
}

/** Where a board must be put to have its corner on screen, or null when part of it already is. */
export function spotInView(b: Pick<Artboard, "x" | "y" | "width" | "height">, v: CanvasState, area: Size): { x: number; y: number } | null {
  const l = b.x * v.zoom + v.panX;
  const t = b.y * v.zoom + v.panY;
  if (l < area.width - 8 && t < area.height - 40 && l + b.width * v.zoom > 8 && t + b.height * v.zoom > 8) return null;
  return { x: (area.width / 2 - v.panX) / v.zoom, y: (area.height / 2 - v.panY) / v.zoom };
}

/** The part of the page the canvas occupies, or null when it is not shown. */
export function canvasArea(): Size | null {
  const r = document.querySelector('[data-testid="canvas-view"]')?.getBoundingClientRect();
  return r && r.width > 0 ? r : null;
}
