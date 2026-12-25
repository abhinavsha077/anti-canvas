"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useStudio } from "@/lib/store";
import { ArtboardFrame } from "./ArtboardFrame";
import { AgentCursors } from "./AgentCursors";
import { BoardLife } from "./BoardLife";
import { NoteItem } from "./NoteItem";
import { pageOf } from "@/lib/import";
import { shotOf, useAwake } from "@/lib/awake";
import { readDrop, runImport, useImport } from "@/lib/import/client";
import { PresentDock } from "./PresentDock";
import { cn } from "@/lib/cn";
import { DC_DRAG_MIME } from "@/lib/dc/types";
import { isTyping } from "@/lib/keys";
import { canvasArea, fitView, spotInView, zoomAt, ZOOM_MIN } from "@/lib/camera";
import { flyTo, glideTo, headedFor } from "@/lib/fly";
import { unfollow, useCrew } from "@/lib/agent/crew";
import { DEFAULT_CANVAS_PREFS, type Artboard, type TweakMap } from "@/lib/types";
import { Hand, Layers, X, ZoomIn, ZoomOut, Maximize } from "lucide-react";

type Slot = { x: number; y: number; s: number; w: number; h: number };
const TITLE_H = 30;
const NO_BOARDS: Artboard[] = [];

function presentSlots(pages: Artboard[]): Record<string, Slot> | null {
  if (pages.length !== 3) return null;
  const [a, b, c] = pages as [Artboard, Artboard, Artboard];
  const gap = 56;
  const small = (bd: Artboard) => bd.height + TITLE_H;
  const right = Math.max(b.width, c.width);
  const colH = small(b) + gap + small(c);
  const s = (colH - TITLE_H * 2) / a.height;
  return {
    [a.id]: { x: 0, y: 0, s, w: a.width * s, h: colH },
    [b.id]: { x: a.width * s + gap, y: 0, s: 1, w: right, h: small(b) },
    [c.id]: { x: a.width * s + gap, y: small(b) + gap, s: 1, w: right, h: small(c) },
  };
}

export function CanvasView() {
  const boards = useStudio((s) => s.project?.artboards ?? NO_BOARDS);
  const { hasProject, presenting, selectedId, prefs, readOnly } = useStudio(
    useShallow((s) => ({
      hasProject: Boolean(s.project),
      presenting: Boolean(s.project?.presenting),
      selectedId: s.project?.selectedArtboardId ?? null,
      prefs: s.project?.canvasPrefs ?? DEFAULT_CANVAS_PREFS,
      readOnly: s.readOnly,
    })),
  );
  const setCanvas = useStudio((s) => s.setCanvas);
  const selectArtboard = useStudio((s) => s.selectArtboard);
  const updateArtboard = useStudio((s) => s.updateArtboard);
  const placeDc = useStudio((s) => s.placeDc);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const [touchPanMode, setTouchPanMode] = useState(false);
  const drag = useRef<{ id: string; ox: number; oy: number; ax: number; ay: number } | null>(null);
  const pan = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest?.("[data-canvas-ui]")) return;
      e.preventDefault();
      unfollow();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? el.clientHeight : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      // A mouse wheel moves in big steps, which are glided through; a trackpad is followed exactly.
      const move = Math.max(Math.abs(dx), Math.abs(dy)) >= 50 ? glideTo : setCanvas;
      const view = headedFor();
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        // Exponential, so zooming in and back out returns to the same place at any speed.
        move(zoomAt(view, view.zoom * Math.exp(-dy * 0.0015), e.clientX - rect.left, e.clientY - rect.top));
      } else {
        const sideways = e.shiftKey && !dx;
        move({ ...view, panX: view.panX - (sideways ? dy : dx), panY: view.panY - (sideways ? 0 : dy) });
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [hasProject, setCanvas]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTyping(e.target)) return;
      // Outside the canvas, Space presses the focused button.
      const el = e.target as Element | null;
      if (el?.closest?.("button, a, summary, [role]") && !wrapRef.current?.contains(el)) return;
      e.preventDefault();
      setSpace(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpace(false);
    };
    const release = () => setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
    };
  }, []);

  const fitAllToView = useCallback(() => {
    const boards = useStudio.getState().project?.artboards;
    const rect = wrapRef.current?.getBoundingClientRect();
    unfollow();
    if (boards?.length && rect) flyTo(fitView(boards, rect));
  }, []);

  // Presenting borrows the camera and gives it back.
  useEffect(() => {
    if (!presenting) return;
    const before = useStudio.getState().view;
    return () => setCanvas(before);
  }, [presenting, setCanvas]);

  useEffect(() => {
    if (!presenting) return;
    const p = useStudio.getState().project;
    const wrap = wrapRef.current;
    if (!p || !wrap) return;
    const pages = p.artboards.filter((b) => b.page);
    const slots = presentSlots(pages);
    const targets = pages.length ? pages : p.artboards.filter((b) => b.id === selectedId);
    if (!targets.length) return;
    const rects = targets.map((b) => slots?.[b.id] ?? { x: b.x, y: b.y, w: b.width, h: b.height, s: 1 });
    const minX = Math.min(...rects.map((r) => r.x));
    const minY = Math.min(...rects.map((r) => r.y));
    const maxX = Math.max(...rects.map((r) => r.x + r.w));
    const maxY = Math.max(...rects.map((r) => r.y + r.h));
    const rect = wrap.getBoundingClientRect();
    const padX = 32;
    const padY = slots ? 96 : 120;
    const zx = (rect.width - padX * 2) / Math.max(1, maxX - minX);
    const zy = (rect.height - padY * 2) / Math.max(1, maxY - minY);
    const zoom = Math.min(Math.max(ZOOM_MIN, Math.min(zx, zy)), 1.05);
    setCanvas({
      zoom,
      panX: (rect.width - (maxX - minX) * zoom) / 2 - minX * zoom,
      panY: 20 - minY * zoom,
    });
  }, [presenting, selectedId, setCanvas]);

  const startDrag = useCallback(
    (e: React.PointerEvent, id: string) => {
      const { view, project, readOnly } = useStudio.getState();
      const board = project?.artboards.find((b) => b.id === id);
      e.stopPropagation();
      selectArtboard(id);
      if (!board || readOnly || e.button !== 0) return;
      drag.current = { id, ox: e.clientX / view.zoom, oy: e.clientY / view.zoom, ax: board.x, ay: board.y };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    [selectArtboard],
  );

  const pages = useMemo(() => boards.filter((b) => b.page), [boards]);
  const headings = useMemo(() => boards.filter((b) => b.kind === "note" && b.tweaks.style === "page"), [boards]);
  const slots = useMemo(() => (presenting ? presentSlots(pages) : null), [presenting, pages]);
  if (!hasProject) return null;
  const light = prefs.theme === "light";
  const visibleBoards = presenting ? (pages.length ? pages : boards.filter((b) => b.id === selectedId)) : boards;
  const grabbing = space || panning || touchPanMode;

  function onPointerDown(e: React.PointerEvent) {
    if ((e.target as Element).closest("[data-canvas-ui]")) return;
    if (space || touchPanMode || e.button === 1 || e.altKey) {
      e.preventDefault();
      const { view } = useStudio.getState();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      unfollow();
      setCanvas(view); // stops a flight that is still under way
      pan.current = { x: view.panX, y: view.panY, px: e.clientX, py: e.clientY };
      setPanning(true);
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    const { view } = useStudio.getState();
    if (pan.current) {
      setCanvas({
        ...view,
        panX: pan.current.x + (e.clientX - pan.current.px),
        panY: pan.current.y + (e.clientY - pan.current.py),
      });
      return;
    }
    if (drag.current) {
      const d = drag.current;
      let x = d.ax + e.clientX / view.zoom - d.ox;
      let y = d.ay + e.clientY / view.zoom - d.oy;
      if (prefs.snap) {
        x = Math.round(x / 24) * 24;
        y = Math.round(y / 24) * 24;
      }
      if (x !== d.ax || y !== d.ay) updateArtboard(d.id, { x: Math.round(x), y: Math.round(y) });
    }
  }

  function onPointerUp() {
    pan.current = null;
    drag.current = null;
    setPanning(false);
  }

  return (
    <div
      ref={wrapRef}
      className={cn(
        "relative h-full w-full overflow-hidden select-none",
        light ? "bg-[#f5f5f7]" : "bg-[#08090c]",
        grabbing ? "cursor-grab active:cursor-grabbing" : "cursor-default",
        prefs.reduceMotion && "[&_*]:!transition-none",
      )}
      data-testid="canvas-view"
      data-canvas-theme={prefs.theme}
      data-canvas-density={prefs.density}
      data-canvas-grid={prefs.grid ? "on" : "off"}
      data-canvas-snap={prefs.snap ? "on" : "off"}
      data-reduce-motion={prefs.reduceMotion ? "on" : "off"}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={(e) => {
        if (e.target === e.currentTarget && !grabbing) selectArtboard(null);
      }}
      onDragOver={(e) => {
        if (readOnly) return;
        if (e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes(DC_DRAG_MIME) || e.dataTransfer.types.includes("text/plain")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        if (!readOnly && e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          void readDrop(e.dataTransfer).then((files) => runImport(files));
          return;
        }
        const path = e.dataTransfer.getData(DC_DRAG_MIME) || e.dataTransfer.getData("text/plain");
        if (readOnly || !path.endsWith(".dc.html")) return;
        e.preventDefault();
        const { view } = useStudio.getState();
        const rect = e.currentTarget.getBoundingClientRect();
        placeDc(path, {
          x: (e.clientX - rect.left - view.panX) / view.zoom,
          y: (e.clientY - rect.top - view.panY) / view.zoom,
        });
      }}
    >
      {prefs.grid && <Grid light={light} />}

      <Stage>
        {visibleBoards.map((b) => (
          b.kind === "note" ? (
            <NoteItem key={b.id} note={b} startDrag={startDrag} light={light} />
          ) : (
            <BoardItem key={b.id} id={b.id} slot={slots?.[b.id]} startDrag={startDrag} />
          )
        ))}
      </Stage>

      {/* While panning, boards must not swallow the pointer. */}
      {grabbing && <div className="absolute inset-0 z-20" />}

      <BoardLife wrap={wrapRef} />
      {!presenting && <AgentCursors wrap={wrapRef} />}
      {!presenting && <ImportStatus />}
      {!presenting && (
        <CanvasDock headings={headings} fit={fitAllToView} touchPan={touchPanMode} setTouchPan={setTouchPanMode} wrap={wrapRef} />
      )}

      {!readOnly && <PresentDock />}
    </div>
  );
}

/** Only this element re-renders while the camera moves; its children keep their identity. */
function Stage({ children }: { children: React.ReactNode }) {
  const { panX, panY, zoom } = useStudio((s) => s.view);
  return (
    <div
      className="absolute origin-top-left"
      data-testid="canvas-stage"
      style={{ transform: `translate(${panX}px, ${panY}px) scale(${zoom})` }}
    >
      {children}
    </div>
  );
}

function Grid({ light }: { light: boolean }) {
  const { panX, panY, zoom } = useStudio((s) => s.view);
  // Far out the dots would merge into a grey wash, so space them wider.
  const step = 24 * zoom * (zoom < 0.4 ? 4 : 1);
  return (
    <div
      className="pointer-events-none absolute inset-0 opacity-40"
      data-testid="canvas-grid"
      style={{
        backgroundImage: light
          ? "radial-gradient(circle at 1px 1px, rgba(0,0,0,0.12) 1px, transparent 0)"
          : "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.1) 1px, transparent 0)",
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${panX}px ${panY}px`,
      }}
    />
  );
}

const onOff = (v: unknown) => (v === undefined ? "" : v ? "on" : "off");

const BoardItem = memo(function BoardItem({
  id,
  slot,
  startDrag,
}: {
  id: string;
  slot?: Slot;
  startDrag: (e: React.PointerEvent, id: string) => void;
}) {
  const board = useStudio((s) => s.project?.artboards.find((b) => b.id === id));
  const active = useStudio((s) => s.project?.selectedArtboardId === id);
  const presenting = useStudio((s) => Boolean(s.project?.presenting));
  const awake = useAwake((s) => !s.live || s.live.has(id));
  const shot = useAwake((s) => (board ? shotOf(board, s.shots)?.url : undefined));
  const selectArtboard = useStudio((s) => s.selectArtboard);
  const compareVariant = useStudio((s) => {
    const p = s.project;
    if (!p?.compareVariantId) return undefined;
    const selected = p.artboards.find((b) => b.id === p.selectedArtboardId);
    return selected?.variants?.find((v) => v.id === p.compareVariantId);
  });
  const compareTweaks = useMemo<TweakMap | undefined>(
    () =>
      compareVariant && {
        ...(compareVariant.theme ?? compareVariant.tweaks),
        ...Object.fromEntries(
          Object.entries(compareVariant.sections ?? {}).flatMap(([sid, s]) => [
            [`sec:${sid}:layout`, s.layout],
            [`sec:${sid}:visible`, s.visible],
            [`sec:${sid}:order`, s.order],
            [`sec:${sid}:variant`, s.variant],
          ]),
        ),
      },
    [compareVariant],
  );
  // Browsers pause frames that are off screen, so a chart there never draws. While a picture of this
  // board is taken, or an agent waits to hear about it, it lies unseen inside the view.
  const held = useAwake((s) => Boolean(s.held[id]));
  // The spot goes along with the camera, which may still be gliding; once the board itself is in
  // view it is shown where it belongs.
  const aside = useStudio(
    useShallow((s) => {
      const b = held && !slot && s.project?.artboards.find((x) => x.id === id);
      const area = b ? canvasArea() : null;
      return b && area ? spotInView(b, s.view, area) : null;
    }),
  );
  const drawnBy = useCrew((s) => s.fresh[id]);
  if (!board) return null;
  const vendorBase = window.location.origin;
  const split = Boolean(compareTweaks && (active || (presenting && board.page)));

  return (
    <div
      className={cn("absolute group transition-shadow", drawnBy && "board-fresh")}
      style={
        slot
          ? { left: slot.x, top: slot.y, transform: `scale(${slot.s})`, transformOrigin: "top left" }
          : aside
            ? { left: aside.x, top: aside.y, opacity: 0, pointerEvents: "none", zIndex: -1 }
            : { left: board.x, top: board.y }
      }
      data-testid={`artboard-${board.id}`}
      data-artboard="true"
      data-kind={board.kind}
      data-dc-path={board.dcPath ?? ""}
      data-tweak-mood={String(board.tweaks.mood ?? "")}
      data-tweak-plan-count={String(board.tweaks.planCount ?? "")}
      data-tweak-metric-density={String(board.tweaks.metricDensity ?? "")}
      data-tweak-social-proof={onOff(board.tweaks.socialProof)}
      data-tweak-billing={String(board.tweaks.billing ?? "")}
      data-tweak-sparkline={onOff(board.tweaks.sparkline)}
    >
      {drawnBy && <div className="board-outline" style={{ "--by": drawnBy } as React.CSSProperties} />}
      <div className="mb-2.5 flex items-center gap-2">
        <button
          type="button"
          data-testid={`artboard-title-${board.id}`}
          className={cn(
            "cursor-grab active:cursor-grabbing touch-none whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium transition-colors shadow-sm",
            active
              ? "bg-white text-stone-950 font-semibold shadow-md"
              : "bg-[#101216]/90 text-stone-400 hover:text-white border border-white/10",
          )}
          title="Double-click to zoom to it"
          onPointerDown={(e) => startDrag(e, id)}
          onDoubleClick={() => {
            const area = canvasArea();
            if (area) flyTo(fitView([board], area));
          }}
        >
          {board.title}
        </button>
        {board.kind === "dc" && (
          <span className="rounded bg-violet-500/15 border border-violet-500/30 px-1.5 py-0.5 text-[9px] font-mono text-violet-300 uppercase">
            DC
          </span>
        )}
        <span className="text-[10px] text-stone-500 font-mono bg-black/40 px-1.5 py-0.5 rounded border border-white/5">
          {board.width}×{board.height}
        </span>
      </div>

      <div
        className={cn(
          "overflow-hidden transition-shadow",
          presenting
            ? "rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.7)] ring-1 ring-white/15"
            : active
              ? "rounded-lg ring-2 ring-white/90 shadow-2xl"
              : "rounded-lg ring-1 ring-white/10 hover:ring-white/20 shadow-md",
        )}
        onClick={(e) => {
          e.stopPropagation();
          selectArtboard(id);
        }}
      >
        {split ? (
          <div
            className="relative overflow-hidden"
            style={{ width: board.width, height: board.height }}
            data-testid="compare-split"
          >
            <div className="absolute inset-0 overflow-hidden" style={{ clipPath: "inset(0 50% 0 0)" }}>
              <ArtboardFrame board={board} vendorBase={vendorBase} tweaksOverride={compareTweaks} frameKey="a" />
            </div>
            <div className="absolute inset-0 overflow-hidden" style={{ clipPath: "inset(0 0 0 50%)" }}>
              <ArtboardFrame board={board} vendorBase={vendorBase} frameKey="b" />
            </div>
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-px bg-white/80" />
            <span className="pointer-events-none absolute top-3 left-3 z-10 rounded bg-black/55 px-1.5 text-[10px] font-semibold text-white">
              A
            </span>
            <span className="pointer-events-none absolute top-3 right-3 z-10 rounded bg-black/55 px-1.5 text-[10px] font-semibold text-white">
              B
            </span>
          </div>
        ) : awake ? (
          <ArtboardFrame board={board} vendorBase={vendorBase} poster={shot} />
        ) : (
          <button
            type="button"
            className="relative block cursor-pointer overflow-hidden bg-white text-left"
            style={{ width: board.width, height: board.height }}
            aria-label={`Select ${board.title}`}
            data-testid={`artboard-asleep-${id}`}
          >
            {shot ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data URI, nothing to optimise
              <img src={shot} alt="" draggable={false} className="h-full w-full" />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center p-8 text-center text-5xl font-medium text-stone-300">{board.title}</span>
            )}
          </button>
        )}
      </div>

      {!presenting &&
        board.comments
          .filter((c) => !c.resolved)
          .map((c) => (
            <button
              key={c.id}
              type="button"
              className="absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-stone-200 text-[10px] font-bold text-stone-900 shadow-md ring-2 ring-stone-900"
              style={{ left: c.x, top: c.y + 28 }}
              title={c.body || "Empty note: write it in the Notes tab"}
              data-testid={`comment-${c.id}`}
              onClick={(e) => {
                e.stopPropagation();
                selectArtboard(id);
              }}
            >
              {c.body ? "!" : "+"}
            </button>
          ))}
    </div>
  );
});

/** What the last import brought in, and what it could not find. */
function ImportStatus() {
  const { busy, message, warnings, failed } = useImport();
  useEffect(() => {
    if (busy || !message || warnings.length || failed) return;
    const timer = setTimeout(() => useImport.setState({ message: "" }), 6000);
    return () => clearTimeout(timer);
  }, [busy, message, warnings, failed]);
  if (!message) return null;
  return (
    <div
      data-canvas-ui
      data-testid="import-status"
      role={failed ? "alert" : "status"}
      className="absolute bottom-4 left-4 z-30 flex max-w-sm items-start gap-3 rounded-xl border border-white/10 bg-[#0e1015]/95 px-3.5 py-2.5 text-xs leading-relaxed text-stone-200 shadow-2xl select-text"
    >
      <div className="min-w-0 break-words">
        <p>{message}</p>
        {warnings.map((w) => (
          <p key={w} className="text-stone-400">
            {w}
          </p>
        ))}
      </div>
      {!busy && (
        <button type="button" aria-label="Dismiss" className="text-stone-400 hover:text-white" onClick={() => useImport.setState({ message: "", warnings: [], failed: false })}>
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/** Jump list of an imported canvas's pages. */
function PagesMenu({ headings }: { headings: Artboard[] }) {
  const [open, setOpen] = useState(false);
  function go(page: Artboard) {
    setOpen(false);
    const { project } = useStudio.getState();
    const area = canvasArea();
    if (!project || !area) return;
    unfollow();
    flyTo(fitView(project.artboards.filter((b) => b === page || pageOf(b, headings) === page), area));
  }
  return (
    <div className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button
        type="button"
        data-testid="pages-menu"
        aria-expanded={open}
        className="flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors text-[11px] font-medium"
        title="Go to a page"
        onClick={() => setOpen(!open)}
      >
        <Layers className="size-3" />
        <span>pages</span>
      </button>
      {open && (
        <div className="absolute right-0 bottom-8 max-h-80 w-56 overflow-y-auto rounded-lg border border-white/10 bg-[#141519] p-1.5 shadow-xl">
          {headings.map((h) => (
            <button
              key={h.id}
              type="button"
              className="block w-full truncate rounded px-2.5 py-1.5 text-left text-xs text-stone-300 hover:bg-white/10"
              onClick={() => go(h)}
            >
              {h.source}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CanvasDock({
  headings,
  fit,
  touchPan,
  setTouchPan,
  wrap,
}: {
  headings: Artboard[];
  fit: () => void;
  touchPan: boolean;
  setTouchPan: (on: boolean) => void;
  wrap: React.RefObject<HTMLDivElement | null>;
}) {
  const zoom = useStudio((s) => s.view.zoom);
  /** Clicks add up: each starts from where the last one is heading. */
  const zoomTo = (next: (zoom: number) => number) => {
    const view = headedFor();
    const r = wrap.current?.getBoundingClientRect();
    unfollow();
    flyTo(zoomAt(view, next(view.zoom), (r?.width ?? 0) / 2, (r?.height ?? 0) / 2), 180);
  };
  return (
    <div
      data-canvas-ui
      className="absolute right-4 bottom-4 z-30 flex items-center gap-1 rounded-xl border border-white/10 bg-[#0e1015]/90 px-2.5 py-1.5 text-xs text-stone-300 shadow-2xl backdrop-blur-md"
    >
      <button
        type="button"
        className="flex h-6 w-6 items-center justify-center rounded-lg hover:bg-white/10 hover:text-white transition-colors"
        title="Zoom Out"
        onClick={() => zoomTo((z) => z * 0.9)}
      >
        <ZoomOut className="size-3.5" />
      </button>
      <button
        type="button"
        data-testid="zoom-label"
        title="Reset Zoom (100%)"
        onClick={() => zoomTo(() => 1)}
        className="px-2 py-0.5 rounded-md font-mono text-[11px] hover:bg-white/10 hover:text-white transition-colors"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        data-testid="zoom-in"
        className="flex h-6 w-6 items-center justify-center rounded-lg hover:bg-white/10 hover:text-white transition-colors"
        title="Zoom In"
        onClick={() => zoomTo((z) => z * 1.1)}
      >
        <ZoomIn className="size-3.5" />
      </button>
      <div className="h-3.5 w-px bg-white/10 mx-1" />
      {headings.length > 1 && <PagesMenu headings={headings} />}
      <button
        type="button"
        className="flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors text-[11px] font-medium"
        title="Fit All Artboards in View"
        onClick={fit}
      >
        <Maximize className="size-3" />
        <span>fit</span>
      </button>
      <button
        type="button"
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-lg transition-colors",
          touchPan ? "bg-white text-stone-900" : "text-stone-400 hover:text-white hover:bg-white/10",
        )}
        title={touchPan ? "Disable Pan Drag" : "Enable Touch Pan"}
        aria-pressed={touchPan}
        onClick={() => setTouchPan(!touchPan)}
      >
        <Hand className="size-3.5" />
      </button>
    </div>
  );
}
