import { nanoid } from "nanoid";
import { holdAwake } from "./awake";
import type { FrameToHost, HostToFrame, Rect } from "./protocol";

/** Mounted artboard frames, so panels and exports can reach one without touching the DOM. */
type Post = (payload: HostToFrame) => void;
type ExportResult = Extract<FrameToHost, { type: "export-result" }>;

const frames = new Map<string, Set<Post>>();
/** Frames whose page has finished drawing; an image taken earlier would be blank. */
const drawn = new Set<string>();
const onDrawn = new Map<string, Set<() => void>>();
const waiting = new Map<string, (r: ExportResult) => void>();

export function registerFrame(boardId: string, post: Post): () => void {
  const set = frames.get(boardId) ?? new Set();
  set.add(post);
  frames.set(boardId, set);
  return () => {
    set.delete(post);
    if (set.size) return;
    frames.delete(boardId);
    drawn.delete(boardId);
  };
}

export function markDrawn(boardId: string): void {
  drawn.add(boardId);
  onDrawn.get(boardId)?.forEach((fn) => fn());
}

function whenDrawn(boardId: string, timeout: number): Promise<void> {
  if (drawn.has(boardId)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const set = onDrawn.get(boardId) ?? new Set();
    onDrawn.set(boardId, set);
    const done = (fn: () => void) => () => {
      clearTimeout(timer);
      set.delete(ready);
      if (!set.size) onDrawn.delete(boardId);
      fn();
    };
    const ready = done(resolve);
    const timer = setTimeout(done(() => reject(new Error("artboard is not on screen"))), timeout);
    set.add(ready);
  });
}

export function postToBoard(boardId: string, payload: HostToFrame): void {
  frames.get(boardId)?.forEach((post) => post(payload));
}

const finding = new Map<string, (sites: Rect[]) => void>();
export const resolveLocate = (requestId: string, sites: Rect[]): void => finding.get(requestId)?.(sites);

/** Where on the board pieces of its source are drawn. Empty when the page does not know, or is asleep. */
export function locate(boardId: string, hints: string[]): Promise<Rect[]> {
  return new Promise((resolve) => {
    const requestId = nanoid(8);
    const done = (sites: Rect[]) => {
      clearTimeout(timer);
      finding.delete(requestId);
      resolve(sites);
    };
    const timer = setTimeout(done, 500, []);
    finding.set(requestId, done);
    postToBoard(boardId, { type: "locate", requestId, hints });
  });
}

export function resolveExport(result: ExportResult): void {
  waiting.get(result.requestId)?.(result);
}

/** Render one board to an image through its live frame. A sleeping board is woken for it. */
export async function captureBoard(
  boardId: string,
  opts: { format?: "png" | "jpeg"; maxWidth?: number; quick?: boolean } = {},
): Promise<ExportResult> {
  const release = holdAwake(boardId);
  try {
    await whenDrawn(boardId, 8000);
    return await new Promise((resolve, reject) => {
      const requestId = nanoid(8);
      const finish = (fn: () => void) => {
        clearTimeout(timer);
        waiting.delete(requestId);
        fn();
      };
      const timer = setTimeout(() => finish(() => reject(new Error("export timed out"))), 15000);
      waiting.set(requestId, (r) => finish(() => (r.error ? reject(new Error(r.error)) : resolve(r))));
      postToBoard(boardId, { type: "export", format: opts.format ?? "png", maxWidth: opts.maxWidth, quick: opts.quick, requestId });
    });
  } finally {
    release();
  }
}
