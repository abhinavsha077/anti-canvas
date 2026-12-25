"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Bug, Check, Copy, FileCode, Palette, Sparkles, Square, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { boardCode } from "@/lib/agent/context";
import { useLive } from "@/lib/agent/live";
import { runTurn, stopTurn, useModelReady } from "@/lib/agent/run";
import { elide, unelide, type LineRange } from "@/lib/edits";
import { useStudio } from "@/lib/store";

const LINE = 24;
const PAD = 12;
const COMMIT_DELAY = 300;

const QUICK = [
  { label: "Rewrite", icon: Sparkles, prompt: "Rewrite the selected code so it is cleaner. Keep what it shows the same." },
  { label: "Style", icon: Palette, prompt: "Improve the visual styling of the selected part." },
  { label: "Fix", icon: Bug, prompt: "Find and fix what is wrong in the selected code." },
];

const lineLabel = (r: LineRange) => (r.start === r.end ? `line ${r.start}` : `lines ${r.start}-${r.end}`);

/** Code side of the canvas: edited by hand, by the built-in model on a selection, or by an outside agent. */
export function CodeCanvas() {
  const board = useStudio(
    (s) => s.project?.artboards.find((b) => b.id === s.project?.selectedArtboardId) ?? s.project?.artboards[0],
  );
  const saved = useStudio((s) => (board && s.project ? boardCode(s.project, board) : ""));
  const busy = useStudio((s) => s.busy);
  const ready = useModelReady();
  const changed = useLive((s) => (board ? s.changed[board.id] : undefined));
  const id = board?.id;

  // Embedded images are megabytes of noise in an editor, so they are shown as short markers.
  const code = useMemo(() => elide(saved), [saved]);
  // Typing stays local until a short pause; the board is redrawn then, not on every key.
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null);
  const pending = useRef<{ id: string; text: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [selection, setSelection] = useState<(LineRange & { id: string }) | null>(null);
  const [ask, setAsk] = useState("");
  const [copied, setCopied] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const text = draft && draft.id === id ? draft.text : code;
  const lineCount = useMemo(() => text.split("\n").length, [text]);
  const gutter = useMemo(() => Array.from({ length: lineCount }, (_, i) => i + 1).join("\n"), [lineCount]);
  const picked = selection && selection.id === id ? selection : null;

  const commit = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    const { project, setSource } = useStudio.getState();
    const target = project?.artboards.find((b) => b.id === p.id);
    if (project && target) setSource(p.id, unelide(p.text, boardCode(project, target)));
    setDraft(null);
  }, []);

  // Leaving the board or closing the editor saves what was typed.
  useEffect(() => commit, [id, commit]);

  useEffect(() => {
    if (!changed) return;
    const top = (changed.start - 1) * LINE;
    const el = scroller.current;
    if (el && (top < el.scrollTop || top > el.scrollTop + el.clientHeight - LINE * 3)) {
      el.scrollTo({ top: Math.max(0, top - LINE * 3) });
    }
  }, [changed]);

  if (!board || !id) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#07080b] text-xs text-stone-500 border-l border-white/[0.08]">
        Add an artboard to see its code.
      </div>
    );
  }

  function type(next: string) {
    clearTimeout(pending.current?.timer);
    pending.current = { id: id!, text: next, timer: setTimeout(commit, COMMIT_DELAY) };
    setDraft({ id: id!, text: next });
  }

  function onSelect(el: HTMLTextAreaElement) {
    const { selectionStart: a, selectionEnd: b, value } = el;
    if (a === b) return setSelection(null);
    const start = value.slice(0, a).split("\n").length;
    // A selection that ends at the start of a line does not include that line.
    const end = value.slice(0, value[b - 1] === "\n" ? b - 1 : b).split("\n").length;
    setSelection({ id: id!, start, end: Math.max(start, end) });
  }

  function request(prompt: string) {
    if (!prompt.trim() || busy || !ready) return;
    commit();
    setAsk("");
    void runTurn(prompt, { boardId: id, lines: picked ? { start: picked.start, end: picked.end } : undefined });
  }

  return (
    <div
      className="flex flex-col h-full w-full bg-[#07080b] text-stone-100 border-l border-white/[0.08] font-mono text-xs"
      data-testid="code-canvas"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#090a0d] border-b border-white/[0.08]">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-white">
          <FileCode className="h-3.5 w-3.5 shrink-0 text-violet-400" />
          <span className="truncate">{board.dcPath ?? board.title}</span>
          <span className="shrink-0 text-[10px] text-stone-500">{board.kind}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {changed && (
            <Badge
              className="text-[10px] bg-emerald-500/10 text-emerald-300 border-emerald-500/30 flex items-center gap-1 h-6"
              data-testid="code-changed"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {changed.by} changed {lineLabel(changed)}
            </Badge>
          )}
          <Button
            size="icon"
            variant="ghost"
            onClick={() => {
              void navigator.clipboard.writeText(unelide(text, saved));
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="h-6 w-6 text-stone-400 hover:text-white"
            title="Copy source"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      <div ref={scroller} className="flex-1 overflow-auto relative select-text">
        <div className="relative flex min-w-full" style={{ height: lineCount * LINE + PAD * 2 + LINE }}>
          {changed && (
            <div
              className="pointer-events-none absolute inset-x-0 bg-emerald-500/10 border-l-2 border-emerald-400"
              style={{ top: PAD + (changed.start - 1) * LINE, height: (changed.end - changed.start + 1) * LINE }}
            />
          )}
          <pre
            aria-hidden
            className="w-12 shrink-0 m-0 bg-[#060709]/60 border-r border-white/[0.06] select-none text-right pr-3 text-stone-600 text-[11px]"
            style={{ lineHeight: `${LINE}px`, paddingTop: PAD }}
          >
            {gutter}
          </pre>
          <textarea
            data-testid="code-editor"
            aria-label={`Source of ${board.title}`}
            value={text}
            onChange={(e) => type(e.target.value)}
            onBlur={commit}
            onSelect={(e) => onSelect(e.currentTarget)}
            spellCheck={false}
            wrap="off"
            className="flex-1 min-w-0 bg-transparent px-4 text-stone-200 outline-none resize-none text-xs selection:bg-violet-500/30 whitespace-pre overflow-y-hidden overflow-x-auto"
            style={{ lineHeight: `${LINE}px`, paddingTop: PAD }}
          />
        </div>
      </div>

      <div className="border-t border-white/[0.08] bg-[#090a0d] p-2.5 space-y-2">
        {picked && ready && (
          <div className="flex items-center gap-1" data-testid="code-selection">
            <span className="mr-1 text-[10px] text-stone-400">{lineLabel(picked)}:</span>
            {QUICK.map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={busy}
                onClick={() => request(q.prompt)}
                className="flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium bg-white/[0.08] text-stone-300 hover:bg-white/[0.15] transition-colors disabled:opacity-50"
              >
                <q.icon className="size-2.5" /> {q.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <Wand2 className="h-4 w-4 text-violet-400 shrink-0" />
          <input
            type="text"
            data-testid="code-ask"
            aria-label="Ask for a change to this code"
            value={ask}
            disabled={!ready}
            onChange={(e) => setAsk(e.target.value)}
            placeholder={
              ready
                ? picked
                  ? `Change ${lineLabel(picked)}…`
                  : "Ask for a change. Select code to limit it."
                : "Add a model key in Settings, or connect an agent, to edit by asking"
            }
            className="flex-1 min-w-0 bg-stone-900/90 border border-white/[0.08] rounded px-3 py-1.5 text-xs text-stone-200 focus:outline-none focus:border-violet-500/50 transition-colors"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) request(ask);
            }}
          />
          {busy ? (
            <Button size="sm" variant="secondary" onClick={stopTurn} className="h-7 px-3 text-xs">
              <Square className="h-3 w-3 mr-1" /> Stop
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={!ready || !ask.trim()}
              onClick={() => request(ask)}
              className="h-7 px-3 bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
            >
              Change <ArrowRight className="h-3 w-3 ml-1" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
