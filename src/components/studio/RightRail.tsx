"use client";

import { useLocale } from "@/components/LocaleProvider";

import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useStudio } from "@/lib/store";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Inspector } from "./Inspector";
import { NoteControls } from "./NoteItem";
import { TweakControls } from "./TweakControls";

export function RightRail() {
  const { t, locale } = useLocale();
  // Only the parts shown here: chat replies and other boards do not redraw this panel.
  const project = useStudio(
    useShallow(
      (s) =>
        s.project && {
          files: s.project.files,
          versions: s.project.versions,
          canUndoTheme: Boolean(s.project.themeUndo?.length),
          canRedoTheme: Boolean(s.project.themeRedo?.length),
        },
    ),
  );
  const board = useStudio((s) => s.project?.artboards.find((b) => b.id === s.project?.selectedArtboardId));
  const updateComment = useStudio((s) => s.updateComment);
  const removeComment = useStudio((s) => s.removeComment);
  const resolveComment = useStudio((s) => s.resolveComment);
  const addComment = useStudio((s) => s.addComment);
  const restoreVersion = useStudio((s) => s.restoreVersion);
  const writeFile = useStudio((s) => s.writeFile);
  const generateKnobs = useStudio((s) => s.generateKnobs);
  const undoTweaks = useStudio((s) => s.undoTweaks);
  const redoTweaks = useStudio((s) => s.redoTweaks);
  const saveVariant = useStudio((s) => s.saveVariant);
  const approveLook = useStudio((s) => s.approveLook);
  const applyAcrossCanvas = useStudio((s) => s.applyAcrossCanvas);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState("tweaks");
  // Dropping a pin or picking an element opens the tab where it is filled in.
  const mode = useStudio((s) => s.project?.mode);
  const [seenMode, setSeenMode] = useState(mode);
  if (mode !== seenMode) {
    setSeenMode(mode);
    if (mode === "comment") setTab("comments");
    if (mode === "inspect") setTab("inspect");
  }

  if (!project) return null;

  return (
    <aside
      className="flex h-full w-[300px] shrink-0 flex-col border-l border-white/[0.08] bg-[#090a0d]"
      data-testid="right-rail"
    >
      <Tabs value={tab} onValueChange={setTab} className="flex h-full flex-col">
        <div className="border-b border-white/[0.08] px-3 py-2 bg-[#0c0d12]">
          <TabsList>
            <TabsTrigger value="tweaks" data-testid="tab-tweaks">
              {t(board?.kind === "dc" ? "Props" : "Tweaks")}
            </TabsTrigger>
            <TabsTrigger value="inspect" data-testid="tab-inspect">
              {t("Inspect")}
            </TabsTrigger>
            <TabsTrigger value="comments" data-testid="tab-comments">
              {t("Notes")}
            </TabsTrigger>
            <TabsTrigger value="files" data-testid="tab-files">
              {t("Files")}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="tweaks" className="flex-1 overflow-hidden">
          <ScrollArea className="h-full">
            <div className="space-y-4 p-3" data-testid="tweak-panel">
              {!board && <Empty>Select an artboard.</Empty>}
              {board?.kind === "dc" && (
                <p className="text-[11px] leading-relaxed text-stone-500" data-testid="dc-props-hint">
                  Instance props for{" "}
                  <span className="font-mono text-amber-200/80">{board.dcPath}</span>. Changing these
                  does not rewrite the component file.
                </p>
              )}
              {board?.kind === "note" && <NoteControls note={board} />}
              {board && board.kind !== "dc" && board.kind !== "design" && board.kind !== "note" && (
                <div data-testid="tweaks-prepared">
                  <p
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-300/15 px-2 py-0.5 text-[11px] font-semibold text-amber-100"
                    data-testid="tweaks-prepared-chip"
                  >
                    <span className="size-1.5 rounded-full bg-amber-300" />
                    {t("Prepared for this design")}
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-stone-500" data-testid="tweaks-prepared-sub">
                    {locale === "zh-CN" ? `为“${board.title}”准备的生成式控件。调整控件会立即改变此画板的布局和文案。` : `Generative controls for “${board.title}” — not a Properties inspector. Changing a knob restructures this artboard live.`}
                  </p>
                </div>
              )}
              {board && board.kind !== "note" && Object.keys(board.tweakSchema).length === 0 && (
                <Empty>
                  {board.kind === "dc"
                    ? "This component has an empty prop schema."
                    : board.kind === "design"
                      ? "This design declares no tweaks. Ask the agent to add some."
                      : "This board has no declared tweaks. Generate knobs from the markup, or ask the agent."}
                </Empty>
              )}
              {board && board.kind !== "note" && <TweakControls board={board} />}
              {board && board.kind !== "note" && (
                <div className="flex flex-wrap gap-1.5 border-t border-white/8 pt-3">
                  {board.kind !== "dc" && board.kind !== "design" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      data-testid="apply-across-canvas"
                      onClick={() => applyAcrossCanvas(board.id)}
                    >
                      {t("Apply across canvas")}
                    </Button>
                  )}
                  {board.kind !== "design" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      data-testid="generate-knobs"
                      onClick={() => generateKnobs(board.id)}
                    >
                      {t("Generate knobs")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    data-testid="tweak-undo"
                    disabled={!project.canUndoTheme && (board.tweakUndo ?? []).length === 0}
                    onClick={() => undoTweaks(board.id)}
                  >
                    {t("Undo")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    data-testid="tweak-redo"
                    disabled={!project.canRedoTheme && (board.tweakRedo ?? []).length === 0}
                    onClick={() => redoTweaks(board.id)}
                  >
                    {t("Redo")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    data-testid="save-look"
                    onClick={() => saveVariant(board.id, "Look")}
                  >
                    {t("Save look")}
                  </Button>
                  <Button
                    size="sm"
                    variant="default"
                    data-testid="approve-look"
                    onClick={() => approveLook(board.id)}
                  >
                    {t("Approved")}
                  </Button>
                  {board.approvedVariantId && (
                    <span
                      data-testid="look-approved"
                      className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200"
                    >
                      {t("Approved")}
                    </span>
                  )}
                </div>
              )}
            </div>
          </ScrollArea>
        </TabsContent>
        <TabsContent value="inspect" className="flex-1 overflow-hidden">
          <ScrollArea className="h-full">
            <div className="space-y-3 p-3" data-testid="inspector">
              <Inspector />
            </div>
          </ScrollArea>
        </TabsContent>
        <TabsContent value="comments" className="flex-1 overflow-hidden">
          <ScrollArea className="h-full">
            <div className="space-y-3 p-3" data-testid="comments-panel">
              {!board && <Empty>Select an artboard.</Empty>}
              {board?.comments.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-white/8 bg-black/20 p-2 text-xs"
                >
                  <div className="mb-1 text-stone-500">
                    {c.selector ?? "pin"} · {c.resolved ? "resolved" : "open"}
                  </div>
                  {c.resolved ? (
                    <div className="text-stone-200">{c.body}</div>
                  ) : (
                    <>
                      <Textarea
                        key={c.body}
                        rows={2}
                        data-testid={`comment-body-${c.id}`}
                        aria-label="Note"
                        placeholder="What should change here?"
                        defaultValue={c.body}
                        autoFocus={!c.body}
                        onBlur={(e) => {
                          const body = e.target.value.trim();
                          if (body !== c.body) updateComment(board.id, c.id, body);
                        }}
                      />
                      <div className="mt-1 flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => resolveComment(board.id, c.id)}>
                          Resolve
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => removeComment(board.id, c.id)}>
                          {t("Delete")}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
              {board && (
                <form
                  className="space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!draft.trim()) return;
                    addComment(board.id, {
                      x: 40,
                      y: 40,
                      body: draft.trim(),
                      resolved: false,
                      queued: true,
                    });
                    setDraft("");
                  }}
                >
                  <Textarea
                    data-testid="comment-draft"
                    rows={3}
                    placeholder="Pin a note for the next turn…"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <Button size="sm" type="submit">
                    Queue comment
                  </Button>
                </form>
              )}
            </div>
          </ScrollArea>
        </TabsContent>
        <TabsContent value="files" className="flex-1 overflow-hidden">
          <ScrollArea className="h-full">
            <div className="space-y-3 p-3" data-testid="files-panel">
              <Label>Project files</Label>
              {project.files.length === 0 && <Empty>No files yet.</Empty>}
              {project.files.map((f) => (
                <details key={f.path} className="rounded-md border border-white/8 bg-black/20 p-2">
                  <summary className="cursor-pointer font-mono text-xs text-amber-200/80">
                    {f.path}
                  </summary>
                  <textarea
                    className="mt-2 h-32 w-full bg-transparent font-mono text-[11px] text-stone-300 outline-none"
                    key={f.content}
                    aria-label={f.path}
                    defaultValue={f.content}
                    onBlur={(e) => {
                      if (e.target.value !== f.content) writeFile(f.path, e.target.value);
                    }}
                  />
                </details>
              ))}
              <Label>History</Label>
              {project.versions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className="block w-full rounded-md border border-white/8 px-2 py-1.5 text-left text-xs text-stone-300 hover:bg-white/5"
                  onClick={() => restoreVersion(v.id)}
                >
                  {v.label}
                  <span className="ml-2 text-stone-600">
                    {new Date(v.createdAt).toLocaleTimeString()}
                  </span>
                </button>
              ))}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </aside>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-xs leading-relaxed text-stone-500">{children}</p>;
}
