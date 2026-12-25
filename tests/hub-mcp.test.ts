import { beforeEach, describe, expect, it } from "vitest";
import { CanvasHub } from "@/server/canvas-hub";
import { handleRpc } from "@/server/mcp";
import type { BoardPush, HubEvent } from "@/lib/agent/hub-types";

const board = (id: string, source: string, title = id): BoardPush => ({
  id, title, kind: "html", source, x: 0, y: 0, width: 800, height: 600, tweaks: {}, tweakSchema: {}, comments: [], error: null,
});

let hub: CanvasHub;
let events: HubEvent[];

/** A studio tab: it is subscribed, pushes its boards, and reports each drawn board. */
function openTab(boards: BoardPush[], seq = 0) {
  events = [];
  const close = hub.subscribe("p1", "tab", (e) => {
    events.push(e);
    if (e.type === "board") queueMicrotask(() => hub.sync({ clientId: "tab", projectId: "p1", name: "Demo", rendered: [{ id: e.board.id, error: e.board.source.includes("BROKEN") ? "boom" : null }] }));
  });
  const reply = hub.sync({ clientId: "tab", projectId: "p1", name: "Demo", attach: { seq }, boards });
  return { close, reply };
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, { session: "s", origin: "http://x", hub });
  const result = res!.result as { content: { text: string }[]; isError?: boolean };
  return { text: result.content[0]!.text, error: Boolean(result.isError) };
}

beforeEach(async () => {
  hub = new CanvasHub(null);
  await handleRpc({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-03-26", clientInfo: { name: "codex" } } }, { session: "s", origin: "http://x", hub });
});

describe("MCP over the live hub", () => {
  it("find shows the match itself on a page written as one long line", async () => {
    openTab([board("a", `<div>${"x".repeat(3000)}<h1>Your cart</h1>${"y".repeat(3000)}</div>`)]);
    const { text: out } = await call("canvas_read", { id: "a", find: "your cart" });
    expect(out).toContain("<h1>Your cart</h1>");
    expect(out.length).toBeLessThan(800);
  });

  it("negotiates the protocol, stays silent on notifications, and rejects unknown methods", async () => {
    const ctx = { session: "t", origin: "http://x", hub };
    const init = await handleRpc({ id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, ctx);
    expect((init!.result as { protocolVersion: string }).protocolVersion).toBe("2025-03-26");
    expect(await handleRpc({ method: "notifications/initialized" }, ctx)).toBeNull();
    expect((await handleRpc({ id: 2, method: "nope" }, ctx))!.error).toMatchObject({ code: -32601 });
  });

  it("keeps the tool list small, since every agent pays for it on every session", async () => {
    const res = await handleRpc({ id: 1, method: "tools/list" }, { session: "s", origin: "http://x", hub });
    expect(JSON.stringify(res!.result).length).toBeLessThan(5000);
  });

  it("shows an agent the boards that are open in the studio", async () => {
    openTab([board("b1", "<h1>Hello</h1>", "Landing")]);
    expect((await call("canvas_list")).text).toContain("b1 | Landing | html 800x600 | 1 lines");
    expect((await call("canvas_read", { id: "Landing" })).text).toContain("<h1>Hello</h1>");
  });

  it("sends an edit to the tab with its line range and reports the render", async () => {
    openTab([board("b1", "<h1>Hello</h1>\n<p>x</p>")]);
    const r = await call("canvas_edit", { id: "b1", edits: [{ find: "x", replace: "$1.00" }] });
    expect(r.text).toMatch(/^ok b1 rev 2 · lines 2 · rendered/);
    const e = events.find((e) => e.type === "board");
    expect(e).toMatchObject({ range: { start: 2, end: 2 }, board: { source: "<h1>Hello</h1>\n<p>$1.00</p>", by: "Codex" } });
  });

  it("tells the agent when its change broke the board", async () => {
    openTab([board("b1", "ok")]);
    expect((await call("canvas_edit", { id: "b1", edits: [{ find: "ok", replace: "BROKEN" }] })).text).toContain("RENDER ERROR: boom");
  });

  it("answers a repeat read of an unchanged board in a few words", async () => {
    openTab([board("b1", "x".repeat(5000))]);
    expect((await call("canvas_read", { id: "b1", rev: 1 })).text).toBe("unchanged (rev 1)");
  });

  it("refuses an edit that does not match and leaves the board alone", async () => {
    openTab([board("b1", "abc")]);
    expect((await call("canvas_edit", { id: "b1", edits: [{ find: "zzz", replace: "y" }] })).error).toBe(true);
    expect(hub.find("b1")!.source).toBe("abc");
  });

  it("holds agent work done with no tab open until a tab has saved it", async () => {
    const tab = openTab([board("b1", "old")]);
    tab.close();
    const seen = tab.reply.seq;
    await call("canvas_edit", { id: "b1", edits: [{ find: "old", replace: "agent" }] });
    // The returning tab still has the old text; the agent's newer change must win.
    const back = openTab([board("b1", "old")], seen);
    expect(back.reply.boards.map((b) => b.source)).toEqual(["agent"]);
    hub.sync({ clientId: "tab", projectId: "p1", name: "Demo", ack: back.reply.seq });
    expect(openTab([board("b1", "agent")], 0).reply.boards).toEqual([]);
  });

  it("passes hand edits on to agents and other tabs", async () => {
    openTab([board("b1", "one")]);
    const other: HubEvent[] = [];
    hub.subscribe("p1", "tab2", (e) => other.push(e));
    hub.sync({ clientId: "tab", projectId: "p1", name: "Demo", boards: [board("b1", "two")] });
    expect(other.at(-1)).toMatchObject({ type: "board", board: { source: "two", by: "user" } });
    expect((await call("canvas_read", { id: "b1" })).text).toContain("two");
  });
});
