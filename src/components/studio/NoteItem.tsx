"use client";

import { useEffect, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/cn";
import { useStudio } from "@/lib/store";
import type { Artboard } from "@/lib/types";

const COLOR = /^(#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d\s,.%/deg]+\))$/i;
const colorOf = (v: unknown) => (typeof v === "string" && COLOR.test(v) ? v : undefined);

/** Text on the canvas: a page name, a heading or a sticky note. No frame, so any number stay cheap. */
export function NoteItem({
  note,
  startDrag,
  light,
}: {
  note: Artboard;
  startDrag: (e: React.PointerEvent, id: string) => void;
  light: boolean;
}) {
  const active = useStudio((s) => s.project?.selectedArtboardId === note.id);
  const readOnly = useStudio((s) => s.readOnly);
  // A note added from the toolbar is empty: let the user type at once.
  const [editing, setEditing] = useState(() => note.id === justAdded);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.select(), [editing]);

  const style = String(note.tweaks.style ?? "sticky");
  const shape = style === "rect" || style === "oval" || style === "section";
  const heading = style === "page" || style === "title";
  const size = Math.min(400, Math.max(8, Number(note.tweaks.size) || 24));
  const fill = colorOf(note.tweaks.fill) ?? (style === "sticky" ? "#fff3c4" : undefined);
  const css: React.CSSProperties = {
    left: note.x,
    top: note.y,
    width: note.width,
    minHeight: note.height,
    fontSize: size,
    lineHeight: 1.3,
    color: colorOf(note.tweaks.color) ?? (style === "sticky" ? "#2b2410" : light ? "#1c1917" : "#f5f5f4"),
    background: shape && !note.tweaks.fill ? "transparent" : fill,
    fontWeight: heading || note.tweaks.bold ? 700 : 400,
    fontStyle: note.tweaks.italic ? "italic" : undefined,
    padding: heading ? 0 : 16,
    borderRadius: style === "oval" ? "50%" : 8,
    whiteSpace: style === "page" ? "nowrap" : undefined,
    border: shape ? "2px solid currentColor" : undefined,
  };
  const save = (text: string) => {
    setEditing(false);
    if (!text.trim() && style === "sticky") return useStudio.getState().removeArtboard(note.id);
    if (text !== note.source) useStudio.getState().updateArtboard(note.id, { source: text, title: text.split("\n")[0]!.slice(0, 60) || "Note" });
  };

  return (
    <div
      className={cn(
        "absolute whitespace-pre-wrap break-words",
        editing ? "z-20" : "cursor-grab touch-none active:cursor-grabbing",
        active && "ring-2 ring-white/90",
        // An outline lies behind the boards it goes around.
        shape && "-z-10",
      )}
      style={css}
      data-testid={`note-${note.id}`}
      data-note={style}
      onPointerDown={(e) => !editing && startDrag(e, note.id)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={() => !readOnly && setEditing(true)}
    >
      {editing ? (
        <textarea
          ref={field}
          autoFocus
          defaultValue={note.source}
          aria-label="Note text"
          className="block h-full w-full resize-none bg-transparent outline-none"
          style={{ font: "inherit", color: "inherit", minHeight: note.height - (heading ? 0 : 32) }}
          onPointerDown={(e) => e.stopPropagation()}
          onBlur={(e) => save(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") e.currentTarget.blur();
          }}
        />
      ) : (
        note.source || <span className="opacity-50">Empty note</span>
      )}
    </div>
  );
}

let justAdded = "";
/** Put an empty note in the middle of what the user sees. */
export function addNote(area: { width: number; height: number } | null) {
  const { view, addArtboard } = useStudio.getState();
  const width = 360;
  justAdded = addArtboard({
    title: "Note",
    kind: "note",
    source: "",
    width,
    height: 120,
    tweaks: { style: "sticky", size: 24 },
    tweakSchema: {},
    x: Math.round(((area?.width ?? 800) / 2 - view.panX) / view.zoom - width / 2),
    y: Math.round(((area?.height ?? 600) / 2 - view.panY) / view.zoom - 60),
  });
}

const STYLES = [
  ["sticky", "Sticky note"],
  ["title", "Heading"],
  ["page", "Page name"],
] as const;

export function NoteControls({ note }: { note: Artboard }) {
  const set = (patch: Artboard["tweaks"]) => useStudio.getState().updateArtboard(note.id, { tweaks: { ...note.tweaks, ...patch } });
  const hex = (v: unknown, fallback: string) => (typeof v === "string" && /^#[\da-f]{6}$/i.test(v) ? v : fallback);
  return (
    <div className="space-y-3" data-testid="note-controls">
      <p className="text-[11px] leading-relaxed text-stone-500">Double-click the note to edit its text.</p>
      <Label className="flex items-center justify-between gap-2">
        Style
        <select
          value={String(note.tweaks.style ?? "sticky")}
          onChange={(e) => set({ style: e.target.value })}
          className="rounded border border-white/10 bg-stone-900 px-2 py-1 text-xs"
        >
          {STYLES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Label>
      <Label className="flex items-center justify-between gap-2">
        Text size
        <input type="range" min={12} max={200} value={Number(note.tweaks.size) || 24} onChange={(e) => set({ size: Number(e.target.value) })} />
      </Label>
      <Label className="flex items-center justify-between gap-2">
        Text
        <input type="color" value={hex(note.tweaks.color, "#2b2410")} onChange={(e) => set({ color: e.target.value })} />
      </Label>
      <Label className="flex items-center justify-between gap-2">
        Background
        <input type="color" value={hex(note.tweaks.fill, "#fff3c4")} onChange={(e) => set({ fill: e.target.value })} />
      </Label>
    </div>
  );
}
