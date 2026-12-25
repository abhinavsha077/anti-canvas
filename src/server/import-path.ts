import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { IMPORTABLE, SKIPPED, type ImportFile } from "@/lib/import";

const MAX_FILES = 3000;
const MAX_BYTES = 250_000_000;

/** Files an agent wants on the canvas: a folder, a ZIP or one page. Only design files are opened. */
export async function readImport(target: string): Promise<ImportFile[]> {
  if (!path.isAbsolute(target)) throw new Error("path must be absolute");
  const info = await stat(target).catch(() => {
    throw new Error(`Nothing at ${target}`);
  });
  const files: ImportFile[] = [];
  let bytes = 0;
  const add = async (file: string, name: string, size: number) => {
    bytes += size;
    if (files.length >= MAX_FILES || bytes > MAX_BYTES) throw new Error(`Too much in ${target}: at most ${MAX_FILES} files and 250 MB`);
    files.push({ path: name, data: new Uint8Array(await readFile(file)) });
  };
  if (info.isFile()) {
    const name = path.basename(target);
    if (!IMPORTABLE.test(name)) throw new Error("Import takes a folder, a .zip, or an HTML, JSX, TSX, SVG, Markdown or Mermaid file");
    await add(target, name, info.size);
    return files;
  }
  const walk = async (dir: string, prefix: string) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const name = prefix + e.name;
      // Links are not followed: they could lead out of the folder that was named.
      if (SKIPPED.test(name)) continue;
      if (e.isDirectory()) await walk(path.join(dir, e.name), `${name}/`);
      else if (e.isFile() && IMPORTABLE.test(name)) await add(path.join(dir, e.name), name, (await stat(path.join(dir, e.name))).size);
    }
  };
  await walk(target, "");
  return files;
}
