import { editDesign } from "./design/edit";
import type { ArtboardKind } from "./types";

/** An element the user is editing by hand inside a frame. `path` is child indexes from <body>. */
export interface ElementRef {
  path: number[];
  tag: string;
  selector: string;
  /** innerHTML before the edit; proves we found the same element in the source. */
  before: string;
}

export interface ElementPatch {
  html?: string;
  styles?: Record<string, string>;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const once = (hay: string, needle: string) => needle !== "" && hay.split(needle).length === 2;

function locate(doc: Document, ref: ElementRef, needText: boolean): HTMLElement | null {
  const ok = (el: Element | null | undefined): el is HTMLElement =>
    !!el && el.tagName.toLowerCase() === ref.tag && (!needText || norm(el.innerHTML) === norm(ref.before));
  let node: Element | undefined = doc.body;
  for (const i of ref.path) node = node?.children[i];
  if (ok(node)) return node;
  try {
    const hits = [...doc.querySelectorAll(ref.selector)].filter(ok);
    if (hits.length === 1) return hits[0]!;
  } catch {
    /* selector from a frame can be invalid here */
  }
  const same = [...doc.body.querySelectorAll(ref.tag)].filter((el) => norm(el.innerHTML) === norm(ref.before));
  return same.length === 1 ? (same[0] as HTMLElement) : null;
}

/**
 * Write a hand edit back into board source. Returns null when the element cannot be found
 * with certainty (for example, text produced by a script), so the caller can say so.
 */
export function editSource(kind: ArtboardKind, source: string, ref: ElementRef, patch: ElementPatch): string | null {
  if (kind === "design") return editDesign(source, ref, patch);
  if (kind !== "html" && kind !== "svg" && kind !== "dc") {
    // Generated markup: only a literal that appears exactly once is safe to rewrite.
    if (patch.html === undefined) return null;
    const plain = (h: string) => new DOMParser().parseFromString(h, "text/html").body.textContent ?? "";
    const before = plain(ref.before).trim();
    return once(source, before) ? source.replace(before, () => plain(patch.html!).trim()) : null;
  }

  const doc = new DOMParser().parseFromString(source, "text/html");
  const el = locate(doc, ref, patch.html !== undefined);
  if (!el) return null;
  const inner = el.innerHTML;
  const outer = el.outerHTML;
  if (patch.html !== undefined) el.innerHTML = patch.html;
  for (const [k, v] of Object.entries(patch.styles ?? {})) {
    el.style.setProperty(k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), v);
  }

  // Prefer a surgical text swap so the author's formatting survives.
  if (once(source, outer)) return source.replace(outer, () => el.outerHTML);
  if (!patch.styles && once(source, inner)) return source.replace(inner, () => el.innerHTML);
  if (/<html/i.test(source)) {
    const doctype = /^\s*<!doctype[^>]*>/i.exec(source)?.[0].trim();
    return `${doctype ? `${doctype}\n` : ""}${doc.documentElement.outerHTML}`;
  }
  return doc.head.innerHTML + doc.body.innerHTML;
}
