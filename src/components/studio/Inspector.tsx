"use client";

import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { postToBoard } from "@/lib/frames";
import type { ElementPatch } from "@/lib/source-edit";
import { useStudio } from "@/lib/store";

const FIELDS = [
  ["color", "Text color"],
  ["backgroundColor", "Background"],
  ["fontSize", "Font size"],
  ["fontWeight", "Font weight"],
  ["padding", "Padding"],
  ["borderRadius", "Corner radius"],
] as const;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const plainText = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";

/** Properties of the clicked element. Typing previews in the frame; Enter or leaving the field saves to the source. */
export function Inspector() {
  const el = useStudio(
    useShallow((s) => {
      const p = s.project;
      return {
        boardId: p?.selectedArtboardId ?? null,
        selector: p?.selectedSelector ?? null,
        tag: p?.selectedTag ?? "",
        path: p?.selectedPath ?? null,
        html: p?.selectedHtml ?? "",
        styles: p?.selectedStyles ?? null,
      };
    }),
  );
  const editElement = useStudio((s) => s.editElement);
  const applySelection = useStudio((s) => s.applySelection);
  const [problem, setProblem] = useState<string | null>(null);

  const { boardId, selector, path } = el;
  if (!boardId || !selector || !path) {
    return <p className="text-xs leading-relaxed text-stone-500">Click an element in Edit or Inspect mode.</p>;
  }

  function save(patch: ElementPatch) {
    const ok = editElement(boardId!, { path: path!, tag: el.tag, selector: selector!, before: el.html }, patch);
    setProblem(ok ? null : `${selector}: this part is produced by the page's code. Change it in Code view.`);
    if (!ok) return;
    const html = patch.html ?? el.html;
    applySelection(boardId!, {
      selector: selector!,
      path: path!,
      tag: el.tag,
      html,
      text: plainText(html),
      styles: { ...el.styles, ...patch.styles },
    });
  }

  // A new selection starts every field afresh.
  const key = `${boardId}:${path.join(".")}:`;
  return (
    <>
      <div>
        <Label>Selector</Label>
        <div className="mt-1 break-all font-mono text-xs text-amber-200/90">{selector}</div>
      </div>
      {/<\w/.test(el.html) ? (
        <p className="text-[11px] leading-relaxed text-stone-500">
          This element contains others. Click the text itself to change its wording.
        </p>
      ) : (
        <Field
          key={`${key}text`}
          label="Text"
          value={plainText(el.html)}
          multiline
          onPreview={(text) => postToBoard(boardId, { type: "edit-text", selector, text })}
          onSave={(text) => save({ html: escapeHtml(text) })}
        />
      )}
      {el.styles &&
        FIELDS.map(([name, label]) => (
          <Field
            key={`${key}${name}`}
            label={label}
            value={el.styles?.[name] ?? ""}
            onPreview={(v) => postToBoard(boardId, { type: "edit-style", selector, styles: { [name]: v } })}
            onSave={(v) => save({ styles: { [name]: v } })}
          />
        ))}
      {problem?.startsWith(selector) && (
        <p className="text-[11px] leading-relaxed text-red-300" role="alert">
          {problem.slice(selector.length + 2)}
        </p>
      )}
    </>
  );
}

function Field({
  label,
  value,
  multiline,
  onPreview,
  onSave,
}: {
  label: string;
  value: string;
  multiline?: boolean;
  onPreview: (v: string) => void;
  onSave: (v: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const finish = () => {
    if (draft !== null && draft !== value) onSave(draft);
    setDraft(null);
  };
  const props = {
    "aria-label": label,
    value: draft ?? value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft(e.target.value);
      onPreview(e.target.value);
    },
    onBlur: finish,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        onPreview(value);
        setDraft(null);
      } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault();
        finish();
      }
    },
  };
  return (
    <div>
      <Label>{label}</Label>
      {multiline ? (
        <Textarea rows={3} data-testid="inspect-text" {...props} />
      ) : (
        <Input data-testid={`inspect-${label.toLowerCase().replace(/ /g, "-")}`} {...props} />
      )}
    </div>
  );
}
