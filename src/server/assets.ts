import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ASSET_TYPES } from "@/lib/import";

/** Pictures and fonts of imported boards, each kept once under its content hash. */
const DIR = path.join(process.cwd(), ".data", "assets");
const EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif", "image/svg+xml": "svg",
  "image/x-icon": "ico", "font/woff": "woff", "font/woff2": "woff2", "font/ttf": "ttf", "font/otf": "otf",
  "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "audio/wav": "wav",
};
const NAME = /^[a-f0-9]{64}\.([a-z0-9]{2,5})$/;

export async function saveAsset(data: Uint8Array, mime: string): Promise<string> {
  const ext = EXT[mime];
  if (!ext || !ASSET_TYPES.has(mime)) throw new Error(`Cannot store files of type ${mime}`);
  const name = `${createHash("sha256").update(data).digest("hex")}.${ext}`;
  const file = path.join(DIR, name);
  const there = await stat(file).catch(() => null);
  if (there?.size !== data.length) {
    await mkdir(DIR, { recursive: true });
    await writeFile(file, data);
  }
  return `/api/asset/${name}`;
}

export async function readAsset(name: string): Promise<{ data: Uint8Array<ArrayBuffer>; mime: string } | null> {
  const ext = NAME.exec(name)?.[1];
  const mime = Object.keys(EXT).find((m) => EXT[m] === ext);
  if (!mime) return null;
  const data = await readFile(path.join(DIR, name)).catch(() => null);
  return data && { data: new Uint8Array(data), mime };
}
