import { transform } from "sucrase";
import { marked } from "marked";
import { buildRuntimeScript } from "./runtime";
import { tailwindCss } from "./tailwind";
import { UI_KIT } from "./ui-kit";
import { concealTweaksBlock, mergeTweaksIntoHtml } from "../tweaks";
import { filesFromList, flattenAllSafe, isDcSource } from "../dc";
import { compileDesign } from "../design/compile";
import { isDesignSource } from "../design/parse";
import type { ArtboardKind, ProjectFile, TweakMap, TweakSchema } from "../types";

export interface CompileOptions {
  kind: ArtboardKind;
  source: string;
  nonce: string;
  vendorBase: string;
  tweaks?: TweakMap;
  tweakSchema?: TweakSchema;
  files?: ProjectFile[];
  dcPath?: string;
  dcProps?: TweakMap;
  /** File path of an imported board, and a way to read the files next to it. */
  path?: string;
  read?: (path: string) => string | undefined;
}

const HEAD_OPEN = /<head\b[^>]*>/i;

/** The runtime goes first in <head>: it must see early script errors and survive half-written markup. */
function runtimeTag(nonce: string): string {
  return `<script data-atelier-rt>${buildRuntimeScript(nonce)}<\/script>`;
}

export function stripRuntime(html: string): string {
  return html.replace(/<script data-atelier-rt>[\s\S]*?<\/script>/g, "");
}

/** Does the page run code of its own? Such a page has to be reloaded to change; others can be patched live. */
export function hasPageScript(html: string): boolean {
  const scripts = stripRuntime(html).match(/<script\b[^>]*>/gi) ?? [];
  return scripts.some((tag) => !/type=["']application\/(?!javascript)/i.test(tag));
}

function wrapDocument(body: string, nonce: string, extraHead = ""): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>${runtimeTag(nonce)}
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  html, body { margin: 0; padding: 0; }
  body { min-height: 100%; }
  html:has(> body > #root), body:has(> #root), #root { height: 100%; }
</style>
${extraHead}
</head>
<body>
${body}
</body>
</html>`;
}

export function compileArtboard(opts: CompileOptions): string {
  const { kind, source, nonce, vendorBase } = opts;
  let html: string;
  switch (kind) {
    case "dc":
      html = compileDc(opts);
      break;
    case "design":
      html = ensureDocument(compileDesign({ source, path: opts.path, read: opts.read, tweaks: opts.tweaks, vendorBase }), nonce);
      break;
    case "note":
      html = wrapDocument(`<div style="font:16px/1.4 system-ui,sans-serif;padding:16px;white-space:pre-wrap">${escapeHtml(source)}</div>`, nonce);
      break;
    case "react":
      html = compileReact(source, nonce, vendorBase);
      break;
    case "svg":
      html = wrapDocument(source.trim().startsWith("<svg") ? source : `<svg xmlns="http://www.w3.org/2000/svg">${source}</svg>`, nonce);
      break;
    case "markdown":
      html = wrapDocument(
        `<article class="atelier-md" style="font-family:Georgia,serif;max-width:720px;margin:40px auto;padding:0 24px;line-height:1.6;color:#1b1b1b">${marked.parse(source, { async: false }) as string}</article>`,
        nonce,
      );
      break;
    case "mermaid":
      html = wrapDocument(
        `<div class="atelier-mermaid" style="padding:32px;display:flex;justify-content:center;background:#fafafa;min-height:100vh"><pre class="mermaid">${escapeHtml(source)}</pre></div>
<script crossorigin src="${vendorBase}/vendor/mermaid.min.js"><\/script>
<script>window.mermaid && mermaid.initialize({ startOnLoad: true, theme: "neutral" });<\/script>`,
        nonce,
      );
      break;
    default:
      html = ensureDocument(source, nonce);
  }

  html = concealTweaksBlock(html);

  const css = tailwindCss(kind === "react" && USES_KIT.test(source) ? source + UI_KIT : source);
  if (css) {
    const style = `<style data-atelier-tailwind>${css}</style>`;
    // First in <head>, so the board's own styles win.
    html = HEAD_OPEN.test(html) ? html.replace(HEAD_OPEN, (open) => open + style) : style + html;
  }

  // A design reads its knobs as props.
  if (kind !== "design" && opts.tweaks && opts.tweakSchema && Object.keys(opts.tweakSchema).length > 0) {
    html = mergeTweaksIntoHtml(html, opts.tweaks, opts.tweakSchema);
  }
  return html;
}

function compileDc(opts: CompileOptions): string {
  const files = filesFromList(opts.files ?? []);
  if (opts.dcPath && files[opts.dcPath] != null) {
    const flat = flattenAllSafe(opts.dcPath, files, opts.dcProps ?? opts.tweaks);
    if (flat.error && !/<html/i.test(flat.html)) {
      return wrapDocument(
        `<pre style="padding:24px;color:#b42318;font:13px/1.4 ui-monospace,monospace">${escapeHtml(flat.error)}</pre>`,
        opts.nonce,
      );
    }
    return ensureDocument(flat.html, opts.nonce);
  }
  if (isDcSource(opts.source, opts.dcPath)) {
    const tmp = { ...(files), [opts.dcPath || "__inline.dc.html"]: opts.source };
    const flat = flattenAllSafe(opts.dcPath || "__inline.dc.html", tmp, opts.dcProps ?? opts.tweaks);
    return ensureDocument(flat.html, opts.nonce);
  }
  return ensureDocument(opts.source, opts.nonce);
}

function ensureDocument(source: string, nonce: string): string {
  if (/<html/i.test(source)) {
    const at = HEAD_OPEN.test(source) ? HEAD_OPEN : /<html\b[^>]*>/i;
    return source.replace(at, (open) => open + runtimeTag(nonce));
  }
  return wrapDocument(source, nonce);
}

function compileReact(source: string, nonce: string, vendorBase: string): string {
  let js: string;
  try {
    js = transform(source, {
      transforms: ["jsx", "typescript", "imports"],
      production: true,
    }).code.replace(/<\/(script)/gi, "<\\/$1");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return wrapDocument(
      `<pre style="padding:24px;color:#b42318;font:13px/1.4 ui-monospace,monospace">JSX compile error:\n${escapeHtml(message)}</pre>`,
      nonce,
    );
  }
  const wanted = [...new Set([...js.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]!.split("/")[0]!))];
  const files = [...new Set(wanted.flatMap((name) => LIBS[name] ?? []))];
  return wrapDocument(
    `<div id="root"></div>
<script crossorigin src="${vendorBase}/vendor/react.production.min.js"><\/script>
<script crossorigin src="${vendorBase}/vendor/react-dom.production.min.js"><\/script>
${files.map((f) => `<script crossorigin src="${vendorBase}/vendor/${f}.min.js"><\/script>`).join("\n")}
<script>
(function () {
  var module = { exports: {} }, exports = module.exports;
  // Bare hooks work without an import; a board that declares its own simply shadows these.
  var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef, useMemo = React.useMemo,
    useCallback = React.useCallback, useReducer = React.useReducer, useContext = React.useContext;
  ${REACT_REQUIRE}
  ${USES_KIT.test(js) ? UI_KIT : "var UI = {};"}
  var Local = (function (React) {
${js}
;return (typeof App !== "undefined" && App) || (typeof Component !== "undefined" && Component) || (typeof Preview !== "undefined" && Preview) || null;
  })(window.React);
  var named = Object.keys(module.exports).map(function (k) { return module.exports[k]; }).find(function (v) { return typeof v === "function"; });
  var Root = module.exports.default || Local || named;
  if (!Root) throw new Error("No component found: export a default component or define App().");
  var root = ReactDOM.createRoot(document.getElementById("root"));
  var props = {};
  function render() { root.render(React.createElement(Root, props)); }
  // Tweaks arrive as props, so a knob re-renders the component without reloading the frame.
  window.addEventListener("atelier:tweaks", function (e) { props = Object.assign({}, props, e.detail); render(); });
  render();
})();
<\/script>`,
    nonce,
  );
}

/** Packages a board may import, and the file in public/vendor each lives in (scripts/build-vendor.mjs). */
const LIBS: Record<string, string> = {
  "lucide-react": "lucide-react",
  recharts: "recharts",
  "framer-motion": "framer-motion",
  motion: "framer-motion",
  d3: "d3",
  lodash: "lodash",
  "lodash-es": "lodash",
};
const USES_KIT = /["']@\/(?:components\/ui\/[\w-]+|lib\/utils)["']/;

const REACT_REQUIRE = `function require(name) {
    if (name === "react") return window.React;
    if (name === "react-dom" || name === "react-dom/client") return window.ReactDOM;
    if (name === "lucide-react") return window.__lib_lucide_react.all;
    if (name === "recharts") return window.__lib_recharts;
    if (/^(framer-motion|motion(\\/react)?)$/.test(name)) return window.__lib_framer_motion;
    if (name === "d3") return window.__lib_d3;
    var fn = /^lodash(?:-es)?(?:\\/(\\w+))?$/.exec(name);
    if (fn) return fn[1] ? window.__lib_lodash.default[fn[1]] : window.__lib_lodash;
    if (/^@\\/(components\\/ui|lib\\/utils)/.test(name)) return UI;
    throw new Error('Package "' + name + '" is not available on the canvas. Boards can import react, lucide-react, recharts, framer-motion, d3, lodash and @/components/ui.');
  }`;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function detectKind(source: string, hint?: string): ArtboardKind {
  const h = (hint || "").toLowerCase();
  if (h === "note") return "note";
  if (isDesignSource(source)) return "design";
  if (h === "dc" || h.includes("dc.html") || isDcSource(source)) return "dc";
  if (h.includes("mermaid")) return "mermaid";
  if (h.includes("markdown") || h === "md") return "markdown";
  if (h.includes("svg")) return "svg";
  if (h.includes("react") || h.includes("jsx")) return "react";
  if (/^\s*#\s+|\n## /.test(source) && !/<html/i.test(source)) return "markdown";
  if (/^\s*<svg/i.test(source)) return "svg";
  if (/\bexport default function|\bfunction App\s*\(|\bconst App\s*=/.test(source)) return "react";
  return "html";
}
