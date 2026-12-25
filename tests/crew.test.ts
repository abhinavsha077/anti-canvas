import { beforeEach, describe, expect, it } from "vitest";
import { between, zoomAt } from "@/lib/camera";
import { advance, pickColor, type Mover } from "@/lib/agent/crew";
import type { BoardPush, HubEvent } from "@/lib/agent/hub-types";
import { CanvasHub } from "@/server/canvas-hub";
import { handleRpc } from "@/server/mcp";

const board = (id: string, source: string): BoardPush => ({
  id, title: id, kind: "html", source, x: 0, y: 0, width: 800, height: 600, tweaks: {}, tweakSchema: {}, comments: [], error: null,
});

describe("several agents on one canvas", () => {
  let hub: CanvasHub;
  let events: HubEvent[];
  const acts = () => events.flatMap((e) => (e.type === "act" ? [`${e.agent.name} ${e.act.verb} ${e.act.board}`] : []));
  const join = (session: string, name: string) =>
    handleRpc({ jsonrpc: "2.0", id: 0, method: "initialize", params: { clientInfo: { name } } }, { session, origin: "http://x", hub });
  async function call(session: string, name: string, args: Record<string, unknown> = {}) {
    const res = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, { session, origin: "http://x", hub });
    return (res!.result as { content: { text: string }[] }).content[0]!.text;
  }

  beforeEach(async () => {
    hub = new CanvasHub(null);
    events = [];
    hub.subscribe("p1", "tab", (e) => {
      events.push(e);
      if (e.type === "board") queueMicrotask(() => hub.sync({ clientId: "tab", projectId: "p1", name: "Demo", rendered: [{ id: e.board.id, error: null }] }));
    });
    hub.sync({ clientId: "tab", projectId: "p1", name: "Demo", attach: { seq: 0 }, boards: [board("a", "<h1>Hello</h1>\n<p>World</p>"), board("b", "<p>Two</p>")] });
    await join("s1", "claude-code");
    await join("s2", "codex-mcp-client");
    await join("s3", "gemini-cli-mcp-client");
  });

  it("tells tabs who works where, before the change itself arrives", async () => {
    await Promise.all([
      call("s1", "canvas_edit", { id: "a", edits: [{ find: "Hello", replace: "Hi there" }] }),
      call("s2", "canvas_edit", { id: "b", edits: [{ find: "Two", replace: "2" }] }),
      call("s3", "canvas_read", { id: "a", find: "World" }),
    ]);
    expect(acts()).toEqual(["Claude Code edit a", "Codex edit b", "Gemini CLI read a"]);
    expect(events.findIndex((e) => e.type === "act")).toBeLessThan(events.findIndex((e) => e.type === "board"));
    expect(events.find((e) => e.type === "act")).toMatchObject({ act: { hints: ["Hi there"], box: { width: 800 } } });
  });

  it("both edits survive when two agents change one board at once", async () => {
    await Promise.all([
      call("s1", "canvas_edit", { id: "a", edits: [{ find: "Hello", replace: "Hi" }] }),
      call("s2", "canvas_edit", { id: "a", edits: [{ find: "World", replace: "Earth" }] }),
    ]);
    expect(hub.find("a")!.source).toBe("<h1>Hi</h1>\n<p>Earth</p>");
  });

  it("does not let an agent overwrite what another changed after it looked", async () => {
    await call("s1", "canvas_read", { id: "a" });
    await call("s2", "canvas_edit", { id: "a", edits: [{ find: "World", replace: "Earth" }] });
    // Its own edit on top does not count as having seen the other's.
    await call("s1", "canvas_edit", { id: "a", edits: [{ find: "Hello", replace: "Hi" }] });
    expect(await call("s1", "canvas_write", { id: "a", code: "<p>mine</p>" })).toMatch(/changed after you read it/);
    expect(hub.find("a")!.source).toContain("Earth");
    await call("s1", "canvas_read", { id: "a" });
    expect(await call("s1", "canvas_write", { id: "a", code: "<p>mine</p>" })).toMatch(/^ok a/);
    expect(await call("s1", "canvas_write", { id: "a", code: "<p>mine 2</p>" })).toMatch(/^ok a/);
  });

  it("lists the other agents and their boards, not the caller", async () => {
    await call("s2", "canvas_edit", { id: "b", edits: [{ find: "Two", replace: "2" }] });
    expect(await call("s1", "canvas_list")).toContain("Codex is working on b");
    expect(await call("s2", "canvas_list")).not.toContain("is working on");
  });

  it("gives two of the same program, and subagents on one connection, their own names", async () => {
    await join("s4", "claude-code");
    await call("s1", "canvas_read", { id: "a", lines: "1-1" });
    await call("s4", "canvas_read", { id: "b" });
    await call("s1", "canvas_read", { id: "a", as: "Hero" });
    await call("s1", "canvas_read", { id: "b", as: "Pricing" });
    expect(acts().map((s) => s.split(" read")[0])).toEqual(["Claude Code", "Claude Code 2", "Claude Code · Hero", "Claude Code · Pricing"]);
    const ids = events.flatMap((e) => (e.type === "act" ? [e.agent.id] : []));
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain("s1"); // the session itself stays with its owner
  });

  it("a client that reconnected is listed once", async () => {
    await join("s5", "codex-mcp-client");
    const last = events.findLast((e) => e.type === "presence");
    expect(last?.type === "presence" && last.agents.filter((a) => a.name === "Codex")).toHaveLength(1);
  });
});

describe("motion", () => {
  const mover = (steps: Mover["steps"]): Mover => ({ x: 0, y: 0, vx: 0, vy: 0, box: null, steps, began: 0, last: 0 });

  it("a cursor reaches each stop on time, shows its outline there, and then rests", () => {
    const box = { x: 90, y: 40, width: 50, height: 20 };
    const m = mover([{ at: 0, x: 1000, y: 500 }, { at: 700, x: 1000, y: 500, box }, { at: 1200, x: 1000, y: 500, box: null }]);
    let biggest = 0;
    let t = 0;
    for (; t <= 700; t += 16) {
      const from = m.x;
      expect(advance(m, t)).toBe(true);
      biggest = Math.max(biggest, m.x - from);
    }
    expect(Math.hypot(m.x - 1000, m.y - 500)).toBeLessThan(8);
    expect(biggest).toBeLessThan(140); // glides, never jumps
    advance(m, 720);
    expect(m.box).toEqual(box);
    for (t = 736; t < 1500; t += 16) advance(m, t);
    expect(m.box).toBeNull();
    expect(advance(m, 1600)).toBe(false);
  });

  it("the camera keeps one point of the screen still while it zooms", () => {
    const a = { panX: 20, panY: -40, zoom: 0.3 };
    const b = zoomAt(a, 1.2, 640, 400);
    const under = (v: typeof a) => (640 - v.panX) / v.zoom;
    for (const t of [0.2, 0.5, 0.9]) expect(under(between(a, b, t))).toBeCloseTo(under(a), 6);
    expect(between(a, b, 1)).toBe(b);
  });

  it("agents are told apart by colour, also two of the same program", () => {
    const claude = { id: "x1", name: "Claude Code", client: "Claude Code" };
    const first = pickColor(claude, []);
    expect(pickColor({ ...claude, id: "x2" }, [first])).not.toBe(first);
    expect(pickColor({ id: "c", name: "Codex", client: "Codex" }, [])).not.toBe(first);
  });
});
