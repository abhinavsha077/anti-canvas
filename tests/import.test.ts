import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DRAWING, MAX_LIVE, planLive } from "@/lib/awake";
import { compileDesign, designImports } from "@/lib/design/compile";
import { editDesign } from "@/lib/design/edit";
import { designTweaks, parseDesign, resolvePath } from "@/lib/design/parse";
import { importFiles, isClaudeLink, linkedBoard, pageOf, pastedFile, placeImport, type ImportFile } from "@/lib/import";
import { compileArtboard, detectKind } from "@/lib/sandbox/compile";
import { CanvasHub } from "@/server/canvas-hub";
import { readImport } from "@/server/import-path";
import { callTool } from "@/server/mcp";

const file = (name: string, data: string | number[]): ImportFile => ({ path: name, data: typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data) });
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4];
const saved: string[] = [];
const save = async (data: Uint8Array, mime: string) => {
  saved.push(mime);
  return `/api/asset/${"0".repeat(63)}${saved.length}.${mime.split("/")[1]!.replace("jpeg", "jpg")}`;
};
afterEach(() => void saved.splice(0));

const design = (body: string, props = "{}", logic = "class Component extends DCLogic { renderVals() { return {}; } }") => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><script src="./support.js"></script></head>
<body><x-dc><helmet><style>body { margin: 0; }</style></helmet>${body}</x-dc>
<script type="text/x-dc" data-dc-script data-props='${props}'>${logic}</script></body></html>`;

const CANVAS = {
  v: 3,
  title: "My Shop",
  pages: [{ id: "web", name: "Website" }, { id: "app", name: "Phone app" }],
  boards: {
    "Main.dc.html": { x: 0, y: 0, w: 1000, h: 700, page: "web" },
    "Cart.dc.html": { x: 1100, y: 0, w: 1000, h: 700, page: "web", title: "Your cart" },
    "Phone.dc.html": { x: 0, y: 0, w: 390, h: 844, page: "app" },
    "Gone.dc.html": { x: 0, y: 900, w: 10, h: 10, page: "app" },
  },
  order: ["Cart.dc.html", "Main.dc.html"],
  notes: {
    t: { x: 0, y: -200, text: "Website", kind: "title1", page: "web" },
    t2: { x: 0, y: 1000, text: "Checkout", kind: "title2", page: "web" },
    s: { x: 50, y: 900, text: "Ask about\nshipping", w: 300, page: "web" },
    a: { x: 0, y: 0, kind: "arrow", page: "web" },
  },
};
const ID = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const canvasFiles = () => [
  file("shop/project/canvas.json", JSON.stringify(CANVAS)),
  file("shop/project/Main.dc.html", design(`<a href="Cart.dc.html">Cart</a><img src="/_blob/${ID}"><i style="background:url(&quot;/_blob/${ID}&quot;)"></i>`)),
  file("shop/project/Cart.dc.html", design(`<h1>Cart</h1><img src="/_blob/ffffffffffffffffffffffffffffffff">`)),
  file("shop/project/Phone.dc.html", design("<p>Hi</p>")),
  file(`shop/${ID}.jpg`, JPEG),
];

describe("a Claude design canvas", () => {
  it("comes in with its layout, pages, notes and pictures", async () => {
    const r = await importFiles(canvasFiles(), save);
    expect(r.name).toBe("My Shop");
    const by = (t: string) => r.boards.find((b) => b.title === t && b.kind === "design")!;
    expect(r.boards.filter((b) => b.kind === "design")).toHaveLength(3);
    expect(by("Main")).toMatchObject({ kind: "design", path: "my-shop/Main.dc.html", width: 1000, height: 700 });
    // Pages both start at 0,0 there; here they lie apart.
    expect(by("Your cart").x - by("Main").x).toBe(1100);
    const phone = by("Phone");
    for (const b of [by("Main"), by("Your cart")]) expect(phone.x >= b.x + b.width || phone.y >= b.y + b.height).toBe(true);
    const page = r.boards.filter((b) => b.tweaks.style === "page");
    expect(page.map((b) => b.source)).toEqual(["Website", "Phone app"]);
    expect(pageOf(phone, page)?.source).toBe("Phone app");
    expect(pageOf(by("Your cart"), page)?.source).toBe("Website");
    // The heading that only repeats the page's name is left out.
    expect(r.boards.filter((b) => b.tweaks.style === "title").map((b) => b.source)).toEqual(["Checkout"]);
    expect(r.boards.find((b) => b.tweaks.style === "sticky")).toMatchObject({ source: "Ask about\nshipping", width: 300 });
    // The picture is stored once and used in both places.
    expect(saved).toEqual(["image/jpeg"]);
    expect(by("Main").source.match(/\/api\/asset\//g)).toHaveLength(2);
    expect(r.warnings.join("\n")).toMatch(/1 picture.*ffffffff/);
    expect(r.warnings.join("\n")).toMatch(/Gone\.dc\.html/);
    expect(r.warnings.join("\n")).toMatch(/1 drawn shape/);
  });

  it("imported again, updates boards where the user put them", async () => {
    const r = await importFiles(canvasFiles(), save);
    const now = r.boards.map((b, i) => ({ ...b, id: String(i), x: b.x + 500, y: b.y + 90 }));
    const again = placeImport(now, r.boards);
    expect(again.fresh).toHaveLength(0);
    expect(again.again).toHaveLength(r.boards.length);
    const more = placeImport(now.slice(1), r.boards);
    expect(more.fresh).toHaveLength(1);
    expect(more.fresh[0]!.x).toBe(r.boards[0]!.x + 500);
  });

  it("links lead to the board they name", async () => {
    const { boards } = await importFiles(canvasFiles(), save);
    const main = boards.find((b) => b.title === "Main")!;
    expect(linkedBoard(boards, main, "Cart.dc.html")?.title).toBe("Your cart");
    expect(linkedBoard(boards, main, "/Phone.dc.html?x=1#top")?.title).toBe("Phone");
    expect(linkedBoard([{ title: "Pricing plans" }, { title: "Home" }], { title: "Home" }, "pricing-plans.html")?.title).toBe("Pricing plans");
    expect(linkedBoard(boards, main, "nothing.html")).toBeUndefined();
  });
});

describe("other files", () => {
  it("a page with its own styles, script and picture becomes one document", async () => {
    const r = await importFiles(
      [
        file("site/index.html", '<html><head><title>Home</title><link rel="stylesheet" href="css/a.css"></head><body><img src="img/p.png"><script src="app.js" defer></script></body></html>'),
        file("site/css/a.css", "b{background:url(../img/p.png)}"),
        file("site/app.js", 'document.title = "</script>"'),
        file("site/img/p.png", [0x89, 0x50, 0x4e, 0x47]),
        file("site/readme.md", "# not a board"),
        file("site/node_modules/x/index.html", "<p>no</p>"),
      ],
      save,
    );
    expect(r.boards.map((b) => b.title)).toEqual(["Home"]);
    const src = r.boards[0]!.source;
    expect(src).not.toMatch(/href="css|src="app|img\/p\.png/);
    expect(src.match(/\/api\/asset\//g)).toHaveLength(2);
    expect(src).toContain("<\\/script>");
    expect(src.indexOf("document.title")).toBeGreaterThan(src.indexOf("<img"));
  });

  it("artifacts keep their kind, zipped or not", async () => {
    const zip = new JSZip();
    zip.file("a/App.jsx", "export default function App(){ return <b>x</b> }");
    zip.file("a/logo.svg", "<svg></svg>");
    zip.file("a/flow.mermaid", "graph TD; A-->B");
    const r = await importFiles([{ path: "x.zip", data: await zip.generateAsync({ type: "uint8array" }) }], save);
    expect(r.boards.map((b) => b.kind).sort()).toEqual(["mermaid", "react", "svg"]);
    expect(pastedFile("```jsx\nexport default function A(){}\n```").path).toBe("Pasted.jsx");
    expect(pastedFile("flowchart LR\nA-->B").path).toBe("Pasted.mermaid");
    await expect(importFiles([file("a.txt", "x")], save)).rejects.toThrow(/No pages/);
  });

  it("this studio's own ZIP comes back as it was", async () => {
    const board = { id: "q", title: "One", kind: "html", source: '<img src="/api/asset/abc.jpg">', x: 5, y: 6, width: 300, height: 200, tweaks: { a: 1 }, tweakSchema: {} };
    const r = await importFiles([file("canvas.json", JSON.stringify({ name: "Mine", artboards: [board], files: [{ path: "a.css", content: "b{}" }] })), file("assets/abc.jpg", JPEG)], save);
    expect(r).toMatchObject({ name: "Mine", files: [{ path: "a.css" }] });
    expect(r.boards[0]).toMatchObject({ title: "One", x: 5, y: 6, tweaks: { a: 1 } });
    expect(r.boards[0]!.source).toContain("/api/asset/000");
  });

  it("claude.ai links are recognised, look-alikes are not", () => {
    expect(isClaudeLink("https://claude.ai/public/artifacts/x")).toBe(true);
    expect(isClaudeLink("https://notclaude.ai/x")).toBe(false);
  });
});

describe("design files", () => {
  const card = design("<b>{{label}}</b>", '{"label":{"editor":"text","default":"Buy"},"$preview":{"width":200,"height":80}}');
  it("without logic become plain HTML, with logic keep running", () => {
    const plain = compileDesign({ source: design("<h1>Hi</h1>"), vendorBase: "" });
    expect(plain).toContain("<h1>Hi</h1>");
    expect(plain).not.toMatch(/<script|<x-dc/);
    const live = compileDesign({ source: design('<dc-import name="Card"></dc-import>'), path: "s/Main.dc.html", read: (p) => (p === "s/Card.dc.html" ? card : undefined), vendorBase: "" });
    expect(live).toContain("react.production.min.js");
    expect(live).toContain("s/Card.dc.html");
    expect(designImports(design('<dc-import name="ui/Card"></dc-import>'), "s/a/Main.dc.html")).toEqual(["s/a/ui/Card.dc.html"]);
  });
  it("are told apart from this studio's components", () => {
    expect(detectKind(card)).toBe("design");
    expect(detectKind('<script type="application/atelier-dc">{}</script>')).toBe("dc");
    expect(compileArtboard({ kind: "design", source: design("<p>a</p>"), nonce: "n", vendorBase: "" })).toContain("data-atelier-rt");
  });
  it("offer their declared knobs", () => {
    expect(designTweaks(parseDesign(card).props)).toEqual({ label: { label: "Label", type: "text", value: "Buy" } });
    expect(parseDesign(card).preview).toEqual({ width: 200, height: 80 });
  });
  it("change by hand without touching anything else", () => {
    // No browser here: markup this simple prints as it was written.
    vi.stubGlobal("DOMParser", class { parseFromString = (html: string) => ({ body: { innerHTML: html } }); });
    const src = design('<div>\n  <p class="a">One</p><p style="color: red">Two</p></div>');
    const out = editDesign(src, { path: [0, 1], tag: "p", selector: "p", before: "Two" }, { html: "Three" })!;
    expect(out).toBe(src.replace("Two", "Three"));
    expect(editDesign(src, { path: [0, 1], tag: "p", selector: "p", before: "Two" }, { styles: { color: "blue" } })).toContain('style="color: blue"');
    expect(editDesign(src, { path: [0, 1], tag: "h1", selector: "p", before: "Two" }, { html: "x" })).toBeNull();
    // Text that comes from data cannot be typed over.
    expect(editDesign(card, { path: [0], tag: "b", selector: "b", before: "Buy" }, { html: "x" })).toBeNull();
    vi.unstubAllGlobals();
  });
  it("paths stay inside the canvas folder", () => {
    expect(resolvePath("../Card.dc.html", "s/a/Main.dc.html")).toBe("s/Card.dc.html");
    expect(resolvePath("/Card.dc.html", "s/a/Main.dc.html")).toBe("s/Card.dc.html");
  });
});

describe("agents", () => {
  it("import a folder in one short call, and list a large canvas briefly", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "canvas-"));
    try {
      await mkdir(path.join(dir, "project"));
      const boards = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`B${i}.dc.html`, { x: i * 500, y: 0, w: 400, h: 300, page: "p" }]));
      await writeFile(path.join(dir, "project/canvas.json"), JSON.stringify({ title: "Big", pages: [{ id: "p", name: "First" }, { id: "q", name: "Second" }], boards }));
      for (let i = 0; i < 60; i++) await writeFile(path.join(dir, `project/B${i}.dc.html`), design(`<p>${i}</p>`));
      await writeFile(path.join(dir, ".env"), "SECRET=1");
      await writeFile(path.join(dir, "notes.txt"), "private");
      expect((await readImport(dir)).map((f) => f.path)).not.toEqual(expect.arrayContaining([".env"]));
      await expect(readImport(path.join(dir, "notes.txt"))).rejects.toThrow(/Import takes/);
      await expect(readImport("relative")).rejects.toThrow(/absolute/);

      const hub = new CanvasHub(null);
      const say = async (name: string, args: Record<string, unknown>) => (await callTool(hub, name, args, { id: "c", name: "Codex", client: "Codex" }, "http://x")).content.map((c) => (c.type === "text" ? c.text : "")).join("");
      const first = await say("canvas_import", { path: dir });
      expect(first).toMatch(/^ok “Big”: 60 boards, 1 notes \(61 new, 0 updated\)/);
      expect(await say("canvas_import", { path: dir })).toMatch(/0 new, 61 updated/);
      const list = await say("canvas_list", {});
      expect(list).toContain("[First]");
      expect(list.length).toBeLessThan(1500);
      expect(await say("canvas_list", { find: "B59" })).toMatch(/design 400x300/);
      expect(await say("canvas_import", { path: "https://claude.ai/x" })).toMatch(/connector/);
      expect(await say("canvas_write", { title: "Hello", code: "Remember this", kind: "note" })).toMatch(/^ok/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("a large canvas", () => {
  const boards = Array.from({ length: 200 }, (_, i) => ({ id: String(i), x: (i % 20) * 1100, y: Math.floor(i / 20) * 900, width: 1000, height: 800 }));
  const area = { width: 1400, height: 900 };
  const plan = (zoom: number, shots: boolean, forced = new Set<string>()) => planLive(boards, { zoom, panX: 0, panY: 0 }, area, { forced, hasShot: () => shots });
  it("runs few boards, whatever the zoom", () => {
    for (const z of [0.02, 0.1, 0.4, 0.5, 1]) expect(plan(z, true)!.size).toBeLessThanOrEqual(MAX_LIVE);
    expect(plan(1, true)!.has("0")).toBe(true);
    expect(plan(1, true)!.has("199")).toBe(false);
  });
  it("shows pictures when far out, drawing the missing ones a few at a time", () => {
    expect(plan(0.05, true)!.size).toBe(0);
    expect(plan(0.05, false)!.size).toBe(DRAWING);
    expect(plan(0.05, true, new Set(["7"]))!.has("7")).toBe(true);
  });
  it("leaves small canvases alone", () => {
    expect(planLive(boards.slice(0, 24), { zoom: 1, panX: 0, panY: 0 }, area, { forced: new Set(), hasShot: () => false })).toBeNull();
  });
});
