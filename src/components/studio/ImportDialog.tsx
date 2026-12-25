"use client";

import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { agentPrompt, isClaudeLink, pastedFile } from "@/lib/import";
import { readDrop, readFiles, runImport, useImport } from "@/lib/import/client";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

const ACCEPT = ".zip,.html,.htm,.jsx,.tsx,.svg,.md,.mermaid,.mmd,.json,.css,.js,.png,.jpg,.jpeg,.webp,.gif,.avif,.woff,.woff2";

export function ImportDialog({ open, onOpenChange }: Props) {
  const { busy, message, failed } = useImport();
  const [link, setLink] = useState("");
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const claude = isClaudeLink(link.trim());

  async function start(files: Promise<Parameters<typeof runImport>[0]>, name?: string) {
    setNote("");
    if (await runImport(await files, name)) onOpenChange(false);
  }

  async function fromLink() {
    setNote("Reading the page…");
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: link }),
      });
      const json = (await res.json()) as { text?: string; url?: string; error?: string };
      if (json.text === undefined) return setNote(json.error ?? "That page could not be read.");
      const file = pastedFile(json.text);
      const last = decodeURIComponent(new URL(json.url!).pathname.split("/").filter(Boolean).pop() ?? "");
      if (/\.(jsx|tsx|svg|md|mermaid|mmd|dc\.html)$/i.test(last)) file.path = last;
      else if (file.path === "Pasted.html") {
        // The page's own pictures and styles keep loading from where it lives.
        const base = `<base href="${json.url!.replace(/"/g, "%22")}">`;
        const html = /<head\b[^>]*>/i.test(json.text) ? json.text.replace(/<head\b[^>]*>/i, (open) => open + base) : base + json.text;
        file.data = new TextEncoder().encode(html);
      }
      await start(Promise.resolve([file]), last.replace(/\.[a-z.]+$/i, "") || new URL(json.url!).hostname);
    } catch {
      setNote("That page could not be read.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="import-dialog">
        <DialogHeader>
          <DialogTitle>Import</DialogTitle>
          <DialogDescription>
            Bring in a Claude design canvas or artifact, a ChatGPT canvas, or your own pages. HTML, JSX, TSX, SVG,
            Markdown and Mermaid work, alone or as a ZIP or folder with their pictures.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div
            data-testid="import-drop"
            className={`flex flex-col items-center gap-2 rounded-lg border border-dashed p-5 text-xs ${over ? "border-white/60 bg-white/5" : "border-white/15"}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void start(readDrop(e.dataTransfer));
            }}
          >
            <span className="text-stone-400">Drop files here, or anywhere on the canvas</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => fileInput.current?.click()}>
                Choose files
              </Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => folderInput.current?.click()}>
                Choose a folder
              </Button>
            </div>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              accept={ACCEPT}
              data-testid="import-files"
              onChange={(e) => {
                if (e.target.files?.length) void start(readFiles(e.target.files));
                e.target.value = "";
              }}
            />
            <input
              ref={folderInput}
              type="file"
              hidden
              {...{ webkitdirectory: "" }}
              onChange={(e) => {
                if (e.target.files?.length) void start(readFiles(e.target.files));
                e.target.value = "";
              }}
            />
          </div>

          <form
            className="space-y-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (link.trim() && !claude) void fromLink();
            }}
          >
            <Label htmlFor="import-link">Link</Label>
            <div className="flex gap-2">
              <Input id="import-link" data-testid="import-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
              <Button type="submit" variant="secondary" disabled={busy || !link.trim() || claude}>
                Import
              </Button>
            </div>
            {claude && (
              <div className="space-y-2 rounded-md border border-white/10 bg-black/20 p-3 text-xs leading-relaxed text-stone-300" data-testid="claude-link-help">
                <p>Claude shows an artifact only to people signed in to it, so the studio cannot open this link itself. Two ways that work:</p>
                <p>1. In Claude, download the artifact, or export the design as a ZIP, and drop the file above.</p>
                <p>2. Ask a coding agent that has both this canvas and Claude&apos;s artifacts connector. It copies every board and picture.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void navigator.clipboard.writeText(agentPrompt(link.trim())).then(
                      () => setNote("Request copied. Paste it to your agent."),
                      () => setNote(agentPrompt(link.trim())),
                    )
                  }
                >
                  Copy the request for your agent
                </Button>
              </div>
            )}
          </form>

          <div className="space-y-1">
            <Label htmlFor="import-code">Code</Label>
            <Textarea
              id="import-code"
              data-testid="import-code"
              rows={4}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Paste an artifact's or canvas's code"
              className="font-mono text-[11px]"
            />
            <Button
              size="sm"
              variant="secondary"
              data-testid="import-paste"
              disabled={busy || !code.trim()}
              onClick={() => void start(Promise.resolve([pastedFile(code)])).then(() => !useImport.getState().failed && setCode(""))}
            >
              Add to canvas
            </Button>
          </div>

          {(note || busy || failed) && (
            <p className="whitespace-pre-wrap text-xs text-stone-300 select-text" role="status">
              {note || message}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
