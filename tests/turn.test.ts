import { describe, expect, it, vi } from "vitest";
import { buildContext, recentHistory, withoutCode } from "@/lib/agent/context";
import { createApplier } from "@/lib/agent/run";
import { createDemoProject } from "@/lib/demo";
import type { ParsedCommand } from "@/lib/agent/parse";
import type { EditFailure } from "@/lib/store";
import type { Artboard, ChatMessage, Project } from "@/lib/types";

const demo = (): Project => createDemoProject("t");
const msg = (role: ChatMessage["role"], content: string, i: number): ChatMessage => ({ id: `m${i}`, role, content, createdAt: i });

describe("what a turn costs", () => {
  it("lists every board but sends only the code in question", () => {
    const p = { ...demo(), selectedArtboardId: "ab-pricing" };
    const text = buildContext(p, "make it calmer");
    for (const b of p.artboards) expect(text).toContain(`${b.id} | ${b.title}`);
    expect(text.match(/<source /g)).toHaveLength(1);
    expect(text).toContain('<source board="ab-pricing">');
    expect(text.endsWith("make it calmer")).toBe(true);
  });

  it("includes a board the request names and the lines the user picked", () => {
    const p = { ...demo(), selectedArtboardId: null };
    const b = p.artboards.find((x) => x.id === "ab-landing")!;
    expect(buildContext(p, `tidy up ${b.title}`)).toContain('<source board="ab-landing">');
    const picked = buildContext(p, "fix", { boardId: b.id, lines: { start: 2, end: 3 } });
    expect(picked).toContain(`<selected-code>\n${b.source.split("\n").slice(1, 3).join("\n")}\n</selected-code>`);
  });

  it("stays short on an imported canvas with hundreds of boards", () => {
    const p = demo();
    const one = p.artboards[0]!;
    const many = Array.from({ length: 300 }, (_, i) => ({ ...one, id: `b${i}`, title: `Screen ${i}`, comments: [], error: i === 7 ? "boom" : null }));
    const text = buildContext({ ...p, artboards: many, selectedArtboardId: "b9" }, "make it calmer");
    expect(text).toContain("b9 | Screen 9 |");
    expect(text).toContain("ERROR: boom");
    expect(text).toContain("b299 Screen 299");
    expect(text.length - one.source.length).toBeLessThan(300 * 20 + 1500);
  });

  it("does not resend old code, so a long chat stays small", () => {
    const big = `<artboard title="Hero" kind="html">${"x".repeat(20_000)}</artboard>`;
    const messages = Array.from({ length: 60 }, (_, i) => msg(i % 2 ? "assistant" : "user", i % 2 ? `Done. ${big}` : `ask ${i}`, i));
    const history = recentHistory(messages);
    expect(JSON.stringify(history).length).toBeLessThan(3000);
    expect(history[0]!.role).toBe("user");
    expect(history.at(-1)!.content).toContain("[Drew Hero]");
  });

  it("hides code in the chat, also while it is being written", () => {
    expect(withoutCode('Here.\n<artboard title="A"><h1>x</h1></artboard>\nOk.')).toBe("Here.\n\n[Drew A]\n\nOk.");
    expect(withoutCode('Here. <artboard title="A" kind="html"><h1>half')).toBe("Here. \n[Working on A…]");
    expect(withoutCode("Here. <artb")).toBe("Here.");
  });
});

describe("applying a reply as it streams", () => {
  it("applies each finished command once, and only redraws the open board", () => {
    const calls: { p: ParsedCommand; streaming: boolean }[] = [];
    const apply = createApplier([], (p, streaming) => (calls.push({ p, streaming }), []));
    const reply = '<edit board="A"><find>x</find><replace>y</replace></edit>ok<artboard title="B" kind="html" width="400" height="300"><h1>Hi</h1><p>more</p></artboard> done';
    for (let i = 1; i <= reply.length; i += 3) apply(reply.slice(0, i));
    apply(reply);
    apply(reply);
    const final = calls.filter((c) => !c.streaming);
    expect(final.flatMap((c) => c.p.edits)).toHaveLength(1);
    expect(final.flatMap((c) => c.p.artboards).map((b) => b.source)).toEqual(["<h1>Hi</h1><p>more</p>"]);
    expect(calls.filter((c) => c.streaming).every((c) => c.p.edits.length === 0)).toBe(true);
  });

  it("puts embedded images back when the model repeats a marker", () => {
    const img = `data:image/png;base64,${"Q".repeat(3000)}`;
    const old = { id: "1", title: "A", source: `<img src="${img}">` } as Artboard;
    const apply = vi.fn<(p: ParsedCommand, streaming: boolean) => EditFailure[]>(() => []);
    createApplier([old], apply)('<artboard title="A" kind="html"><img src="data:elided-0"><p>new</p></artboard>');
    expect(apply.mock.calls[0]![0].artboards[0]!.source).toBe(`<img src="${img}"><p>new</p>`);
  });
});
