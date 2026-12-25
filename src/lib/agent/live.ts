"use client";

import { create } from "zustand";
import { nanoid } from "nanoid";
import { changedLines, type LineRange } from "../edits";
import { canvasArea, fitView } from "../camera";
import { holdAwake } from "../awake";
import { flyTo } from "../fly";
import { captureBoard } from "../frames";
import { useStudio } from "../store";
import type { Artboard, Project } from "../types";
import { clearCrew, perform, syncCrew } from "./crew";
import type { BoardPush, HubActivity, HubAgent, HubBoard, HubEvent, SyncRequest, SyncResponse } from "./hub-types";

/** Two-way link between this tab and the hub that external agents (MCP, REST) work through. */
interface LiveState {
  online: boolean;
  agents: HubAgent[];
  activity: HubActivity[];
  /** Lines the last agent change touched, by board id. */
  changed: Record<string, LineRange & { by: string; at: number }>;
}

export const useLive = create<LiveState>(() => ({ online: false, agents: [], activity: [], changed: {} }));

const clientId = nanoid(10);
const PUSH_DELAY = 250;

interface Link {
  projectId: string;
  /** What the hub is known to hold, compared by reference so a push never re-sends or echoes. */
  known: Map<string, unknown[]>;
  selection: string;
  acked: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  urgent: boolean;
  rendered: Map<string, string | null>;
  /** What each frame said last, and which boards an agent is waiting to hear about. */
  said: Map<string, string | null>;
  awaited: Set<string>;
}
let link: Link | null = null;

/** A component board's editable source is its file, not the flattened page. */
const codeOf = (p: Project, b: Artboard) =>
  (b.dcPath ? p.files.find((f) => f.path === b.dcPath)?.content : undefined) ?? b.source;

const signature = (p: Project, b: Artboard) => [
  codeOf(p, b), b.title, b.kind, b.x, b.y, b.width, b.height, b.tweaks, b.tweakSchema, b.comments,
];
const sameSignature = (a: unknown[] | undefined, b: unknown[]) => Boolean(a && a.every((v, i) => v === b[i]));

const toPush = (p: Project, b: Artboard): BoardPush => ({
  id: b.id,
  title: b.title,
  kind: b.kind,
  source: codeOf(p, b),
  x: b.x,
  y: b.y,
  width: b.width,
  height: b.height,
  tweaks: b.tweaks,
  tweakSchema: b.tweakSchema,
  dcPath: b.dcPath,
  path: b.path,
  error: b.error,
  comments: b.comments.map(({ id, body, selector, resolved, queued }) => ({ id, body, selector, resolved, queued })),
});

const selectionOf = (p: Project) =>
  p.selectedArtboardId ? { id: p.selectedArtboardId, selector: p.selectedSelector } : null;

async function send(body: Omit<SyncRequest, "clientId" | "projectId" | "name">): Promise<SyncResponse | null> {
  const p = useStudio.getState().project;
  if (!p) return null;
  try {
    const res = await fetch("/api/canvas/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId, projectId: p.id, name: p.name, ...body } satisfies SyncRequest),
    });
    return res.ok ? ((await res.json()) as SyncResponse) : null;
  } catch {
    return null; // the event stream reconnects and attaches again
  }
}

function openProject(l: Link): Project | null {
  const p = useStudio.getState().project;
  return link === l && p?.id === l.projectId ? p : null;
}

/** On every (re)connect: hand over this tab's boards and collect agent changes it missed. */
async function attach(l: Link) {
  const p = openProject(l);
  if (!p) return;
  const boards = p.artboards.filter((b) => b.status !== "streaming");
  const sent = new Map(boards.map((b) => [b.id, signature(p, b)]));
  const res = await send({
    attach: { seq: p.hubSeq ?? 0 },
    boards: boards.map((b) => toPush(p, b)),
    selection: selectionOf(p),
  });
  if (!res || !openProject(l)) return;
  l.known = sent;
  useLive.setState({ online: true, agents: res.agents, activity: res.activity });
  syncCrew(res.agents);
  if (res.boards.length || res.deleted.length) merge(l, res.boards, res.deleted, res.seq);
  schedule(l);
}

function merge(l: Link, boards: HubBoard[], deleted: string[], seq: number, range?: LineRange) {
  const before = openProject(l);
  if (!before) return;
  useStudio.getState().mergeRemote(boards, deleted, seq);
  const after = useStudio.getState().project!;
  const changed = { ...useLive.getState().changed };
  for (const b of after.artboards) {
    const incoming = boards.find((r) => r.id === b.id);
    if (!incoming) continue;
    l.known.set(b.id, signature(after, b));
    const old = before.artboards.find((x) => x.id === b.id);
    const lines = range ?? (old ? changedLines(codeOf(before, old), codeOf(after, b)) : null);
    if (incoming.by !== "user") l.awaited.add(b.id);
    if (incoming.by !== "user" && boards.length === 1) {
      // On a large canvas it may be asleep, and the agent waits to hear whether its change works.
      const release = holdAwake(b.id);
      setTimeout(release, 4000);
    }
    if (lines && incoming.by !== "user") changed[b.id] = { ...lines, by: incoming.by ?? "Agent", at: Date.now() };
  }
  for (const id of deleted) l.known.delete(id);
  useLive.setState({ changed });
}

function schedule(l: Link, delay = PUSH_DELAY) {
  // An answer an agent waits for is never put off by later changes.
  if (l.urgent && delay >= PUSH_DELAY) return;
  l.urgent = delay < PUSH_DELAY;
  clearTimeout(l.timer);
  l.timer = setTimeout(() => {
    l.urgent = false;
    void push(l);
  }, delay);
}

async function push(l: Link) {
  if (!useLive.getState().online || !openProject(l)) return;
  const newest = openProject(l)?.hubSeq ?? 0;
  // Saved first: the hub forgets a change once it hears this tab has it.
  if (newest > l.acked) await useStudio.getState().flush();
  const p = openProject(l);
  if (!p) return;

  const changed = p.artboards.filter((b) => b.status !== "streaming" && !sameSignature(l.known.get(b.id), signature(p, b)));
  const ids = new Set(p.artboards.map((b) => b.id));
  const deleted = [...l.known.keys()].filter((id) => !ids.has(id));
  const selection = JSON.stringify(selectionOf(p));
  const rendered = [...l.rendered].map(([id, error]) => ({ id, error }));
  if (!changed.length && !deleted.length && !rendered.length && selection === l.selection && newest <= l.acked) return;

  const sent = changed.map((b) => [b.id, signature(p, b)] as const);
  const was = { selection: l.selection, acked: l.acked };
  l.rendered.clear();
  l.selection = selection;
  l.acked = newest;
  const res = await send({
    ...(newest > was.acked ? { ack: newest } : {}),
    ...(changed.length ? { boards: changed.map((b) => toPush(p, b)) } : {}),
    ...(deleted.length ? { deleted } : {}),
    ...(selection !== was.selection ? { selection: selectionOf(p) } : {}),
    ...(rendered.length ? { rendered } : {}),
  });
  if (!res) {
    Object.assign(l, was);
    return;
  }
  for (const [id, sig] of sent) l.known.set(id, sig);
  for (const id of deleted) l.known.delete(id);
}

function onEvent(l: Link, e: HubEvent) {
  switch (e.type) {
    case "hello":
      return void attach(l);
    case "presence":
      syncCrew(e.agents);
      return useLive.setState({ agents: e.agents, activity: e.activity });
    case "act":
      return perform(e.agent, e.act);
    case "board":
      return merge(l, [e.board], [], e.seq, e.range);
    case "boards": {
      merge(l, e.boards, [], e.seq);
      // A whole import: show it, unless the user is busy with a board.
      const area = canvasArea();
      const { project } = useStudio.getState();
      if (area && project && !project.selectedArtboardId && !project.presenting) flyTo(fitView(e.boards, area));
      return;
    }
    case "deleted":
      return merge(l, [], [e.id], e.seq);
    case "tweaks": {
      const board = openProject(l)?.artboards.find((b) => b.id === e.id);
      if (board) useStudio.getState().setTweaks(e.id, { ...board.tweaks, ...e.values });
      return merge(l, [], [], e.seq);
    }
    case "capture":
      captureBoard(e.id, { format: "jpeg", maxWidth: e.maxWidth }).then(
        (r) => send({ capture: { requestId: e.requestId, data: r.data } }),
        (err: unknown) => send({ capture: { requestId: e.requestId, error: err instanceof Error ? err.message : String(err) } }),
      );
  }
}

/** The frame drew a board (or failed to). An agent waiting on its edit gets the answer. */
export function reportRender(boardId: string, error: string | null): void {
  const l = link;
  if (!l) return;
  const board = useStudio.getState().project?.artboards.find((b) => b.id === boardId);
  if (!board || board.status === "streaming") return;
  const awaited = l.awaited.delete(boardId);
  if (!awaited && l.said.has(boardId) && l.said.get(boardId) === error) return;
  l.said.set(boardId, error);
  l.rendered.set(boardId, error);
  // Nobody waits for the others: let them gather, a large canvas draws many boards.
  schedule(l, awaited ? 30 : 1000);
}

/** Keep the open project in step with the hub until the returned function is called. */
export function connectLive(projectId: string): () => void {
  const l: Link = { projectId, known: new Map(), selection: "", acked: 0, timer: undefined, urgent: false, rendered: new Map(), said: new Map(), awaited: new Set() };
  link = l;
  const source = new EventSource(`/api/canvas/events?project=${encodeURIComponent(projectId)}&client=${clientId}`);
  source.onmessage = (m) => {
    if (link === l) onEvent(l, JSON.parse(m.data as string) as HubEvent);
  };
  source.onerror = () => useLive.setState({ online: false });
  const unsubscribe = useStudio.subscribe((now, before) => {
    if (now.project !== before.project && now.project?.id === projectId) schedule(l);
  });
  return () => {
    unsubscribe();
    source.close();
    clearTimeout(l.timer);
    if (link === l) link = null;
    clearCrew();
    useLive.setState({ online: false, changed: {} });
  };
}
