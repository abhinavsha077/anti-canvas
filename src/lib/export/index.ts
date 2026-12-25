import JSZip from "jszip";
import { jsPDF } from "jspdf";
import PptxGenJS from "pptxgenjs";
import type { Artboard, Project, ProjectFile } from "../types";
import { mergeTweaksIntoHtml } from "../tweaks";
import { compileArtboard, stripRuntime } from "../sandbox/compile";
import { assetsIn, inlineFiles, readPicture, readVendor } from "../sandbox/inline";
import { buildTweakScript } from "../sandbox/runtime";
import { loadTailwind, usesTailwind } from "../sandbox/tailwind";

export interface ExportPng {
  id: string;
  title: string;
  dataUrl: string;
  width: number;
  height: number;
}

export function artboardToStandaloneHtml(
  board: Artboard,
  vendorBase = "",
  files: ProjectFile[] = [],
  boards: Artboard[] = [],
): string {
  const compiled = compileArtboard({
    kind: board.kind,
    source: board.source,
    nonce: "export",
    vendorBase,
    tweaks: board.tweaks,
    tweakSchema: board.tweakSchema,
    files,
    path: board.path,
    read: (path) => boards.find((b) => b.path === path)?.source,
    dcPath: board.dcPath,
    dcProps: board.dcProps ?? board.tweaks,
  });
  const html = stripRuntime(compiled);
  if (Object.keys(board.tweaks).length === 0) return html;
  const script = `<script>${buildTweakScript(board.tweaks)}</script>`;
  return /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, (open) => open + script) : script + html;
}

/** One file that opens anywhere: styles generated, React or Mermaid included rather than linked to this server. */
export async function exportHtml(
  board: Artboard,
  { files, artboards }: Pick<Project, "files" | "artboards"> = { files: [], artboards: [] },
  read = readVendor,
  readBinary = readPicture,
): Promise<string> {
  if (usesTailwind(board.source)) await loadTailwind();
  return inlineFiles(artboardToStandaloneHtml(board, "", files, artboards), read, readBinary);
}

/** File names that stay apart when two boards share a title. */
function uniqueNames(boards: { id: string; title: string }[]): string[] {
  const used = new Set<string>();
  return boards.map((b) => {
    const base = slugify(b.title) || slugify(b.id) || "artboard";
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}-${n}`;
    used.add(name);
    return name;
  });
}

/** Keep every path inside the archive's own folder. */
const safePath = (path: string) =>
  path
    .split(/[\\/]+/)
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");

export function projectManifest(project: Project) {
  return {
    name: project.name,
    id: project.id,
    updatedAt: project.updatedAt,
    canvas: project.canvas,
    artboards: project.artboards.map((b) => ({
      id: b.id,
      title: b.title,
      kind: b.kind,
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
    })),
  };
}

export async function buildZip(project: Project, read = readVendor, readBinary = readPicture): Promise<Blob> {
  const zip = new JSZip();
  zip.file(
    "canvas.json",
    JSON.stringify(
      {
        ...projectManifest(project),
        artboards: project.artboards,
        files: project.files,
        designSystem: project.designSystem ?? null,
      },
      null,
      2,
    ),
  );
  const pages = project.artboards.filter((b) => b.kind !== "note");
  const names = uniqueNames(pages);
  for (const [i, board] of pages.entries()) {
    zip.file(`artboards/${names[i]}.html`, await exportHtml(board, project, read, readBinary));
    zip.file(`artboards/${names[i]}.source.txt`, board.source);
  }
  const kept = new Set(project.artboards.flatMap((b) => assetsIn(b.source)));
  for (const url of kept) zip.file(`assets/${url.split("/").pop()}`, (await readBinary(url)).split(",")[1]!, { base64: true });
  for (const file of project.files) {
    zip.file(`files/${safePath(file.path)}`, file.content);
  }
  zip.file("README.txt", `${project.name}\nExported from Atelier.\n`);
  return zip.generateAsync({ type: "blob" });
}

export async function pngsToZip(pngs: ExportPng[]): Promise<Blob> {
  const zip = new JSZip();
  const names = uniqueNames(pngs);
  pngs.forEach((png, i) => zip.file(`${names[i]}.png`, png.dataUrl.split(",")[1]!, { base64: true }));
  return zip.generateAsync({ type: "blob" });
}

export function pngsToPdf(pngs: ExportPng[]): Blob {
  if (pngs.length === 0) {
    throw new Error("nothing to export");
  }
  const first = pngs[0];
  const pdf = new jsPDF({
    orientation: first.width >= first.height ? "landscape" : "portrait",
    unit: "px",
    format: [first.width / 2, first.height / 2],
    hotfixes: ["px_scaling"],
  });
  pngs.forEach((png, i) => {
    const w = png.width / 2;
    const h = png.height / 2;
    if (i > 0) {
      pdf.addPage([w, h], w >= h ? "landscape" : "portrait");
    }
    pdf.addImage(png.dataUrl, "PNG", 0, 0, w, h);
  });
  return pdf.output("blob");
}

export async function pngsToPptx(project: Project, pngs: ExportPng[]): Promise<Blob> {
  if (pngs.length === 0) throw new Error("nothing to export");
  const pptx = new PptxGenJS();
  pptx.author = "Atelier";
  pptx.title = project.name;
  // A deck has one slide size: the largest board. Others are centred at their own size.
  const inches = pngs.map((png) => {
    const board = project.artboards.find((b) => b.id === png.id);
    return { w: (board?.width ?? png.width / 2) / 96, h: (board?.height ?? png.height / 2) / 96 };
  });
  const width = Math.max(...inches.map((p) => p.w));
  const height = Math.max(...inches.map((p) => p.h));
  // PowerPoint slides are at most 56 inches on a side.
  const fit = Math.min(1, 56 / Math.max(width, height));
  pptx.defineLayout({ name: "BOARD", width: width * fit, height: height * fit });
  pptx.layout = "BOARD";
  pngs.forEach((png, i) => {
    const w = inches[i]!.w * fit;
    const h = inches[i]!.h * fit;
    pptx.addSlide().addImage({ data: png.dataUrl, x: (width * fit - w) / 2, y: (height * fit - h) / 2, w, h });
  });
  const buf = (await pptx.write({ outputType: "blob" })) as Blob;
  return buf;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

export function withLiveTweaks(board: Artboard): Artboard {
  if (!board.tweakSchema || Object.keys(board.tweakSchema).length === 0) return board;
  return {
    ...board,
    source: mergeTweaksIntoHtml(board.source, board.tweaks, board.tweakSchema),
  };
}

export function serializeFiles(files: ProjectFile[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of files) out[f.path] = f.content;
  return out;
}
