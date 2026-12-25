/** True when the key press belongs to a field the user is writing in. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el?.isContentEditable || el?.closest?.("input, textarea, select, [contenteditable='true']"));
}
