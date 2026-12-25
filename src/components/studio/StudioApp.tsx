"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { connectLive } from "@/lib/agent/live";
import { checkServerKey } from "@/lib/agent/run";
import { isTyping } from "@/lib/keys";
import { useStudio } from "@/lib/store";
import { schemaToMap } from "@/lib/tweaks";
import type { ComponentPreset } from "@/lib/twentyone/catalog";
import { ChatPanel } from "./ChatPanel";
import { LibraryPanel } from "./LibraryPanel";
import { CanvasView } from "./CanvasView";
import { RightRail } from "./RightRail";
import { Toolbar } from "./Toolbar";
import { GlobalBar } from "./GlobalBar";
import { MultiAgentBar } from "./MultiAgentBar";
import { CodeCanvas } from "./CodeCanvas";
import { ComponentPalette21st } from "./ComponentPalette21st";
import { ExportDialog } from "./ExportDialog";
import { SettingsDialog } from "./SettingsDialog";
import { ExtractDialog } from "./ExtractDialog";
import { ImportDialog } from "./ImportDialog";

export type StudioViewMode = "visual" | "split" | "code";

/** Nothing on screen depends on these until the project has loaded, so the server's guess is never shown. */
const wide = (px: number) => () => typeof window !== "undefined" && window.innerWidth >= px;

export function StudioApp({ projectId }: { projectId: string }) {
  const { t } = useLocale();
  const hydrate = useStudio((s) => s.hydrate);
  const openId = useStudio((s) => (s.hydrated ? (s.project?.id ?? null) : null));
  const loadError = useStudio((s) => s.loadError);
  const addArtboard = useStudio((s) => s.addArtboard);
  const presenting = useStudio((s) => Boolean(s.project?.presenting));
  const themeLook = useStudio((s) => String(s.project?.theme?.look ?? ""));
  const pricingOrder = useStudio((s) => s.project?.sections?.pricing?.order ?? 2);
  const pricingLayout = useStudio((s) => s.project?.sections?.pricing?.layout ?? "split");

  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [extractOpen, setExtractOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [viewMode, setViewMode] = useState<StudioViewMode>("visual");
  const [showChat, setShowChat] = useState(wide(1280));
  const [showLibrary, setShowLibrary] = useState(wide(1440));
  const [showRightRail, setShowRightRail] = useState(wide(768));

  useEffect(() => {
    void checkServerKey();
    void hydrate(projectId).then(() => {
      // Reloading /studio/new must reopen this canvas, not start another one.
      const id = useStudio.getState().project?.id;
      if (projectId === "new" && id) window.history.replaceState(null, "", `/studio/${id}`);
    });
  }, [hydrate, projectId]);

  useEffect(() => (openId ? connectLive(openId) : undefined), [openId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStudio.getState();
      if (e.key === "Escape" && s.project?.presenting) return s.setPresenting(false);
      if (!(e.ctrlKey || e.metaKey) || e.altKey || isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) s.redo();
      else s.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (loadError) {
    return (
      <div
        className="flex h-dvh items-center justify-center bg-[#141519] text-sm text-stone-300 font-sans"
        role="alert"
      >
        <div className="flex max-w-sm flex-col items-start gap-3 p-6 rounded-xl bg-stone-900 border border-white/10 shadow-lg">
          <p className="font-medium text-stone-100">This canvas could not be opened</p>
          <p className="text-xs leading-relaxed text-stone-400">
            The browser&apos;s storage did not answer ({loadError}). Your saved work has not been touched. Close other
            tabs with this canvas and try again.
          </p>
          <Button size="sm" onClick={() => void hydrate(projectId)}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!openId) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#141519] text-sm text-stone-300 font-sans">
        <div className="flex flex-col items-center gap-3 p-6 rounded-xl bg-stone-900 border border-white/10 shadow-lg">
          <div className="h-6 w-6 border-2 border-stone-400 border-t-white rounded-full animate-spin" />
          <span className="text-xs text-stone-300 font-medium">{t("Opening canvas…")}</span>
        </div>
      </div>
    );
  }

  const mountPreset = (preset: ComponentPreset) => {
    const boards = useStudio.getState().project?.artboards ?? [];
    addArtboard({
      title: preset.name,
      source: preset.code,
      width: 1200,
      height: 760,
      kind: "react",
      x: Math.max(0, ...boards.map((b) => b.x + b.width)) + 80,
      y: boards.length ? Math.min(...boards.map((b) => b.y)) : 80,
      tweaks: schemaToMap(preset.tweaks),
      tweakSchema: preset.tweaks,
    });
    setPaletteOpen(false);
  };
  const code = viewMode === "code" && !presenting;

  return (
    <TooltipProvider>
      <div
        className="flex h-dvh flex-col bg-[#08090c] text-stone-100 antialiased overflow-hidden select-none"
        data-testid="studio-app"
        data-theme-look={themeLook}
        data-presenting={presenting ? "true" : "false"}
        data-pricing-order={String(pricingOrder)}
        data-pricing-layout={pricingLayout}
      >
        <Toolbar
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          paletteOpen={paletteOpen}
          onTogglePalette={() => setPaletteOpen(!paletteOpen)}
          onExport={() => setExportOpen(true)}
          onSettings={() => setSettingsOpen(true)}
          onExtract={() => setExtractOpen(true)}
          onImport={() => setImportOpen(true)}
          showChat={showChat}
          onToggleChat={() => setShowChat(!showChat)}
          showLibrary={showLibrary}
          onToggleLibrary={() => setShowLibrary(!showLibrary)}
          showRightRail={showRightRail}
          onToggleRightRail={() => setShowRightRail(!showRightRail)}
        />

        {!presenting && <MultiAgentBar />}
        <GlobalBar />

        <div className="flex min-h-0 flex-1 relative overflow-hidden">
          {!presenting && showChat && <ChatPanel />}
          {!presenting && showLibrary && viewMode === "visual" && <LibraryPanel />}

          {/* Stays mounted in Code view: agents need drawn boards for render checks and screenshots. */}
          <div
            className={code ? "invisible absolute h-full w-full pointer-events-none" : "h-full min-w-0 flex-1"}
            aria-hidden={code}
          >
            <CanvasView />
          </div>

          {viewMode !== "visual" && !presenting && (
            <div className="h-full min-w-0 flex-1">
              <CodeCanvas />
            </div>
          )}

          {paletteOpen && (
            <div className="absolute right-0 top-0 bottom-0 z-40 shadow-2xl animate-in slide-in-from-right duration-200">
              <ComponentPalette21st onSelectComponent={mountPreset} />
            </div>
          )}

          {!presenting && viewMode === "visual" && showRightRail && <RightRail />}
        </div>

        <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
        <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
        <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
        <ExtractDialog open={extractOpen} onOpenChange={setExtractOpen} />
      </div>
    </TooltipProvider>
  );
}
