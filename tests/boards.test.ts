// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { fitView, isVisible } from "@/lib/camera";
import { artboardToStandaloneHtml, exportHtml } from "@/lib/export";
import { compileArtboard, hasPageScript } from "@/lib/sandbox/compile";
import { loadTailwind, tailwindCss } from "@/lib/sandbox/tailwind";
import { editSource } from "@/lib/source-edit";
import { mergeTweaksIntoHtml, schemaToMap } from "@/lib/tweaks";
import { TWENTYONE_COMPONENTS } from "@/lib/twentyone/catalog";
import type { Artboard, TweakSchema } from "@/lib/types";

const vendor = (p: string) => Promise.resolve(readFileSync(path.join(__dirname, "..", "public", p), "utf8"));
const board = (over: Partial<Artboard>): Artboard =>
  ({ id: "b", title: "B", kind: "html", source: "", x: 0, y: 0, width: 800, height: 600, tweaks: {}, tweakSchema: {}, comments: [], version: 1, status: "ready", error: null, ...over }) as Artboard;

describe("React boards", () => {
  it("compile to a plain script: no import or export is left", () => {
    for (const c of TWENTYONE_COMPONENTS) {
      const html = compileArtboard({ kind: "react", source: c.code, nonce: "n", vendorBase: "" });
      expect(html, c.id).not.toContain("JSX compile error");
      for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) expect(() => new vm.Script(code!), c.id).not.toThrow();
    }
  });
  it("export as one file with React inside and nothing linked to this server", async () => {
    const html = await exportHtml(board({ kind: "react", source: "export default function X(){ return <b>hi</b> }", tweaks: { title: "</script>" } }), undefined, vendor);
    expect(html).not.toMatch(/<script[^>]* src=/);
    expect(html.length).toBeGreaterThan(100_000);
    expect(html).toContain("\\u003c/script>");
  });
});

describe("Tailwind boards", () => {
  it("get real CSS for the classes they use", async () => {
    await loadTailwind(() => vendor("vendor/tailwind.css"));
    const css = tailwindCss('<div class="p-4 text-red-500 rounded-xl bg-[#123456]">');
    expect(css).toContain(".p-4");
    expect(css).toContain("#123456");
    expect(tailwindCss('<div class="hero card">')).toBe("");
  });
});

describe("knobs", () => {
  const schema: TweakSchema = { price: { type: "text", value: "a", label: "Price" } };
  it("keep dollar signs in values", () => {
    const src = `<html><head></head><body>/*@atelier-tweaks\n${JSON.stringify(schema)}\n@atelier-tweaks*/</body></html>`;
    const once = mergeTweaksIntoHtml(src, { price: "$19/mo $& $1" }, schema);
    expect(mergeTweaksIntoHtml(once, { price: "$19/mo $& $1" }, schema)).toBe(once);
    expect(once).toContain('"$19/mo $& $1"');
  });
  it("start as values, not as schema objects", () => {
    for (const c of TWENTYONE_COMPONENTS) for (const v of Object.values(schemaToMap(c.tweaks))) expect(typeof v).not.toBe("object");
  });
  it("still apply in an exported page", () => {
    const html = artboardToStandaloneHtml(board({ source: '<p data-tweak-show="x">hi</p>', tweaks: { x: false } }));
    expect(html).toContain('applyTweaks({"x":false})');
    const code = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    document.body.innerHTML = '<p data-tweak-show="x">hi</p>';
    new Function(code)();
    expect(document.querySelector("p")!.hidden).toBe(true);
  });
});

describe("hand edits", () => {
  const src = `<!DOCTYPE html>\n<html><head><title>t</title></head>\n<body>\n  <h1 class="a">Hello</h1>\n  <p>Same</p>\n  <p>Same</p>\n</body></html>`;
  it("change only the edited text in the source", () => {
    const next = editSource("html", src, { path: [0], tag: "h1", selector: "h1.a", before: "Hello" }, { html: "Bye $1" });
    expect(next).toBe(src.replace("Hello", () => "Bye $1"));
  });
  it("pick the right one of two equal elements", () => {
    const next = editSource("html", src, { path: [2], tag: "p", selector: "p:nth-of-type(2)", before: "Same" }, { html: "Other" })!;
    const ps = new DOMParser().parseFromString(next, "text/html").querySelectorAll("p");
    expect([...ps].map((p) => p.textContent)).toEqual(["Same", "Other"]);
  });
  it("say so when the text is not in the source", () => {
    expect(editSource("html", src, { path: [9], tag: "h2", selector: "h2", before: "made by script" }, { html: "x" })).toBeNull();
  });
});

describe("camera and page checks", () => {
  it("fits boards inside the view", () => {
    const b = { x: 500, y: 900, width: 1440, height: 900 };
    const v = fitView([b], { width: 1000, height: 700 });
    expect(isVisible(b, v, { width: 1000, height: 700 })).toBe(true);
    expect(isVisible(b, { panX: 5000, panY: 0, zoom: 1 }, { width: 1000, height: 700 })).toBe(false);
  });
  it("tells pages with scripts from static ones", () => {
    expect(hasPageScript("<script>1</script>")).toBe(true);
    expect(hasPageScript('<script type="application/atelier-dc">{}</script><p>x</p>')).toBe(false);
  });
});
