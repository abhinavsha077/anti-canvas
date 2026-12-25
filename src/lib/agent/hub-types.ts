import type { Artboard, PinComment } from "../types";

/** What an agent can see of a board. View-only state (undo stacks, variants) stays in the browser. */
export type HubBoard = Pick<
  Artboard,
  "id" | "title" | "kind" | "source" | "x" | "y" | "width" | "height" | "tweaks" | "tweakSchema" | "dcPath" | "path" | "error"
> & {
  comments: Pick<PinComment, "id" | "body" | "selector" | "resolved" | "queued">[];
  /** Goes up on every change, whoever made it. */
  rev: number;
  by?: string;
};

export type BoardPush = Omit<HubBoard, "rev" | "by">;

/** One worker on the canvas: a connected agent, or one of several that share its connection. */
export interface Actor {
  id: string;
  /** What the user sees; unique among the agents at work. */
  name: string;
  /** The program behind it, e.g. "Codex". */
  client: string;
}

export type Verb = "read" | "draw" | "write" | "edit" | "tune" | "look" | "import" | "delete";

/** Something an agent does, told to open tabs so they can show it happening. */
export interface AgentAct {
  verb: Verb;
  board?: string;
  /** Where it is or was, for boards the tab does not have. */
  box?: { x: number; y: number; width: number; height: number };
  /** Pieces of source it is about, in order; the page finds the elements they belong to. */
  hints?: string[];
  at: number;
}

export interface HubAgent extends Actor {
  lastSeen: number;
  act?: AgentAct;
}

export interface HubActivity {
  agent: string;
  text: string;
  at: number;
}

export type HubEvent =
  | { type: "hello"; seq: number }
  | { type: "board"; seq: number; board: HubBoard; range?: { start: number; end: number } }
  | { type: "boards"; seq: number; boards: HubBoard[] }
  | { type: "deleted"; seq: number; id: string }
  | { type: "tweaks"; seq: number; id: string; values: Record<string, string | number | boolean> }
  | { type: "capture"; requestId: string; id: string; maxWidth: number }
  | { type: "act"; agent: Actor; act: AgentAct }
  | { type: "presence"; agents: HubAgent[]; activity: HubActivity[] };

export interface SyncRequest {
  clientId: string;
  projectId: string;
  name: string;
  /** Present when a tab opens the project: its full board list and the last change it has. */
  attach?: { seq: number };
  /** Everything up to this change is saved in the tab. */
  ack?: number;
  boards?: BoardPush[];
  deleted?: string[];
  selection?: { id: string; selector: string | null } | null;
  /** Boards that finished drawing, with the error if they failed. */
  rendered?: { id: string; error: string | null }[];
  capture?: { requestId: string; data?: string; mime?: string; error?: string };
}

export interface SyncResponse {
  seq: number;
  /** Agent changes this tab has not seen. */
  boards: HubBoard[];
  deleted: string[];
  agents: HubAgent[];
  activity: HubActivity[];
}
