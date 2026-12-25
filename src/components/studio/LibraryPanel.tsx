"use client";

import { useLocale } from "@/components/LocaleProvider";

import { useMemo } from "react";
import { Boxes, GripVertical, Plus } from "lucide-react";
import { useStudio } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { filesFromList, flattenAllSafe, listDcFiles, parseDcSchema } from "@/lib/dc";
import { DC_DRAG_MIME } from "@/lib/dc/types";

export function LibraryPanel() {
  const { t } = useLocale();
  const files = useStudio((s) => s.project?.files);
  const placeDc = useStudio((s) => s.placeDc);

  const items = useMemo(() => {
    const map = filesFromList(files ?? []);
    return listDcFiles(map).map((path) => {
      const schema = parseDcSchema(map[path] ?? "");
      const flat = flattenAllSafe(path, map);
      const preview = schema.preview ?? { width: 320, height: 200 };
      return { path, schema, html: flat.html, preview, error: flat.error };
    });
  }, [files]);

  function startDrag(e: React.DragEvent, path: string) {
    e.dataTransfer.setData(DC_DRAG_MIME, path);
    e.dataTransfer.setData("text/plain", path);
    e.dataTransfer.effectAllowed = "copy";
  }

  return (
    <aside
      className="flex h-full w-[196px] shrink-0 flex-col border-r border-white/[0.08] bg-[#090a0d]"
      data-testid="library-panel"
    >
      <div className="flex items-center gap-2 border-b border-white/[0.08] px-3 py-2.5 bg-[#0c0d12]">
        <Boxes className="size-3.5 text-violet-400" />
        <div className="text-[11px] font-medium tracking-wide text-stone-300 uppercase">
          {t("Components")}
        </div>
        <span className="ml-auto font-mono text-[10px] text-stone-600">{items.length}</span>
      </div>
      <ScrollArea className="flex-1">
        <div className="space-y-3 p-2">
          {items.length === 0 && (
            <p className="px-1 text-[11px] leading-relaxed text-stone-500">
              No <span className="font-mono">.dc.html</span> files yet. Ask the agent to write one,
              or drop a component onto the canvas once it exists.
            </p>
          )}
          {items.map((item) => {
            const scale = Math.min(164 / item.preview.width, 88 / item.preview.height, 1);
            return (
              <div
                key={item.path}
                data-testid={`library-item-${item.schema.name}`}
                className="rounded-lg border border-white/8 bg-black/25 p-1.5"
              >
                <div className="mb-1 flex items-center gap-1 px-0.5">
                  <div
                    draggable
                    title="Drag onto the canvas"
                    className="cursor-grab rounded p-0.5 text-stone-600 hover:bg-white/8 hover:text-stone-300 active:cursor-grabbing"
                    onDragStart={(e) => startDrag(e, item.path)}
                  >
                    <GripVertical className="size-3" />
                  </div>
                  <div className="min-w-0 flex-1 truncate font-mono text-[10px] text-amber-100/90">
                    {item.schema.name}
                  </div>
                </div>
                <div className="relative h-[88px] overflow-hidden rounded-md bg-[#0c0a10] ring-1 ring-white/6">
                  {item.error ? (
                    <p className="p-2 text-[10px] text-red-300">{item.error}</p>
                  ) : (
                    <iframe
                      title={item.schema.name}
                      sandbox="allow-scripts"
                      srcDoc={item.html}
                      className="pointer-events-none origin-top-left border-0 bg-white"
                      style={{
                        width: item.preview.width,
                        height: item.preview.height,
                        transform: `scale(${scale})`,
                      }}
                    />
                  )}
                </div>
                <div className="mt-1.5 px-0.5">
                  <span className="mb-1 block truncate font-mono text-[9px] text-stone-600">
                    {item.path}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 w-full text-[11px]"
                    data-testid={`library-place-${item.schema.name}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      placeDc(item.path);
                    }}
                  >
                    <Plus className="size-3" />
                    {t("Place on canvas")}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </aside>
  );
}
