import type { ElementPatch, ElementRef } from "../source-edit";
import { decode, parseDesign } from "./parse";
import { elementAt, type El } from "./template";

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
/** Markup as the browser would print it, without the positions the runtime adds. */
const printed = (html: string) =>
  norm(new DOMParser().parseFromString(html.replace(/ data-dc-at="[^"]*"/g, ""), "text/html").body.innerHTML);

function restyle(source: string, el: El, styles: Record<string, string>): string {
  const at = el.attrs.find((a) => a.name.toLowerCase() === "style");
  const kept = new Map<string, string>();
  for (const decl of decode(at?.value ?? "").split(/;(?![^(]*\))/)) {
    const i = decl.indexOf(":");
    if (i > 0) kept.set(decl.slice(0, i).trim(), decl.slice(i + 1).trim());
  }
  for (const [k, v] of Object.entries(styles)) {
    const name = k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    if (v) kept.set(name, v);
    else kept.delete(name);
  }
  const css = [...kept].map(([k, v]) => `${k}: ${v}`).join("; ").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  if (at) return `${source.slice(0, at.start)}style="${css}"${source.slice(at.end)}`;
  const nameEnd = el.start + 1 + el.tag.length;
  return `${source.slice(0, nameEnd)} style="${css}"${source.slice(nameEnd)}`;
}

/** Change one element of a design artboard. Everything else stays byte for byte as it was. */
export function editDesign(source: string, ref: ElementRef, patch: ElementPatch): string | null {
  const el = elementAt(parseDesign(source).body, ref.path);
  if (!el || el.tag.toLowerCase() !== ref.tag) return null;
  let next = source;
  if (patch.html !== undefined) {
    // A hole or a component fills this text, so typing over it would cut the link to its data.
    if (printed(source.slice(el.innerStart, el.innerEnd)) !== printed(ref.before)) return null;
    next = source.slice(0, el.innerStart) + patch.html.replace(/ data-dc-at="[^"]*"/g, "") + source.slice(el.innerEnd);
  }
  return patch.styles ? restyle(next, el, patch.styles) : next;
}
