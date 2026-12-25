import type { TweakField, TweakMap, TweakSchema } from "../types";
import { parseTemplate, type Node } from "./template";

/** One design artboard, taken apart. Offsets point into the source. */
export interface DesignDoc {
  lang: string;
  title: string;
  /** Styles and links for <head>. */
  helmet: string;
  body: Node[];
  bodyStart: number;
  bodyEnd: number;
  logic: string;
  /** Raw `data-props`. */
  props: Record<string, Record<string, unknown>>;
  preview: { width: number; height: number } | null;
}

export function isDesignSource(source: string): boolean {
  return /<x-dc[\s>]/i.test(source) && /type=["']text\/x-dc["']|data-dc-script|support\.js|<helmet[\s>]/i.test(source);
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
/** Enough for attributes the format defines; text is decoded by the browser. */
export const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return ENTITY[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

export function parseDesign(source: string): DesignDoc {
  const open = /<x-dc\b[^>]*>/i.exec(source);
  const close = source.toLowerCase().lastIndexOf("</x-dc>");
  let bodyStart = open ? open.index + open[0].length : 0;
  const bodyEnd = close > bodyStart ? close : source.length;
  let helmet = "";
  const h = /^\s*<helmet\b[^>]*>([\s\S]*?)<\/helmet>/i.exec(source.slice(bodyStart, bodyEnd));
  if (h) {
    helmet = h[1]!.trim();
    bodyStart += h[0].length;
  }
  const script = /<script\b((?:[^"'>]|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script>/gi;
  let logic = "";
  let props: DesignDoc["props"] = {};
  for (const m of source.slice(bodyEnd).matchAll(script)) {
    if (!/text\/x-dc|data-dc-script/i.test(m[1]!)) continue;
    logic = m[2]!.trim();
    const raw = /data-props=(?:'([^']*)'|"([^"]*)")/i.exec(m[1]!);
    try {
      const parsed: unknown = JSON.parse(decode(raw?.[1] ?? raw?.[2] ?? "{}"));
      if (parsed && typeof parsed === "object") props = parsed as DesignDoc["props"];
    } catch {
      /* a half-typed value: show the board without its knobs */
    }
    break;
  }
  const size = props.$preview as { width?: unknown; height?: unknown } | undefined;
  const width = Number(size?.width);
  const height = Number(size?.height);
  return {
    lang: /<html\b[^>]*\blang=["']([\w-]+)["']/i.exec(source)?.[1] ?? "en",
    title: decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(source.slice(0, open?.index ?? 0))?.[1] ?? "").trim(),
    helmet,
    body: parseTemplate(source, bodyStart, bodyEnd),
    bodyStart,
    bodyEnd,
    logic,
    props,
    preview: width > 0 && height > 0 ? { width, height } : null,
  };
}

/** Editors declared in `data-props`, as canvas knobs. */
export function designTweaks(props: DesignDoc["props"]): TweakSchema {
  const out: TweakSchema = {};
  for (const [key, p] of Object.entries(props)) {
    if (key.startsWith("$") || !p || typeof p !== "object" || typeof p.editor !== "string") continue;
    const base = { label: String(p.label ?? key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase())) };
    const num = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) && v !== undefined && v !== null ? Number(v) : fallback);
    const options = Array.isArray(p.options) ? p.options.map(String) : [];
    let field: TweakField | null = null;
    switch (p.editor) {
      case "text":
        field = { ...base, type: "text", value: String(p.default ?? "") };
        break;
      case "color":
        field = { ...base, type: "color", value: String(p.default ?? "#000000"), ...(options.length ? { presets: options.map((value) => ({ label: value, value })) } : {}) };
        break;
      case "boolean":
        field = { ...base, type: "boolean", value: p.default === true };
        break;
      case "enum":
        if (options.length) field = { ...base, type: "select", value: String(p.default ?? options[0]), options };
        break;
      case "int":
      case "float":
      case "range": {
        const value = num(p.default, 0);
        const min = num(p.min, Math.min(0, value));
        const max = num(p.max, Math.max(100, value * 2));
        const step = num(p.step, p.editor === "float" || !Number.isInteger(value) ? Math.max((max - min) / 100, 0.01) : 1);
        field = { ...base, type: "range", value, min, max, step, ...(p.unit ? { unit: String(p.unit) } : {}) };
      }
    }
    if (field) out[key] = field;
  }
  return out;
}

/** Only values the user moved: a design falls back to its own defaults, as its author wrote them. */
export function changedProps(tweaks: TweakMap | undefined, schema: TweakSchema): TweakMap {
  const out: TweakMap = {};
  for (const [k, v] of Object.entries(tweaks ?? {})) if (schema[k] && schema[k]!.value !== v) out[k] = v;
  return out;
}

/** `../Card.dc.html` as seen from `shop/screens/Cart.dc.html`. A leading "/" is the canvas's own folder. */
export function resolvePath(href: string, from: string): string {
  const clean = decodeSafe(href.replace(/[?#].*$/, ""));
  const root = from.split("/")[0]!;
  const parts = clean.startsWith("/") ? (from.includes("/") ? [root] : []) : from.split("/").slice(0, -1);
  for (const seg of clean.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
