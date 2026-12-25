/**
 * Tailwind for artboards, generated on the host. Frames get plain CSS, so they start fast,
 * run offline, and export as standalone files.
 */
let build: ((candidates: string[]) => string) | null = null;
let loading: Promise<void> | null = null;
const cache = new Map<string, string>();

const UTILITY =
  /(?:^|[\s"'`:])-?(?:p[xytrbl]?|m[xytrbl]?|text|bg|rounded|gap|w|h|min-h|max-w|flex|font|leading|tracking|border|shadow|grid-cols|items|justify)-(?:\[[^\]]+\]|\d|xs\b|sm\b|base\b|lg\b|xl\b|full\b|center\b|between\b|semibold\b|bold\b|[a-z]+-\d{2,3}\b)[\w./-]*/g;

export function usesTailwind(source: string): boolean {
  if (/cdn\.tailwindcss\.com|@tailwindcss\/browser/.test(source)) return false;
  if (/["']@\/(?:components\/ui\/|lib\/utils)/.test(source)) return true;
  const attrs = source.match(/\bclass(?:Name)?=(?:"[^"]*"|'[^']*'|\{`[^`]*`\})/g);
  if (!attrs) return false;
  // Agents write React with Tailwind as a rule; a page may use such names for its own styles.
  const enough = /\bclassName=/.test(source) ? 1 : 3;
  return new Set(attrs.join(" ").match(UTILITY) ?? []).size >= enough;
}

export function tailwindReady(): boolean {
  return build !== null;
}

export function loadTailwind(
  readCss: () => Promise<string> = () => fetch("/vendor/tailwind.css").then((r) => (r.ok ? r.text() : Promise.reject(new Error(`tailwind.css ${r.status}`)))),
): Promise<void> {
  loading ??= (async () => {
    const [{ compile }, css] = await Promise.all([import("tailwindcss"), readCss()]);
    const compiler = await compile(css);
    build = (c) => compiler.build(c);
  })().catch((err) => {
    loading = null; // allow a retry
    throw err;
  });
  return loading;
}

/** CSS for the utilities found in `source`, or "" when Tailwind is not loaded or not used. */
export function tailwindCss(source: string): string {
  if (!build || !usesTailwind(source)) return "";
  const hit = cache.get(source);
  if (hit !== undefined) return hit;
  const css = build([...new Set(source.split(/[\s"'`]+/))]);
  if (cache.size > 40) cache.clear();
  cache.set(source, css);
  return css;
}
