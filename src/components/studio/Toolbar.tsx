"use client";

import { LocaleControl, useLocale } from "@/components/LocaleProvider";
import Link from "next/link";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Box,
  Boxes,
  Code2,
  Columns,
  Copy,
  Eye,
  FolderInput,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  MousePointer2,
  Plus,
  Redo2,
  Settings2,
  Share2,
  Sliders,
  StickyNote,
  Trash2,
  Undo2,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useStudio } from "@/lib/store";
import { canvasArea } from "@/lib/camera";
import { cn } from "@/lib/cn";
import { addNote } from "./NoteItem";
import type { StudioMode } from "@/lib/types";

interface Props {
  viewMode?: "visual" | "split" | "code";
  onViewModeChange?: (mode: "visual" | "split" | "code") => void;
  paletteOpen?: boolean;
  onTogglePalette?: () => void;
  onExport: () => void;
  onSettings: () => void;
  onExtract: () => void;
  onImport: () => void;
  showChat?: boolean;
  onToggleChat?: () => void;
  showLibrary?: boolean;
  onToggleLibrary?: () => void;
  showRightRail?: boolean;
  onToggleRightRail?: () => void;
}

const MODES: { id: StudioMode; label: string; icon: typeof MousePointer2 }[] = [
  { id: "preview", label: "Preview", icon: LayoutGrid },
  { id: "edit", label: "Edit", icon: MousePointer2 },
  { id: "inspect", label: "Inspect", icon: Eye },
  { id: "comment", label: "Comment", icon: MessageSquare },
];

export function Toolbar({
  viewMode = "visual",
  onViewModeChange,
  paletteOpen = false,
  onTogglePalette,
  onExport,
  onSettings,
  onExtract,
  onImport,
  showChat,
  onToggleChat,
  showLibrary,
  onToggleLibrary,
  showRightRail,
  onToggleRightRail,
}: Props) {
  const { t } = useLocale();
  const project = useStudio(
    useShallow(
      (s) =>
        s.project && {
          id: s.project.id,
          name: s.project.name,
          mode: s.project.mode,
          presenting: Boolean(s.project.presenting),
          selectedArtboardId: s.project.selectedArtboardId,
        },
    ),
  );
  const canUndo = useStudio((s) => s.past.length > 0);
  const canRedo = useStudio((s) => s.future.length > 0);
  const undo = useStudio((s) => s.undo);
  const redo = useStudio((s) => s.redo);
  const setMode = useStudio((s) => s.setMode);
  const setName = useStudio((s) => s.setName);
  const addArtboard = useStudio((s) => s.addArtboard);
  const duplicateArtboard = useStudio((s) => s.duplicateArtboard);
  const removeArtboard = useStudio((s) => s.removeArtboard);
  const arrangeArtboards = useStudio((s) => s.arrangeArtboards);
  const setPresenting = useStudio((s) => s.setPresenting);

  const [menuOpen, setMenuOpen] = useState(false);

  if (!project) return null;
  const presenting = project.presenting;
  const isPhoneLock = project.id === "phonelock" || project.id === "arc-secure";
  const isDemo = project.id === "demo";

  return (
    <header className="relative z-30 flex h-12 shrink-0 overflow-x-auto no-scrollbar items-center justify-between gap-2 border-b border-white/[0.08] bg-[#090a0d] px-3.5 text-stone-200 select-none">
      {/* Left Cluster: Brand & Project Breadcrumb */}
      <div className="flex items-center gap-2.5">
        <Link
          href="/"
          className="flex items-center gap-2 font-semibold text-xs tracking-tight text-white hover:opacity-90 transition-opacity"
        >
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-violet-500 to-indigo-600 text-[11px] font-mono font-bold text-white shadow-xs">
            AC
          </div>
          <span className="font-semibold whitespace-nowrap text-stone-100 hidden 2xl:inline">Anti-Canvas</span>
        </Link>

        <span className="text-stone-600 text-xs hidden lg:inline">/</span>

        {/* Project Switcher Segment */}
        <div className="hidden lg:flex items-center whitespace-nowrap rounded-md bg-stone-900/90 p-0.5 border border-white/[0.06] text-xs">
          <Link
            href="/studio/demo"
            className={cn(
              "px-2 py-0.5 rounded text-[11px] transition-colors font-medium",
              isDemo
                ? "bg-white/10 text-white shadow-xs"
                : "text-stone-400 hover:text-stone-200"
            )}
          >
            Northbound
          </Link>
          <Link
            href="/studio/phonelock"
            className={cn(
              "px-2 py-0.5 rounded text-[11px] transition-colors font-medium flex items-center gap-1",
              isPhoneLock
                ? "bg-white/10 text-white shadow-xs"
                : "text-stone-400 hover:text-stone-200"
            )}
          >
            <span>Phone Lock</span>
            <span className="text-[9px] text-violet-400 font-mono">v2</span>
          </Link>
        </div>

        <Input
          data-testid="project-name"
          className="h-6 w-36 rounded border-transparent bg-transparent text-xs text-stone-300 hover:bg-white/[0.04] focus:bg-stone-900 focus:border-white/15 hidden 2xl:block"
          value={project.name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      {/* Center Cluster: Canvas Tool Modes & Viewport Switcher */}
      <div className="flex items-center gap-2">
        {/* Interaction Modes */}
        <div className="flex items-center rounded-md bg-stone-900/90 p-0.5 border border-white/[0.06] text-xs">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`mode-${m.id}`}
              title={t(m.label)}
              aria-pressed={project.mode === m.id}
              onClick={() => setMode(m.id)}
              className={cn(
                "flex items-center gap-1 px-2.5 py-1 rounded transition-colors text-xs font-medium",
                project.mode === m.id
                  ? "bg-white/15 text-amber-100 shadow-xs"
                  : "text-stone-400 hover:text-stone-200"
              )}
            >
              <m.icon className="size-3.5" />
              <span className="hidden min-[1880px]:inline">{t(m.label)}</span>
            </button>
          ))}
        </div>

        {/* View Switcher (Visual vs Split vs Code) */}
        {onViewModeChange && (
          <div className="flex items-center rounded-md bg-stone-900/90 p-0.5 border border-white/[0.06] text-xs">
            <button
              type="button"
              title="Visual"
              aria-pressed={viewMode === "visual"}
              data-testid="view-visual"
              onClick={() => onViewModeChange("visual")}
              className={cn(
                "flex items-center gap-1 px-2.5 py-1 rounded transition-colors text-xs font-medium",
                viewMode === "visual"
                  ? "bg-white/10 text-white shadow-xs"
                  : "text-stone-400 hover:text-stone-200"
              )}
            >
              <LayoutGrid className="size-3.5" />
              <span className="hidden min-[1880px]:inline">Visual</span>
            </button>

            <button
              type="button"
              title="Split"
              aria-pressed={viewMode === "split"}
              data-testid="view-split"
              onClick={() => onViewModeChange("split")}
              className={cn(
                "flex items-center gap-1 px-2.5 py-1 rounded transition-colors text-xs font-medium",
                viewMode === "split"
                  ? "bg-white/10 text-white shadow-xs"
                  : "text-stone-400 hover:text-stone-200"
              )}
            >
              <Columns className="size-3.5" />
              <span className="hidden min-[1880px]:inline">Split</span>
            </button>

            <button
              type="button"
              title="Code"
              aria-pressed={viewMode === "code"}
              data-testid="view-code"
              onClick={() => onViewModeChange("code")}
              className={cn(
                "flex items-center gap-1 px-2.5 py-1 rounded transition-colors text-xs font-medium",
                viewMode === "code"
                  ? "bg-white/10 text-white shadow-xs"
                  : "text-stone-400 hover:text-stone-200"
              )}
            >
              <Code2 className="size-3.5" />
              <span className="hidden min-[1880px]:inline">Code</span>
            </button>
          </div>
        )}

        {/* 21st Component Palette Trigger */}
        {onTogglePalette && (
          <Button
            size="sm"
            variant="outline"
            title="Ready-made blocks"
            data-testid="toggle-palette"
            onClick={onTogglePalette}
            className={cn(
              "h-7 text-xs border rounded transition-colors font-medium",
              paletteOpen
                ? "bg-violet-600/20 text-violet-300 border-violet-500/40"
                : "bg-stone-900/90 border-white/[0.08] text-stone-300 hover:text-white hover:bg-white/[0.06]"
            )}
          >
            <Box className="size-3.5 text-violet-400 2xl:mr-1" />
            <span className="hidden min-[1880px]:inline">Blocks</span>
          </Button>
        )}
      </div>

      {/* Right Cluster: Panels & Actions */}
      <div className="flex items-center gap-1.5">
        {onToggleChat && (
          <Button
            size="icon"
            variant="ghost"
            title={showChat ? "Hide Chat" : "Show Chat"}
            onClick={onToggleChat}
            className={cn(
              "h-7 w-7 text-xs rounded transition-colors",
              showChat ? "bg-white/15 text-white" : "text-stone-400 hover:text-white"
            )}
          >
            <MessageSquare className="size-3.5" />
          </Button>
        )}

        {onToggleLibrary && (
          <Button
            size="icon"
            variant="ghost"
            title={showLibrary ? "Hide Components" : "Show Components"}
            data-testid="toggle-library"
            onClick={onToggleLibrary}
            className={cn(
              "h-7 w-7 text-xs rounded transition-colors",
              showLibrary ? "bg-white/15 text-white" : "text-stone-400 hover:text-white"
            )}
          >
            <Boxes className="size-3.5" />
          </Button>
        )}

        {onToggleRightRail && (
          <Button
            size="icon"
            variant="ghost"
            title={showRightRail ? "Hide Inspector" : "Show Inspector"}
            onClick={onToggleRightRail}
            className={cn(
              "h-7 w-7 text-xs rounded transition-colors",
              showRightRail ? "bg-white/15 text-white" : "text-stone-400 hover:text-white"
            )}
          >
            <Sliders className="size-3.5" />
          </Button>
        )}

        <div className="h-4 w-px bg-white/[0.08] mx-0.5 hidden sm:block" />

        <Button
          size="icon"
          variant="ghost"
          title={`${t("Undo")} (Ctrl+Z)`}
          data-testid="undo"
          disabled={!canUndo}
          onClick={undo}
          className="h-7 w-7 text-stone-400 hover:text-white"
        >
          <Undo2 className="size-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title={`${t("Redo")} (Ctrl+Shift+Z)`}
          data-testid="redo"
          disabled={!canRedo}
          onClick={redo}
          className="h-7 w-7 text-stone-400 hover:text-white hidden md:flex"
        >
          <Redo2 className="size-3.5" />
        </Button>

        <Button
          size="sm"
          variant="ghost"
          data-testid="add-artboard"
          onClick={() => addArtboard({ title: "New Artboard" })}
          className="h-7 text-xs text-stone-300 hover:text-white hover:bg-white/[0.06]"
        >
          <Plus className="size-3.5 mr-1" />
          <span className="hidden sm:inline">{t("Artboard")}</span>
        </Button>

        <Button
          size="icon"
          variant="ghost"
          title={t("Add note")}
          data-testid="add-note"
          onClick={() => addNote(canvasArea())}
          className="h-7 w-7 text-stone-400 hover:text-white"
        >
          <StickyNote className="size-3.5" />
        </Button>

        <Button
          size="sm"
          variant="ghost"
          title={t("Import")}
          data-testid="open-import"
          onClick={onImport}
          className="h-7 text-xs text-stone-300 hover:text-white hover:bg-white/[0.06]"
        >
          <FolderInput className="size-3.5 min-[1880px]:mr-1" />
          <span className="hidden min-[1880px]:inline">{t("Import")}</span>
        </Button>

        <Button
          size="icon"
          variant="ghost"
          title={t("Duplicate")}
          data-testid="duplicate-artboard"
          className="h-7 w-7 text-stone-400 hover:text-white hidden md:flex"
          onClick={() => project.selectedArtboardId && duplicateArtboard(project.selectedArtboardId)}
        >
          <Copy className="size-3.5" />
        </Button>

        <Button
          size="icon"
          variant="ghost"
          title={t("Arrange")}
          data-testid="arrange-artboards"
          className="h-7 w-7 text-stone-400 hover:text-white hidden md:flex"
          onClick={arrangeArtboards}
        >
          <LayoutGrid className="size-3.5" />
        </Button>

        <Button
          size="icon"
          variant="ghost"
          title={t("Delete")}
          className="h-7 w-7 text-stone-400 hover:text-red-400 hidden md:flex"
          onClick={() => project.selectedArtboardId && removeArtboard(project.selectedArtboardId)}
        >
          <Trash2 className="size-3.5" />
        </Button>

        {/* Present Mode Button (Triggers Figma Pro Style Presentation) */}
        <Button
          size="sm"
          variant={presenting ? "default" : "secondary"}
          data-testid="mode-present"
          onClick={() => setPresenting(!presenting)}
          className={cn(
            "h-7 text-xs font-medium transition-all",
            presenting
              ? "bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-600/30"
              : "bg-white/[0.06] hover:bg-white/[0.1] text-stone-200"
          )}
        >
          <Maximize2 className="size-3.5 mr-1 text-violet-400" />
          <span className="hidden sm:inline">{t(presenting ? "Exit" : "Present")}</span>
        </Button>

        <Button
          size="sm"
          variant="default"
          data-testid="open-export"
          onClick={onExport}
          className="h-7 text-xs font-medium bg-white text-stone-900 hover:bg-stone-200"
        >
          <Share2 className="size-3.5 mr-1" />
          <span>{t("Export")}</span>
        </Button>

        <Button
          size="icon"
          variant="ghost"
          title="More"
          aria-expanded={menuOpen}
          data-testid="more-menu"
          onClick={() => setMenuOpen(!menuOpen)}
          className="h-7 w-7 text-stone-400 hover:text-white"
        >
          <MoreHorizontal className="size-3.5" />
        </Button>

        {menuOpen && (
          <div
            className="fixed right-3 top-12 w-48 rounded-lg bg-[#141519] border border-white/10 shadow-xl p-1.5 z-50 text-xs"
            onClick={() => setMenuOpen(false)}
          >
            <button
              onClick={onExtract}
              className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded text-stone-300 hover:bg-white/10 text-left transition-colors"
            >
              <Wand2 className="size-3.5 text-stone-400" />
              <span>{t("Extract Tokens")}</span>
            </button>
            <button
              data-testid="open-settings"
              onClick={onSettings}
              className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded text-stone-300 hover:bg-white/10 text-left transition-colors"
            >
              <Settings2 className="size-3.5 text-stone-400" />
              <span>{t("Settings")}</span>
            </button>
            {/* Opening the list is a click too; it must not close the menu around it. */}
            <div
              className="border-t border-white/[0.08] my-1 pt-1 flex items-center justify-between px-2 text-[11px] text-stone-400"
              onClick={(e) => e.stopPropagation()}
            >
              <span>Language</span>
              <LocaleControl />
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
