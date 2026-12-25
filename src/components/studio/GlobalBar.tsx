"use client";

import { useLocale } from "@/components/LocaleProvider";
import { useStudio } from "@/lib/store";
import { DEFAULT_CANVAS_PREFS } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Sun, Moon, Grid, Magnet, EyeOff } from "lucide-react";

export function GlobalBar() {
  const { t } = useLocale();
  const prefs = useStudio((s) => s.project?.canvasPrefs ?? DEFAULT_CANVAS_PREFS);
  const setCanvasPrefs = useStudio((s) => s.setCanvasPrefs);
  const artboardsCount = useStudio((s) => s.project?.artboards?.filter((b) => b.kind !== "note").length ?? 0);
  const presenting = useStudio((s) => Boolean(s.project?.presenting));
  if (presenting) return null;

  return (
    <div
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-white/[0.06] bg-[#090a0d] px-3.5 py-1 text-xs text-stone-300"
      data-testid="global-bar"
      role="toolbar"
      aria-label="Global canvas toggles"
    >
      <div className="flex items-center gap-3 flex-wrap">
        <span className="font-medium text-[11px] text-stone-400">
          Canvas:
        </span>

        {/* Theme Segment */}
        <div className="flex items-center rounded bg-stone-900 p-0.5 border border-white/[0.06]">
          <button
            type="button"
            data-testid="global-theme-dark"
            aria-pressed={prefs.theme === "dark"}
            className={cn(
              "flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
              prefs.theme === "dark"
                ? "bg-white/10 text-white shadow-xs"
                : "text-stone-400 hover:text-stone-200"
            )}
            onClick={() => setCanvasPrefs({ theme: "dark" })}
          >
            <Moon className="size-3" />
            {t("Dark")}
          </button>
          <button
            type="button"
            data-testid="global-theme-light"
            aria-pressed={prefs.theme === "light"}
            className={cn(
              "flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
              prefs.theme === "light"
                ? "bg-white/10 text-white shadow-xs"
                : "text-stone-400 hover:text-stone-200"
            )}
            onClick={() => setCanvasPrefs({ theme: "light" })}
          >
            <Sun className="size-3" />
            {t("Light")}
          </button>
        </div>

        {/* Density Selector */}
        <div className="flex items-center gap-1.5 text-stone-400 text-[11px]">
          <span>{t("Density")}</span>
          <select
            data-testid="global-density"
            className="rounded border border-white/[0.08] bg-stone-900 px-2 py-0.5 text-[11px] text-stone-200 focus:outline-none focus:border-white/20 cursor-pointer"
            value={prefs.density}
            onChange={(e) =>
              setCanvasPrefs({
                density: e.target.value as "compact" | "comfortable" | "spacious",
              })
            }
          >
            <option value="compact">{t("Compact")}</option>
            <option value="comfortable">{t("Comfortable")}</option>
            <option value="spacious">{t("Spacious")}</option>
          </select>
        </div>

        {/* Toggles */}
        <label className="flex items-center gap-1.5 cursor-pointer text-stone-300 hover:text-white transition-colors text-[11px]">
          <input
            type="checkbox"
            data-testid="global-grid"
            checked={prefs.grid}
            onChange={(e) => setCanvasPrefs({ grid: e.target.checked })}
            className="rounded border-white/20 bg-stone-900 text-stone-200 size-3"
          />
          <span className="flex items-center gap-1">
            <Grid className="size-3 text-stone-400" />
            {t("Grid")}
          </span>
        </label>

        <label className="flex items-center gap-1.5 cursor-pointer text-stone-300 hover:text-white transition-colors text-[11px]">
          <input
            type="checkbox"
            data-testid="global-snap"
            checked={prefs.snap}
            onChange={(e) => setCanvasPrefs({ snap: e.target.checked })}
            className="rounded border-white/20 bg-stone-900 text-stone-200 size-3"
          />
          <span className="flex items-center gap-1">
            <Magnet className="size-3 text-stone-400" />
            {t("Snap")}
          </span>
        </label>

        <label className="flex items-center gap-1.5 cursor-pointer text-stone-300 hover:text-white transition-colors text-[11px]">
          <input
            type="checkbox"
            data-testid="global-reduce-motion"
            checked={prefs.reduceMotion}
            onChange={(e) => setCanvasPrefs({ reduceMotion: e.target.checked })}
            className="rounded border-white/20 bg-stone-900 text-stone-200 size-3"
          />
          <span className="flex items-center gap-1">
            <EyeOff className="size-3 text-stone-400" />
            {t("Reduce motion")}
          </span>
        </label>
      </div>

      <div className="hidden sm:flex items-center gap-2 text-[11px] text-stone-500">
        <span>{artboardsCount} {artboardsCount === 1 ? "Artboard" : "Artboards"}</span>
      </div>
    </div>
  );
}
