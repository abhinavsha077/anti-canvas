"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Artboard, TweakMap } from "@/lib/types";
import { compileArtboard, hasPageScript } from "@/lib/sandbox/compile";
import { framePage } from "@/lib/sandbox/inline";
import { loadTailwind, tailwindReady, usesTailwind } from "@/lib/sandbox/tailwind";
import { acceptFromFrame, encodeHost, type FrameToHost, type HostToFrame } from "@/lib/protocol";
import { useShallow } from "zustand/react/shallow";
import { canvasArea, fitView } from "@/lib/camera";
import { flyTo } from "@/lib/fly";
import { designParts } from "@/lib/design/compile";
import { markDrawn, registerFrame, resolveExport, resolveLocate } from "@/lib/frames";
import { linkedBoard } from "@/lib/import";
import { changing, landed, quietSites } from "@/lib/agent/crew";
import { reportRender } from "@/lib/agent/live";
import { useStudio } from "@/lib/store";
import { cn } from "@/lib/cn";

interface Props {
  board: Artboard;
  vendorBase: string;
  tweaksOverride?: TweakMap;
  frameKey?: string;
  /** Picture to show until the page is ready. */
  poster?: string;
}

/** One loaded document. Its id doubles as the iframe's React key and message nonce. */
interface Doc {
  id: string;
  html: string;
  /** Runs code of its own, so changing it means loading it again. */
  scripted: boolean;
}

const EMPTY_FILES: never[] = [];
const NO_PARTS: string[] = [];
/** Reads the file of another board on the canvas. */
const readBoardFile = (path: string) => useStudio.getState().project?.artboards.find((b) => b.path === path)?.source;
const SHELL = "<!DOCTYPE html><html><head></head><body></body></html>";

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

function useTailwind(source: string): boolean {
  const needed = useMemo(() => usesTailwind(source), [source]);
  const [ready, setReady] = useState(tailwindReady);
  useEffect(() => {
    if (!needed || ready) return;
    let live = true;
    // If the stylesheet cannot load, show the board unstyled rather than not at all.
    loadTailwind()
      .catch((err) => console.warn("Tailwind unavailable:", err))
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [needed, ready]);
  return ready || !needed;
}

/** The document once this browser's frames can show it. Pages without outside files are ready at once. */
function useFramePage(doc: Doc | null): Doc | null {
  const plain = !doc || (!doc.html.includes("/vendor/") && !doc.html.includes("/api/asset/"));
  const [ready, setReady] = useState<{ from: Doc; doc: Doc } | null>(null);
  useEffect(() => {
    if (plain || !doc) return;
    let live = true;
    void framePage(doc.html).then((html) => live && setReady({ from: doc, doc: html === doc.html ? doc : { ...doc, html } }));
    return () => {
      live = false;
    };
  }, [doc, plain]);
  return plain ? doc : ready?.from === doc ? ready!.doc : null;
}

/**
 * Shows a board without flashes. Pages with no script are patched in place; the rest load in a
 * second hidden iframe that replaces the visible one once it is ready.
 */
export const ArtboardFrame = memo(function ArtboardFrame({ board, vendorBase, tweaksOverride, frameKey = "", poster }: Props) {
  const nodes = useRef(new Map<string, HTMLIFrameElement>());
  const mode = useStudio((s) => s.project?.mode ?? "preview");
  const files = useStudio((s) => (board.kind === "dc" ? (s.project?.files ?? EMPTY_FILES) : EMPTY_FILES));
  const parts = useStudio(
    useShallow((s) => (board.kind === "design" && s.project ? designParts(board.source, board.path ?? "", readBoardFile) : NO_PARTS)),
  );
  const active = useStudio((s) => s.project?.selectedArtboardId === board.id || Boolean(s.project?.presenting));
  const readOnly = useStudio((s) => s.readOnly);
  const styled = useTailwind(board.source);

  const tweaks = tweaksOverride ?? board.tweaks;
  const streaming = board.status === "streaming";
  const isDc = board.kind === "dc";
  // An HTML board's source also changes when a knob or a hand edit is saved back. The frame shows
  // those already; `version` is what marks a real new document.
  const sourceKey = board.kind === "html" ? null : board.source;
  const dcTweaks = isDc ? tweaks : null;

  const compiled = useMemo<Doc | null>(
    () => {
      if (!styled) return null;
      const compile = (nonce: string) =>
        compileArtboard({
          kind: board.kind,
          source: board.source,
          nonce,
          vendorBase,
          tweaks,
          tweakSchema: board.tweakSchema,
          files,
          dcPath: board.dcPath,
          path: board.path,
          read: readBoardFile,
          dcProps: tweaksOverride ? { ...board.dcProps, ...tweaksOverride } : (board.dcProps ?? tweaks),
        });
      const draft = compile("");
      const id = `${board.id}:${frameKey}:${hash(draft)}`;
      return { id, html: compile(id), scripted: board.kind === "react" || hasPageScript(draft) };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board.id, board.kind, board.version, sourceKey, board.dcPath, dcTweaks, files, parts, board.path, vendorBase, frameKey, styled],
  );

  const next = useFramePage(compiled);

  const patchable = board.kind === "html" || isDc || board.kind === "svg" || board.kind === "markdown" || (board.kind === "design" && !next?.scripted);
  const [shown, setShown] = useState<Doc | null>(null);
  /** The page an agent just replaced, fading out over the new one. */
  const [leaving, setLeaving] = useState<Doc | null>(null);
  const [shell] = useState<Doc>(() => {
    const id = `${board.id}:${frameKey}:shell`;
    return { id, scripted: false, html: compileArtboard({ kind: "html", source: SHELL, nonce: id, vendorBase }) };
  });

  // Half-written React cannot run: keep showing what is there until it is complete.
  const hold = streaming && !patchable;
  const base = shown ?? (streaming && patchable ? shell : null);
  const patchLive = Boolean(next && base && patchable && (streaming || (!base.scripted && !next.scripted)));
  const target = patchLive ? base : hold ? (shown ?? shell) : next;
  const old = leaving && leaving.id !== shown?.id && leaving.id !== target?.id ? leaving : null;
  const docs = [old, shown, target].filter((d, i, all): d is Doc => d !== null && all.findIndex((o) => o?.id === d.id) === i);
  const front = shown ?? target;
  // Compared by identity: undoing back to the loaded document still has to be sent.
  const patch = patchLive && next !== base ? next!.html : null;

  const post = useCallback((payload: HostToFrame) => {
    for (const [id, node] of nodes.current) node.contentWindow?.postMessage(encodeHost(payload, id), "*");
  }, []);

  // The message handler reads the latest values without re-subscribing on every knob change.
  const latest = useRef({ board, mode, tweaks, patch, target, shown, readOnly, frameKey, vendorBase });
  useEffect(() => {
    latest.current = { board, mode, tweaks, patch, target, shown, readOnly, frameKey, vendorBase };
  });
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(null), 720);
    return () => clearTimeout(timer);
  }, [leaving]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const hit = [...nodes.current].find(([, node]) => node.contentWindow === e.source);
      if (!hit) return;
      const [id, node] = hit;
      const msg = acceptFromFrame(e.data, id);
      if (!msg) return;
      const reply = (payload: HostToFrame) => node.contentWindow?.postMessage(encodeHost(payload, id), "*");
      const now = latest.current;
      if (msg.type === "ready") {
        reply({ type: "init", vendorBase: now.vendorBase, nonce: id });
        reply({ type: "set-mode", mode: now.mode });
        reply({ type: "apply-tweaks", tweaks: now.tweaks });
        if (now.patch && now.target?.id === id) reply({ type: "patch-html", html: now.patch });
        return;
      }
      if (msg.type === "loaded" && now.target?.id === id) {
        setShown(now.target);
        const agent = now.shown && now.shown.id !== id ? changing(now.board.id, ["edit", "write", "tune"]) : undefined;
        if (agent) {
          setLeaving(now.shown);
          if (agent.act?.hints) reply({ type: "locate", requestId: `show:${agent.id}`, hints: agent.act.hints });
        }
      }
      if (msg.type === "shown") return landed(now.board.id, msg.by, msg.sites);
      if (msg.type === "located") {
        const by = /^show:(.+)/.exec(msg.requestId)?.[1];
        return by ? landed(now.board.id, by, quietSites(msg.sites)) : resolveLocate(msg.requestId, msg.sites);
      }
      if (msg.type === "wheel") {
        const r = node.getBoundingClientRect();
        const scale = r.width / Math.max(1, node.offsetWidth);
        node.dispatchEvent(
          new WheelEvent("wheel", {
            deltaX: msg.dx,
            deltaY: msg.dy,
            ctrlKey: msg.mod,
            clientX: r.left + msg.x * scale,
            clientY: r.top + msg.y * scale,
            bubbles: true,
            cancelable: true,
          }),
        );
        return;
      }
      handleBoardMessage(now.board.id, msg, reply, now.readOnly);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => post({ type: "set-mode", mode }), [mode, post]);
  useEffect(() => {
    if (patch) post({ type: "patch-html", html: patch, show: changing(board.id, ["edit", "write"])?.id });
  }, [patch, post, board.id]);
  useEffect(() => post({ type: "apply-tweaks", tweaks, show: changing(board.id, ["tune"])?.id }), [tweaks, patch, post, board.id]);
  useEffect(() => (frameKey ? undefined : registerFrame(board.id, post)), [board.id, frameKey, post]);

  return (
    <div
      className="relative overflow-hidden bg-white"
      style={{ width: board.width, height: board.height }}
      data-testid={`artboard-frame-${board.id}`}
    >
      {docs.map((doc) => (
        <iframe
          key={doc.id}
          ref={(node) => {
            if (!node) return;
            const map = nodes.current;
            map.set(doc.id, node);
            return () => void map.delete(doc.id);
          }}
          title={board.title}
          sandbox={readOnly ? "allow-scripts allow-forms" : "allow-scripts allow-forms allow-downloads"}
          srcDoc={doc.html}
          className={cn("absolute inset-0 h-full w-full border-0 bg-white", doc === old && "page-leaving")}
          style={doc.id === front?.id || doc === old ? undefined : { opacity: 0, pointerEvents: "none" }}
          aria-hidden={doc.id === front?.id ? undefined : true}
        />
      ))}
      {poster && !shown && (
        // eslint-disable-next-line @next/next/no-img-element -- a data URI, nothing to optimise
        <img src={poster} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
      )}
      {/* First click selects the board; after that the page itself is in use. */}
      {mode === "preview" && !active && (
        <button
          type="button"
          aria-label={`Select ${board.title}`}
          className="absolute inset-0 z-[1] cursor-pointer bg-transparent"
          data-testid={`artboard-select-${board.id}`}
          onClick={(e) => {
            e.stopPropagation();
            useStudio.getState().selectArtboard(board.id);
          }}
        />
      )}
      {streaming && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden">
          <div className="h-full w-1/2 animate-pulse bg-amber-400" />
        </div>
      )}
      {board.error && (
        <div className="absolute inset-x-3 bottom-3 z-[2] rounded-md bg-red-950/90 px-3 py-2 text-xs text-red-100" role="alert">
          Load error: {board.error}
        </div>
      )}
    </div>
  );
});

function handleBoardMessage(id: string, msg: FrameToHost, reply: (p: HostToFrame) => void, readOnly: boolean) {
  const studio = useStudio.getState();
  const board = studio.project?.artboards.find((b) => b.id === id);
  if (!board) return;
  switch (msg.type) {
    case "loaded":
    case "patched":
      markDrawn(id);
      if (msg.type === "loaded" && msg.ok === false) return reportRender(id, board.error);
      if (board.error || (board.status !== "ready" && board.status !== "streaming")) {
        studio.updateArtboard(id, { error: null, status: "ready" });
      }
      return reportRender(id, null);
    case "error":
      // Half-written markup fails in ways that fix themselves.
      if (board.status === "streaming") return;
      if (board.error !== msg.message) studio.updateArtboard(id, { error: msg.message, status: "error" });
      return reportRender(id, msg.message);
    case "export-result":
      return resolveExport(msg);
    case "open-link":
      return openLink(board, msg.href);
    case "key":
      window.dispatchEvent(new KeyboardEvent("keydown", { key: msg.key, shiftKey: msg.shift, ctrlKey: msg.mod }));
      return;
  }
  if (readOnly) {
    // A shared page is someone else's code: it must not spend this viewer's key.
    if (msg.type === "complete") reply({ type: "complete-result", id: msg.id, error: "Not available in a shared view" });
    return;
  }
  switch (msg.type) {
    case "selected":
      return studio.applySelection(id, msg);
    case "text-changed":
      // Generated markup reloads when its source changes, so wait until the user is done typing.
      if (board.kind !== "html" && !msg.done) return;
      if (msg.html !== msg.before) {
        const ok = studio.editElement(id, { path: msg.path, tag: msg.tag, selector: msg.selector, before: savedMarkup(id, msg) }, { html: msg.html });
        if (ok) remember(id, msg);
        else if (msg.done) studio.updateArtboard(id, { error: "This text is produced by the page's code. Change it in Code view." });
      }
      if (msg.done) pendingEdits.delete(id);
      return;
    case "comment-pin":
      studio.selectArtboard(id);
      return studio.addComment(id, { x: msg.x, y: msg.y, selector: msg.selector, body: "", resolved: false, queued: true });
    case "complete":
      return void proxyComplete(msg.id, msg.prompt, reply);
  }
}

/** Follow a link in a page: to the board it names, or to the web in a new tab. */
function openLink(from: Artboard, href: string) {
  // Only a real click counts; a page must not open tabs by itself.
  if (!navigator.userActivation?.isActive) return;
  const { project, selectArtboard } = useStudio.getState();
  if (!project) return;
  if (/^(?:https?:)?\/\//i.test(href)) return void window.open(href, "_blank", "noopener,noreferrer");
  const to = linkedBoard(project.artboards, from, href);
  if (!to) return;
  selectArtboard(to.id);
  const area = canvasArea();
  if (area && !project.presenting) flyTo(fitView([to], area));
}

/** While one element is being typed in, the source already holds the previous keystrokes, not the original text. */
type TextChange = Extract<FrameToHost, { type: "text-changed" }>;
const pendingEdits = new Map<string, { path: string; html: string }>();
const savedMarkup = (id: string, msg: TextChange) => {
  const last = pendingEdits.get(id);
  return last?.path === msg.path.join() ? last.html : msg.before;
};
const remember = (id: string, msg: TextChange) => pendingEdits.set(id, { path: msg.path.join(), html: msg.html });

async function proxyComplete(id: string, prompt: string, reply: (p: HostToFrame) => void) {
  try {
    const res = await fetch("/api/complete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, settings: useStudio.getState().settings }),
    });
    const json = (await res.json()) as { text?: string; error?: string };
    reply({ type: "complete-result", id, text: json.text, error: json.error });
  } catch (err) {
    reply({ type: "complete-result", id, error: err instanceof Error ? err.message : "complete failed" });
  }
}
