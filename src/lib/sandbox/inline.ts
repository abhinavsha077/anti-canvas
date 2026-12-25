/** Puts files a page links to on this server inside the page. */

const SCRIPT = /<script crossorigin src="(?:https?:\/\/[^"/]+)?(\/vendor\/[\w.-]+)"><\/script>/g;
const ASSET = /\/api\/asset\/[\w.-]+/g;

export const assetsIn = (text: string): string[] => [...new Set(text.match(ASSET) ?? [])];

export const readVendor = async (path: string): Promise<string> => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not read ${path} (${res.status})`);
  return res.text();
};

export const readPicture = async (path: string): Promise<string> => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not read a picture (${res.status})`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error ?? new Error("Could not read a picture"));
    r.readAsDataURL(blob);
  });
};

export async function inlineFiles(html: string, read = readVendor, readBinary = readPicture): Promise<string> {
  const scripts = new Map<string, string>();
  const pictures = new Map<string, string>();
  await Promise.all([
    ...[...html.matchAll(SCRIPT)].map(async ([, path]) => void scripts.set(path!, (await read(path!)).replace(/<\/(script)/gi, "<\\/$1"))),
    ...assetsIn(html).map(async (path) => void pictures.set(path, await readBinary(path))),
  ]);
  // Pictures first: library code is never searched for addresses.
  return html
    .replace(ASSET, (path) => pictures.get(path)!)
    .replace(SCRIPT, (_tag, path: string) => `<script>${scripts.get(path)!}</script>`);
}

let reachable: Promise<boolean> | undefined;

/**
 * Whether a sandboxed frame may load from this server. Browsers allow it; the preview pane of the
 * Claude desktop app does not, and boards there would lose React and their pictures.
 */
export function framesReachServer(): Promise<boolean> {
  return (reachable ??= new Promise((resolve) => {
    const frame = document.createElement("iframe");
    const token = crypto.randomUUID();
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      window.removeEventListener("message", hear);
      frame.remove();
      resolve(ok);
    };
    const hear = (e: MessageEvent) => {
      if (e.source === frame.contentWindow && (e.data as { probe?: string })?.probe === token) finish((e.data as { ok: boolean }).ok);
    };
    const timer = setTimeout(() => finish(true), 5000);
    window.addEventListener("message", hear);
    frame.setAttribute("sandbox", "allow-scripts");
    frame.hidden = true;
    frame.srcdoc = `<script>fetch("${location.origin}/vendor/react.production.min.js",{method:"HEAD"}).then(()=>true,()=>false).then((ok)=>parent.postMessage({probe:"${token}",ok},"*"))</script>`;
    document.body.append(frame);
  }));
}

/** The page as a frame here can show it. */
export async function framePage(html: string): Promise<string> {
  if (!html.includes("/vendor/") && !html.includes("/api/asset/")) return html;
  return (await framesReachServer()) ? html : inlineFiles(html, kept(readVendor), kept(readPicture)).catch(() => html);
}

/** Boards share libraries and pictures: read each once. */
const read = new Map<string, Promise<string>>();
const kept = (load: (path: string) => Promise<string>) => (path: string) => {
  let hit = read.get(path);
  if (!hit) {
    hit = load(path);
    hit.catch(() => read.delete(path));
    read.set(path, hit);
  }
  return hit;
};
