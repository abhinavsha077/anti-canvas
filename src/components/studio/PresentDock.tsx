"use client";

import { Button } from "@/components/ui/button";
import { TweakControls } from "./TweakControls";
import { useStudio } from "@/lib/store";
import { linkedBoardCount } from "@/lib/theme";
import { Sparkles, Undo2, Redo2, Columns, Check, X } from "lucide-react";
import { cn } from "@/lib/cn";

export function PresentDock() {
  const project = useStudio((s) => s.project);
  const undoTweaks = useStudio((s) => s.undoTweaks);
  const redoTweaks = useStudio((s) => s.redoTweaks);
  const approveLook = useStudio((s) => s.approveLook);
  const saveVariant = useStudio((s) => s.saveVariant);
  const setCompare = useStudio((s) => s.setCompare);
  const setPresenting = useStudio((s) => s.setPresenting);
  const generateKnobs = useStudio((s) => s.generateKnobs);
  const moveSharedSection = useStudio((s) => s.moveSharedSection);
  const setTweaks = useStudio((s) => s.setTweaks);
  const unlinkTweak = useStudio((s) => s.unlinkTweak);
  const pushOverride = useStudio((s) => s.pushOverride);

  if (!project?.presenting) return null;
  const board =
    project.artboards.find((b) => b.id === project.selectedArtboardId) ??
    project.artboards.find((b) => b.page);
  if (!board) return null;
  const comparing = Boolean(project.compareVariantId);
  const before = board.variants?.find((v) => v.label === "Before") ?? board.variants?.[0];
  const linked = linkedBoardCount(project, "look");
  const lookUnlinked = (board.unlinked ?? []).includes("look");
  const pricingOrder = project.sections?.pricing?.order ?? 2;
  const pricingLayout = project.sections?.pricing?.layout ?? "split";

  return (
    <div
      className="absolute inset-x-0 bottom-5 z-40 flex justify-center px-4 pointer-events-none"
      data-testid="present-dock"
    >
      <div className="pointer-events-auto flex max-w-[min(1240px,100%)] flex-wrap items-center gap-3 rounded-2xl border border-white/15 bg-[#101217]/90 px-4 py-2.5 shadow-[0_24px_60px_rgba(0,0,0,0.65),0_0_24px_rgba(139,92,246,0.12)] backdrop-blur-2xl transition-all">
        {/* Generative Tweak Knobs Container */}
        <div className="flex items-center gap-3">
          <TweakControls board={board} compact />
        </div>

        {/* Action Controls Cluster */}
        <div className="flex flex-wrap items-center gap-1.5 border-l border-white/10 pl-3">
          <Button
            size="sm"
            variant="secondary"
            data-testid="generate-knobs"
            onClick={() => generateKnobs(board.id)}
            className="h-7 text-xs bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 border border-violet-500/30 font-medium"
          >
            <Sparkles className="size-3 mr-1 text-violet-400" />
            Generate knobs
          </Button>

          <Button
            size="sm"
            variant={pricingOrder < 2 ? "secondary" : "ghost"}
            data-testid="section-pricing-up"
            data-order={String(pricingOrder)}
            onClick={() => moveSharedSection(board.id, "pricing")}
            className="h-7 text-xs"
          >
            Pricing up
          </Button>

          <Button
            size="sm"
            variant={pricingLayout === "stack" ? "secondary" : "ghost"}
            data-testid="section-pricing-stack"
            data-layout={pricingLayout}
            onClick={() =>
              setTweaks(board.id, { ...board.tweaks, "sec:pricing:layout": pricingLayout === "stack" ? "split" : "stack" })
            }
            className="h-7 text-xs"
          >
            Pricing stack
          </Button>

          <Button
            size="sm"
            variant={lookUnlinked ? "secondary" : "ghost"}
            data-testid="present-unlink-look"
            data-unlinked={lookUnlinked ? "true" : "false"}
            onClick={() => (lookUnlinked ? pushOverride(board.id, "look") : unlinkTweak(board.id, "look"))}
            className="h-7 text-xs"
          >
            {lookUnlinked ? `${board.title} kept separate` : `Unlink ${board.title}`}
          </Button>

          <div className="h-4 w-px bg-white/10 mx-0.5" />

          <Button
            size="sm"
            variant="ghost"
            data-testid="tweak-undo"
            disabled={(project.themeUndo ?? []).length === 0 && (board.tweakUndo ?? []).length === 0}
            onClick={() => undoTweaks(board.id)}
            className="h-7 px-2 text-xs"
            title="Undo Tweak"
          >
            <Undo2 className="size-3.5" />
            <span className="sr-only sm:not-sr-only sm:ml-1">Undo</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            data-testid="tweak-redo"
            disabled={(project.themeRedo ?? []).length === 0 && (board.tweakRedo ?? []).length === 0}
            onClick={() => redoTweaks(board.id)}
            className="h-7 px-2 text-xs"
            title="Redo Tweak"
          >
            <Redo2 className="size-3.5" />
            <span className="sr-only sm:not-sr-only sm:ml-1">Redo</span>
          </Button>

          <Button
            size="sm"
            variant={comparing ? "secondary" : "ghost"}
            data-testid="compare-look"
            data-active={comparing ? "true" : "false"}
            onClick={() => setCompare(comparing ? null : (before?.id ?? null))}
            className={cn(
              "h-7 text-xs font-medium",
              comparing ? "bg-white/20 text-white" : "text-stone-300 hover:text-white"
            )}
          >
            <Columns className="size-3 mr-1" />
            Compare
          </Button>

          <Button
            size="sm"
            variant="ghost"
            data-testid="save-look"
            onClick={() => saveVariant(board.id, "Look")}
            className="h-7 text-xs"
          >
            Save look
          </Button>

          <Button
            size="sm"
            variant="default"
            data-testid="approve-look"
            onClick={() => approveLook(board.id)}
            className="h-7 text-xs font-medium bg-emerald-500 hover:bg-emerald-600 text-stone-950 shadow-sm"
          >
            <Check className="size-3 mr-1 stroke-[3]" />
            Approved
          </Button>

          {board.approvedVariantId && (
            <span
              data-testid="look-approved"
              className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 border border-emerald-500/30"
            >
              Approved
            </span>
          )}

          {linked > 1 && (
            <span data-testid="linked-count" className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] text-amber-200 border border-amber-400/20 font-mono">
              linked in {linked} boards
            </span>
          )}

          <div className="h-4 w-px bg-white/10 mx-0.5" />

          <Button
            size="sm"
            variant="ghost"
            data-testid="exit-present"
            onClick={() => setPresenting(false)}
            className="h-7 px-2.5 text-xs text-stone-400 hover:text-white hover:bg-white/10"
          >
            <X className="size-3.5 mr-1" />
            <span>Exit</span>
            <kbd className="ml-1 text-[9px] font-mono text-stone-500 bg-black/40 px-1 rounded">Esc</kbd>
          </Button>
        </div>
      </div>
    </div>
  );
}
