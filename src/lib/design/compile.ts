import type { TweakMap } from "../types";
import { changedProps, designTweaks, parseDesign, resolvePath, type DesignDoc } from "./parse";
import { attr, isEl, walk, type Node } from "./template";
import { DESIGN_RUNTIME } from "./runtime";

/** A node as sent to the frame: text, or [tag, attributes, children, component path]. */
type Wire = string | [string, [string, string | null][], Wire[], string?];

const DYNAMIC = /\{\{|<sc-|<dc-import|<x-import/i;
/** Lifecycle or handlers in the logic class mean it has to run even when the markup has no holes. */
const ACTIVE = /\b(componentDid|componentWill|constructor|setInterval|setTimeout|addEventListener)/;

const importPath = (name: string, from: string) => resolvePath(/\.html$/i.test(name) ? name : `${name}.dc.html`, from);

function toWire(nodes: Node[], from: string): Wire[] {
  return nodes.map((n) => {
    if (!isEl(n)) return n;
    const child = n.tag.toLowerCase() === "dc-import" ? importPath(attr(n, "name") ?? "", from) : undefined;
    const attrs = n.attrs.map((a): [string, string | null] => [a.name, a.value]);
    return child === undefined ? [n.tag, attrs, toWire(n.children, from)] : [n.tag, attrs, toWire(n.children, from), child];
  });
}

/** Paths of the components a board mounts directly. */
export function designImports(source: string, path: string): string[] {
  if (!/<dc-import\b/i.test(source)) return [];
  const out = new Set<string>();
  walk(parseDesign(source).body, (e) => {
    const name = e.tag.toLowerCase() === "dc-import" && attr(e, "name");
    if (name) out.add(importPath(name, path));
  });
  return [...out];
}

const seen = new Map<string, string[]>();

/** Sources of every component a board shows, nested ones too: when one changes, the board is drawn again. */
export function designParts(source: string, path: string, read: (path: string) => string | undefined): string[] {
  const out: string[] = [];
  const done = new Set([path]);
  const visit = (text: string, at: string) => {
    if (!/<dc-import\b/i.test(text)) return;
    const key = `${at}\n${text}`;
    let next = seen.get(key);
    if (!next) {
      if (seen.size > 200) seen.clear();
      seen.set(key, (next = designImports(text, at)));
    }
    for (const p of next) {
      if (done.has(p)) continue;
      done.add(p);
      const part = read(p);
      out.push(part ?? "");
      if (part) visit(part, p);
    }
  };
  visit(source, path);
  return out;
}

export function isStaticDesign(doc: DesignDoc, source: string): boolean {
  return !DYNAMIC.test(source.slice(doc.bodyStart, doc.bodyEnd)) && !ACTIVE.test(doc.logic);
}

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export interface DesignOptions {
  source: string;
  path?: string;
  /** Source of a sibling component, by path. */
  read?: (path: string) => string | undefined;
  tweaks?: TweakMap;
  vendorBase: string;
}

/** A complete page. A design without logic becomes plain HTML: no framework, instant to draw and patch. */
export function compileDesign({ source, path = "Main.dc.html", read, tweaks, vendorBase }: DesignOptions): string {
  const doc = parseDesign(source);
  const page = (head: string, body: string) =>
    `<!DOCTYPE html>
<html lang="${doc.lang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(doc.title)}</title>
${head}
</head>
<body>${body}</body>
</html>`;

  if (isStaticDesign(doc, source)) return page(doc.helmet, source.slice(doc.bodyStart, doc.bodyEnd));

  const parts: Record<string, { tree: Wire[]; logic: string }> = {};
  const helmets: string[] = [];
  const add = (at: string, d: DesignDoc) => {
    parts[at] = { tree: toWire(d.body, at), logic: d.logic };
    if (d.helmet && !helmets.includes(d.helmet)) helmets.push(d.helmet);
    walk(d.body, (e) => {
      if (e.tag.toLowerCase() !== "dc-import") return;
      const child = importPath(attr(e, "name") ?? "", at);
      const text = parts[child] ? undefined : read?.(child);
      if (text !== undefined) add(child, parseDesign(text));
    });
  };
  add(path, doc);
  // The board's own page styles come last, so they win over a component's.
  helmets.push(...helmets.splice(0, doc.helmet ? 1 : 0));
  const data = { root: path, parts, props: changedProps(tweaks, designTweaks(doc.props)), defaults: Object.fromEntries(Object.entries(designTweaks(doc.props)).map(([k, f]) => [k, f.value])) };
  return page(
    helmets.join("\n"),
    `<div id="dc-root" style="display:contents"></div>
<script crossorigin src="${vendorBase}/vendor/react.production.min.js"></script>
<script crossorigin src="${vendorBase}/vendor/react-dom.production.min.js"></script>
<script>(${DESIGN_RUNTIME})(${json(data)});</script>`,
  );
}
