"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { captureBoard } from "@/lib/frames";
import { useStudio } from "@/lib/store";
import type { Artboard } from "@/lib/types";
import {
  buildZip,
  downloadBlob,
  exportHtml,
  pngsToPdf,
  pngsToPptx,
  pngsToZip,
  slugify,
  type ExportPng,
} from "@/lib/export";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

type Kind = "html" | "zip" | "pdf" | "png" | "pptx" | "share";
const KINDS: { kind: Kind; label: string }[] = [
  { kind: "html", label: "HTML" },
  { kind: "zip", label: "ZIP" },
  { kind: "png", label: "PNG" },
  { kind: "pdf", label: "PDF" },
  { kind: "pptx", label: "PPTX" },
  { kind: "share", label: "Share link" },
];

export function ExportDialog({ open, onOpenChange }: Props) {
  const selected = useStudio(
    (s) => s.project?.artboards.find((b) => b.id === s.project?.selectedArtboardId)?.title,
  );
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [shareUrl, setShareUrl] = useState("");

  async function paint(boards: Artboard[]): Promise<ExportPng[]> {
    const pages: ExportPng[] = [];
    for (const [i, board] of boards.entries()) {
      setStatus(`Drawing ${i + 1} of ${boards.length}…`);
      const shot = await captureBoard(board.id).catch((err: Error) => {
        throw new Error(`“${board.title}” could not be drawn: ${err.message}`);
      });
      pages.push({ id: board.id, title: board.title, dataUrl: shot.data, width: shot.width!, height: shot.height! });
    }
    return pages;
  }

  async function run(kind: Kind) {
    const project = useStudio.getState().project;
    if (!project || running) return;
    setRunning(true);
    setStatus("Exporting…");
    try {
      const name = slugify(project.name) || "atelier";
      const pages = project.artboards.filter((b) => b.kind !== "note");
      const one = pages.find((b) => b.id === project.selectedArtboardId);
      const boards = one ? [one] : pages;
      if (!boards.length) throw new Error("There are no artboards to export.");
      let done = "Done.";
      if (kind === "html") {
        const board = boards[0]!;
        const html = await exportHtml(board, project);
        downloadBlob(new Blob([html], { type: "text/html" }), `${slugify(board.title) || board.id}.html`);
      } else if (kind === "zip") {
        downloadBlob(await buildZip(project), `${name}.zip`);
      } else if (kind === "png") {
        const pages = await paint(boards);
        if (pages.length === 1) {
          const image = await (await fetch(pages[0]!.dataUrl)).blob();
          downloadBlob(image, `${slugify(pages[0]!.title) || name}.png`);
        } else {
          downloadBlob(await pngsToZip(pages), `${name}-png.zip`);
        }
      } else if (kind === "pdf") {
        downloadBlob(pngsToPdf(await paint(boards)), `${name}.pdf`);
      } else if (kind === "pptx") {
        downloadBlob(await pngsToPptx(project, await paint(boards)), `${name}.pptx`);
      } else {
        const res = await fetch("/api/share", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(project),
        });
        const json = (await res.json()) as { token?: string; error?: string };
        if (!json.token) throw new Error(json.error || "Sharing failed.");
        const url = `${window.location.origin}/share/${json.token}`;
        setShareUrl(url);
        // The clipboard can refuse; the link is shown either way.
        done = await navigator.clipboard.writeText(url).then(
          () => "Link copied.",
          () => "Link ready.",
        );
      }
      setStatus(done);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="export-dialog">
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription>
            {selected
              ? `HTML, PNG, PDF and PPTX take the selected artboard, “${selected}”. Select nothing to export all of them.`
              : "PNG, PDF and PPTX take every artboard, each at its own size. HTML takes the first one."}{" "}
            ZIP and Share link always include the whole canvas.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map(({ kind, label }) => (
            <Button
              key={kind}
              variant="secondary"
              disabled={running}
              onClick={() => void run(kind)}
              data-testid={`export-${kind}`}
            >
              {label}
            </Button>
          ))}
        </div>
        {status && (
          <p className="mt-3 text-xs text-stone-400" role="status">
            {status}
          </p>
        )}
        {shareUrl && (
          <p className="mt-2 break-all font-mono text-xs text-amber-200 select-text" data-testid="share-url">
            {shareUrl}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
