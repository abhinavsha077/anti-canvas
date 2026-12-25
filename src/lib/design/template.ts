/**
 * Parser for the markup of a design artboard (`<x-dc>` files, the format of Claude's design canvas).
 * Written for this project from the public authoring rules. It keeps names as written (`onClick`),
 * never moves a `<sc-for>` out of a table as the browser's parser would, and remembers where each
 * element sits in the source so a hand edit changes only that element.
 */
export interface Attr {
  name: string;
  /** null for an attribute without a value, such as `disabled`. */
  value: string | null;
  start: number;
  end: number;
}

export interface El {
  tag: string;
  attrs: Attr[];
  children: Node[];
  start: number;
  /** End of the open tag, where the content starts. */
  innerStart: number;
  innerEnd: number;
  end: number;
}

export type Node = string | El;

const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
const RAW = new Set(["style", "script", "textarea", "title"]);
const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
/** An open tag; quoted values may hold ">". */
const OPEN = /<([a-zA-Z][\w:.-]*)((?:[^"'>]|"[^"]*"|'[^']*')*)>/y;

function readAttrs(text: string, at: number): Attr[] {
  const out: Attr[] = [];
  for (const m of text.matchAll(ATTR)) {
    out.push({ name: m[1]!, value: m[2] ?? m[3] ?? m[4] ?? null, start: at + m.index, end: at + m.index + m[0].length });
  }
  return out;
}

export function parseTemplate(src: string, from = 0, to = src.length): Node[] {
  const root: El = { tag: "", attrs: [], children: [], start: from, innerStart: from, innerEnd: to, end: to };
  const open: El[] = [root];
  let at = from;
  const text = (end: number) => {
    if (end > at) open.at(-1)!.children.push(src.slice(at, end));
    at = end;
  };
  const close = (depth: number, innerEnd: number, end: number) => {
    // Everything left open inside ends here too.
    while (open.length > depth) Object.assign(open.pop()!, { innerEnd, end });
  };

  while (at < to) {
    const lt = src.indexOf("<", at);
    if (lt === -1 || lt >= to) break;
    if (src.startsWith("<!", lt)) {
      text(lt);
      const stop = src.startsWith("<!--", lt) ? src.indexOf("-->", lt) + 3 : src.indexOf(">", lt) + 1;
      at = stop > lt ? stop : to;
      continue;
    }
    if (src[lt + 1] === "/") {
      const stop = src.indexOf(">", lt);
      const tag = src.slice(lt + 2, stop === -1 ? to : stop).trim();
      text(lt);
      at = stop === -1 ? to : stop + 1;
      const depth = open.findLastIndex((e, i) => i > 0 && e.tag.toLowerCase() === tag.toLowerCase());
      if (depth > 0) close(depth, lt, at);
      continue;
    }
    OPEN.lastIndex = lt;
    const m = OPEN.exec(src);
    if (!m) {
      // A lone "<" is text.
      open.at(-1)!.children.push(src.slice(at, lt + 1));
      at = lt + 1;
      continue;
    }
    text(lt);
    at = lt + m[0].length;
    const tag = m[1]!;
    const el: El = {
      tag,
      attrs: readAttrs(m[2]!, lt + 1 + tag.length),
      children: [],
      start: lt,
      innerStart: at,
      innerEnd: at,
      end: at,
    };
    open.at(-1)!.children.push(el);
    if (VOID.has(tag.toLowerCase()) || /\/\s*$/.test(m[2]!)) continue;
    if (RAW.has(tag.toLowerCase())) {
      const end = src.toLowerCase().indexOf(`</${tag.toLowerCase()}`, at);
      const stop = end === -1 || end > to ? to : end;
      text(stop);
      el.children = src.slice(el.innerStart, stop) ? [src.slice(el.innerStart, stop)] : [];
      open.at(-1)!.children.splice(open.at(-1)!.children.indexOf(el) + 1);
      el.innerEnd = stop;
      const gt = src.indexOf(">", stop);
      at = gt === -1 ? to : gt + 1;
      el.end = at;
      continue;
    }
    open.push(el);
  }
  text(to);
  close(1, to, to);
  return root.children;
}

export const isEl = (n: Node): n is El => typeof n !== "string";
export const attr = (e: El, name: string) => e.attrs.find((a) => a.name.toLowerCase() === name.toLowerCase())?.value ?? null;

/** The element at a path of child-element indexes, or null. */
export function elementAt(nodes: Node[], path: number[]): El | null {
  let level = nodes;
  let hit: El | null = null;
  for (const i of path) {
    hit = level.filter(isEl)[i] ?? null;
    if (!hit) return null;
    level = hit.children;
  }
  return hit;
}

export function walk(nodes: Node[], visit: (e: El) => void): void {
  for (const n of nodes) {
    if (!isEl(n)) continue;
    visit(n);
    walk(n.children, visit);
  }
}
