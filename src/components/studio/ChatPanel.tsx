"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Bot, Loader2, Sparkles, Square } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { withoutCode } from "@/lib/agent/context";
import { runTurn, stopTurn, useModelReady } from "@/lib/agent/run";
import { useStudio } from "@/lib/store";
import type { ChatMessage } from "@/lib/types";

const NONE: ChatMessage[] = [];
const QUICK = ["Add SaaS Hero", "Add Pricing Grid", "Mobile layout"];

export function ChatPanel() {
  const { t } = useLocale();
  const messages = useStudio((s) => s.project?.messages ?? NONE);
  const busy = useStudio((s) => s.busy);
  const model = useStudio((s) => s.settings.model);
  const selected = useStudio((s) => s.project?.artboards.find((b) => b.id === s.project?.selectedArtboardId)?.title);
  const ready = useModelReady();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  function send(raw: string) {
    if (!raw.trim() || busy) return;
    setText("");
    void runTurn(raw);
  }

  return (
    <aside
      className="flex h-full w-[360px] shrink-0 flex-col border-r border-white/[0.08] bg-[#090a0d] text-stone-100 font-sans"
      data-testid="chat-panel"
    >
      <div className="flex items-center gap-2 border-b border-white/[0.08] px-3.5 py-2.5 bg-[#0c0d12]">
        <Bot className="size-4 text-violet-400" />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-stone-100">{t("Chat")}</div>
          <div className="truncate text-[10px] text-stone-500 font-mono">{ready ? model : t("Offline draft model")}</div>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-3 p-3.5 select-text">
          {messages.length === 0 && (
            <div className="rounded-xl border border-white/[0.06] bg-stone-900/40 p-3.5 text-xs text-stone-400 leading-relaxed">
              <div className="font-medium text-stone-200 mb-1 flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-violet-400" />
                <span>Start with a request</span>
              </div>
              Describe a page, dashboard or component and it is drawn on the canvas. Select a board first to change that one.
            </div>
          )}
          {messages.map((m) => (
            <Message key={m.id} message={m} />
          ))}
          {busy && (
            <div className="flex items-center gap-2 rounded-lg bg-stone-900/50 p-2.5 text-xs text-violet-300 border border-violet-500/20">
              <Loader2 className="size-3.5 animate-spin text-violet-400" />
              <span>Working on the canvas…</span>
            </div>
          )}
          <div ref={end} />
        </div>
      </ScrollArea>

      <div className="px-3 pt-2 pb-1 flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-white/[0.04]">
        {QUICK.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => send(prompt)}
            disabled={busy}
            className="shrink-0 px-2 py-0.5 rounded text-[10px] bg-white/[0.04] hover:bg-white/[0.08] text-stone-400 hover:text-stone-200 border border-white/[0.06] transition-colors"
          >
            + {prompt}
          </button>
        ))}
      </div>

      <form
        className="border-t border-white/[0.08] p-3 bg-[#090a0d]"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <div className="rounded-xl border border-white/[0.08] bg-stone-900/60 p-2 focus-within:border-violet-500/50 transition-colors">
          <textarea
            data-testid="chat-input"
            aria-label={t("Chat")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Enter also confirms a Chinese or Japanese word being composed; that is not a send.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(text);
              }
            }}
            placeholder={t("Ask for a landing page, a deck, a variant…")}
            rows={3}
            className="w-full resize-none bg-transparent text-xs text-stone-100 outline-none placeholder:text-stone-500 leading-relaxed"
          />
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.04]">
            <span className="truncate text-[10px] text-stone-500">
              {selected && ready ? `Includes “${selected}”` : t("Enter to send")}
            </span>
            {busy ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="chat-stop"
                onClick={stopTurn}
                className="h-6 px-2.5 text-xs"
              >
                <Square className="size-3 mr-1" />
                Stop
              </Button>
            ) : (
              <Button
                type="submit"
                size="sm"
                disabled={!text.trim()}
                data-testid="chat-send"
                className="h-6 px-2.5 text-xs bg-violet-600 hover:bg-violet-500 text-white font-medium"
              >
                <ArrowUp className="size-3 mr-1" />
                {t("Send")}
              </Button>
            )}
          </div>
        </div>
      </form>
    </aside>
  );
}

const Message = memo(function Message({ message: m }: { message: ChatMessage }) {
  const user = m.role === "user";
  const body = useMemo(() => (user ? m.content : withoutCode(m.content)), [user, m.content]);
  if (!body) return null;
  return (
    <div className="space-y-1">
      <div
        className={
          user
            ? "ml-8 rounded-xl bg-violet-600/90 text-white px-3 py-2 text-xs leading-relaxed shadow-sm font-medium whitespace-pre-wrap break-words"
            : "mr-2 rounded-xl bg-stone-900/60 border border-white/[0.04] p-3 text-xs leading-relaxed text-stone-300 whitespace-pre-wrap break-words"
        }
        data-testid={`msg-${m.role}`}
      >
        {body}
      </div>
      {m.usage && (
        <div className="px-1 font-mono text-[10px] text-stone-600" title="Tokens the provider reported">
          {short(m.usage.input)} in{m.usage.cached ? ` (${short(m.usage.cached)} cached)` : ""} · {short(m.usage.output)} out
        </div>
      )}
    </div>
  );
});

const short = (n: number) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`);
