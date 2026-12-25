import { create } from "zustand";
import { canvasArea, fitView } from "../camera";
import { flyTo } from "../fly";
import { useStudio } from "../store";
import { importFiles, type ImportFile, type SaveAsset } from "./index";

interface ImportState {
  busy: boolean;
  /** Result or error of the last import, until dismissed. */
  message: string;
  warnings: string[];
  failed: boolean;
}
export const useImport = create<ImportState>(() => ({ busy: false, message: "", warnings: [], failed: false }));

function base64(data: Uint8Array): string {
  let s = "";
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

const save: SaveAsset = async (data, mime) => {
  const encoded = base64(data);
  const res = await fetch("/api/asset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: encoded, mime }) }).catch(() => null);
  const url = res?.ok ? ((await res.json()) as { url?: string }).url : undefined;
  // A host that cannot store files still gets a complete board; it only weighs more.
  return url ?? `data:${mime};base64,${encoded}`;
};

/** Import files into the open project and show them. Returns whether it worked. */
export async function runImport(files: ImportFile[], name = ""): Promise<boolean> {
  if (useImport.getState().busy) return false;
  const project = useStudio.getState().project?.id;
  useImport.setState({ busy: true, message: "Importing…", warnings: [], failed: false });
  try {
    if (!files.length) throw new Error("Nothing to import");
    const found = await importFiles(files, save, name);
    const studio = useStudio.getState();
    if (studio.project?.id !== project) throw new Error("Another canvas was opened meanwhile. Import again there.");
    const ids = new Set(studio.importBoards(found));
    const boards = useStudio.getState().project!.artboards.filter((b) => ids.has(b.id));
    const area = canvasArea();
    if (area && boards.length) flyTo(fitView(boards, area));
    const notes = found.boards.filter((b) => b.kind === "note").length;
    const n = found.boards.length - notes;
    useImport.setState({
      busy: false,
      message: `Imported “${found.name}”: ${n} artboard${n === 1 ? "" : "s"}${notes ? `, ${notes} note${notes === 1 ? "" : "s"}` : ""}.`,
      warnings: found.warnings,
    });
    return true;
  } catch (err) {
    useImport.setState({ busy: false, failed: true, message: err instanceof Error ? err.message : "Import failed" });
    return false;
  }
}

const toImport = async (file: File, path = file.webkitRelativePath || file.name): Promise<ImportFile> => ({
  path,
  data: new Uint8Array(await file.arrayBuffer()),
});
export const readFiles = (files: Iterable<File>) => Promise.all([...files].map((f) => toImport(f)));

/** Dropped files and folders. The entries must be taken before the first await, or the browser forgets them. */
export async function readDrop(dt: DataTransfer): Promise<ImportFile[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => Boolean(e));
  if (!entries.length) return readFiles(dt.files);
  const out: ImportFile[] = [];
  const visit = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (out.length > 3000 || entry.name === "node_modules" || entry.name.startsWith(".")) return;
    if (entry.isFile) {
      const file = await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no));
      out.push(await toImport(file, prefix + entry.name));
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // A folder is handed over in portions; an empty one means the end.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!some.length) return;
      for (const e of some) await visit(e, `${prefix}${entry.name}/`);
    }
  };
  for (const e of entries) await visit(e, "");
  return out;
}
