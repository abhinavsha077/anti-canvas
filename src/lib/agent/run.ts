"use client";

import { create } from "zustand";
import { unelide } from "../edits";
import { canvasArea, fitView, isVisible } from "../camera";
import { flyTo } from "../fly";
import { locate } from "../frames";
import { hasClientKey } from "../providers";
import { findBoard, useStudio, type EditFailure } from "../store";
import type { Artboard } from "../types";
import { landed, perform, quietSites } from "./crew";
import type { Actor } from "./hub-types";
import { buildContext, recentHistory, withoutCode, type TurnTarget } from "./context";
import { streamOfflineReply } from "./offline";
import { parseAgentOutput, parseStreaming, type ParsedCommand } from "./parse";

/** Whether the server has its own key. Asked once, when the studio opens. */
export const useServerKey = create<{ serverKey: boolean }>(() => ({ serverKey: false }));
export async function checkServerKey() {
  try {
    const res = await fetch("/api/chat");
    if (res.ok) useServerKey.setState((await res.json()) as { serverKey: boolean });
  } catch {
    /* stays offline */
  }
}

export function useModelReady(): boolean {
  const server = useServerKey((s) => s.serverKey);
  const settings = useStudio((s) => s.settings);
  return server || hasClientKey(settings);
}
const modelReady = () => useServerKey.getState().serverKey || hasClientKey(useStudio.getState().settings);

const TICK = 100;
let running: AbortController | null = null;

/** Stops the reply. What is already on the canvas stays, except a board that was cut off half way. */
export const stopTurn = () => running?.abort();

/**
 * Feeds a growing reply to the canvas. Finished commands are applied exactly once; only the board
 * still being written is redrawn, so undo, hand edits and other agents are not overwritten.
 */
export function createApplier(before: Artboard[], apply: (p: ParsedCommand, streaming: boolean) => EditFailure[]) {
  const LISTS = ["edits", "artboards", "dcWrites", "dcSetProps", "files", "resolveCommentIds"] as const;
  type Counts = Record<(typeof LISTS)[number], number>;
  const count = (p: ParsedCommand) => Object.fromEntries(LISTS.map((k) => [k, p[k].length])) as Counts;
  const some = (p: ParsedCommand) => LISTS.some((k) => p[k].length > 0);
  const between = (p: ParsedCommand, from: Counts, to: Counts | null) =>
    ({ ...p, ...Object.fromEntries(LISTS.map((k) => [k, p[k].slice(from[k], to?.[k])])) }) as ParsedCommand;
  let done = count(parseAgentOutput(""));

  return (text: string): EditFailure[] => {
    const all = parseStreaming(text);
    // The model saw markers in place of embedded images; put the images back.
    all.artboards = all.artboards.map((b) => {
      const old = findBoard(before, b.title);
      return old ? { ...b, source: unelide(b.source, old.source) } : b;
    });
    const closed = count(parseAgentOutput(text));
    const finished = between(all, done, closed);
    const open = between(all, closed, null);
    done = closed;
    const failures = some(finished) ? apply(finished, false) : [];
    if (some(open)) apply(open, true);
    return failures;
  };
}

interface Reply {
  text: string;
  failures: EditFailure[];
  note: string;
}

async function* modelReply(messages: { role: string; content: string }[], signal: AbortSignal): AsyncGenerator<string> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ settings: useStudio.getState().settings, messages }),
    signal,
  });
  if (!res.ok || !res.body) {
    const raw = await res.text();
    let message = raw.slice(0, 300);
    try {
      message = (JSON.parse(raw) as { error?: string }).error ?? message;
    } catch {
      /* plain text */
    }
    throw new Error(message || `Request failed (${res.status})`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    yield value;
  }
}

/** The chat has a cursor like any other agent, named after the model that answers. */
function chatActor(): Actor {
  const { provider, model } = useStudio.getState().settings;
  const what = `${model} ${provider}`;
  const name = !modelReady() ? "Studio" : /claude|anthropic/i.test(what) ? "Claude" : /gemini/i.test(what) ? "Gemini" : /gpt|openai/i.test(what) ? "GPT" : "Assistant";
  return { id: "studio-chat", name, client: name };
}

/** Applies a piece of the reply with the cursor where the change lands. */
function withCursor(apply: (p: ParsedCommand, streaming: boolean) => EditFailure[]) {
  const me = chatActor();
  const opened = new Set<string>();
  let looked = 0;
  return (p: ParsedCommand, streaming: boolean): EditFailure[] => {
    const now = useStudio.getState().project;
    if (!streaming) {
      for (const e of p.edits) {
        const board = findBoard(now?.artboards ?? [], e.target) ?? now?.artboards.find((b) => b.id === now.selectedArtboardId);
        if (board) perform(me, { verb: "edit", board: board.id, at: Date.now(), hints: e.edits.slice(0, 5).map((x) => (x.replace.trim() ? x.replace : x.find).slice(0, 400)) });
      }
    }
    const had = new Set(now?.artboards.map((b) => b.id));
    const failures = apply(p, streaming);
    for (const b of useStudio.getState().project?.artboards ?? []) {
      if (b.status !== "streaming" && had.has(b.id)) continue;
      if (!opened.has(b.id)) {
        opened.add(b.id);
        perform(me, { verb: had.has(b.id) ? "write" : "draw", board: b.id, at: Date.now() });
        looked = performance.now() + 1000;
      } else if (performance.now() - looked > 450) {
        // Stay with the end of the page as it grows.
        looked = performance.now();
        void locate(b.id, [b.source.slice(-240)]).then((r) => landed(b.id, me.id, quietSites(r).map((s) => ({ ...s, at: 0 }))));
      }
    }
    return failures;
  };
}

async function receive(chunks: AsyncGenerator<string>, messageId: string, before: Artboard[], signal: AbortSignal): Promise<Reply> {
  const { setMessage, applyParsed, updateArtboard } = useStudio.getState();
  const apply = createApplier(before, withCursor(applyParsed));
  const failures: EditFailure[] = [];
  let raw = "";
  let note = "";
  let last = 0;
  let revealed = false;
  const show = () => {
    const text = raw.split("\u0000")[0]!;
    failures.push(...apply(text));
    setMessage(messageId, text);
    if (!revealed) revealed = revealNew(before);
    return text;
  };
  try {
    for await (const chunk of chunks) {
      if (signal.aborted) break;
      raw += chunk;
      if (Date.now() - last < TICK) continue;
      last = Date.now();
      show();
    }
  } catch (err) {
    if (!signal.aborted) note = err instanceof Error ? err.message : String(err);
  }
  const text = show();

  const tail = raw.split("\u0000")[1];
  if (tail) {
    const end = JSON.parse(tail) as { truncated?: boolean; refused?: boolean; error?: string; input?: number; cached?: number; output?: number };
    if (end.error) note = end.error;
    else if (end.refused) note = "The model declined this request.";
    else if (end.truncated) note = "The reply hit the output limit and was cut off. Ask for a smaller piece at a time.";
    if (end.input || end.output) setMessage(messageId, text, { input: end.input ?? 0, cached: end.cached ?? 0, output: end.output ?? 0 });
  }
  if (signal.aborted) note = "Stopped.";

  // A board cut off half way is worse than the one it was replacing.
  const cut = parseStreaming(text).artboards[parseAgentOutput(text).artboards.length];
  for (const b of useStudio.getState().project?.artboards ?? []) {
    if (b.status !== "streaming") continue;
    const old = cut && findBoard(before, cut.title);
    updateArtboard(b.id, old && old.id === b.id ? { ...old, x: b.x, y: b.y, version: b.version + 1 } : { status: "ready" });
  }
  return { text, failures, note };
}

/** Bring the first new board into view if it landed off screen. */
function revealNew(before: Artboard[]): boolean {
  const { project, view } = useStudio.getState();
  const fresh = project?.artboards.find((b) => !before.some((o) => o.id === b.id));
  if (!fresh) return false;
  const area = canvasArea();
  if (area && !isVisible(fresh, view, area)) flyTo(fitView([fresh], area));
  return true;
}

const settle = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });

/** Things a second try can fix: edits that did not match, and boards this turn broke. */
function problems(failures: EditFailure[], before: Artboard[]): { text: string; boardId?: string } | null {
  const boards = useStudio.getState().project?.artboards ?? [];
  const broken = boards.filter((b) => {
    const old = before.find((o) => o.id === b.id);
    return b.error && !old?.error && (!old || old.source !== b.source);
  });
  if (!failures.length && !broken.length) return null;
  const lines = [
    ...failures.map((f) => `Edit on "${f.board}" was not applied: ${f.errors.join("; ")}`),
    ...broken.map((b) => `"${b.title}" now fails to load: ${b.error}`),
  ];
  return { text: `${lines.join("\n")}\nFix this with <edit>. The source shown is the current one.`, boardId: broken[0]?.id ?? findBoard(boards, failures[0]?.board ?? "")?.id };
}

/** One request from the user, start to finish. Used by the chat and by the code editor. */
export async function runTurn(request: string, target: TurnTarget = {}): Promise<void> {
  const content = request.trim();
  const studio = useStudio.getState();
  const start = studio.project;
  if (!content || !start || studio.busy || studio.readOnly) return;
  const abort = new AbortController();
  running = abort;
  const { signal } = abort;
  const online = modelReady();
  studio.addMessage("user", content);
  const replyId = studio.addMessage("assistant", "");
  studio.setBusy(true);
  const finish = (id: string, r: Reply) => {
    const usage = useStudio.getState().project?.messages.find((m) => m.id === id)?.usage;
    if (r.note) studio.setMessage(id, `${withoutCode(r.text, true)}\n\n${r.note}`.trim(), usage);
  };
  try {
    const history = recentHistory(start.messages);
    const ask = { role: "user", content: buildContext(start, content, target) };
    const chunks = online ? modelReply([...history, ask], signal) : streamOfflineReply(content);
    const reply = await receive(chunks, replyId, start.artboards, signal);
    finish(replyId, reply);

    if (online && !signal.aborted && !reply.note) {
      await settle(700, signal);
      const issue = problems(reply.failures, start.artboards);
      const now = useStudio.getState().project;
      if (issue && now && now.id === start.id && !signal.aborted) {
        const fixId = studio.addMessage("assistant", "");
        const again = buildContext(now, issue.text, { boardId: issue.boardId });
        const messages = [...history, { role: "user", content }, { role: "assistant", content: "Done." }, { role: "user", content: again }];
        const fix = await receive(modelReply(messages, signal), fixId, now.artboards, signal);
        const left = fix.failures.flatMap((f) => f.errors);
        finish(fixId, { ...fix, note: fix.note || (left.length ? `Some changes did not apply: ${left.join("; ")}` : "") });
      }
    }
    if (useStudio.getState().project?.id === start.id) studio.snapshot(`After: ${content.slice(0, 40)}`);
  } finally {
    if (running === abort) running = null;
    studio.setBusy(false);
    studio.persist();
  }
}
