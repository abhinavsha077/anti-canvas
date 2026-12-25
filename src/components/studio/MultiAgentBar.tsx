"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronDown, Copy, Plug } from "lucide-react";
import { cn } from "@/lib/cn";
import { followAgent, pickColor, useCrew } from "@/lib/agent/crew";
import { useLive } from "@/lib/agent/live";
import { DOING } from "./AgentCursors";

/** Outside agents working on this canvas through MCP, and what they did. All of it is reported by the hub. */
export function MultiAgentBar() {
  const online = useLive((s) => s.online);
  const agents = useLive((s) => s.agents);
  const activity = useLive((s) => s.activity);
  const crew = useCrew((s) => s.members);
  const follow = useCrew((s) => s.follow);
  // The studio's own chat and REST callers draw too, but do not connect.
  const all = [...agents, ...crew.filter((m) => !agents.some((a) => a.id === m.id))];
  const [open, setOpen] = useState<"activity" | "connect" | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !bar.current?.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggle = (what: "activity" | "connect") => () => setOpen(open === what ? null : what);
  const button =
    "flex items-center gap-1 text-[11px] text-stone-400 hover:text-stone-200 transition-colors px-2 py-0.5 rounded hover:bg-white/[0.04]";

  return (
    <div
      ref={bar}
      data-testid="agent-bar"
      className="relative border-b border-white/[0.06] bg-[#07080b] px-3.5 py-1 flex items-center justify-between text-xs select-none"
    >
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
        <span className="text-[11px] font-medium text-stone-400 flex items-center gap-1.5 shrink-0 mr-1">
          <Bot className="h-3 w-3 text-violet-400" />
          <span>Agents:</span>
        </span>
        {all.map((a) => {
          const m = crew.find((c) => c.id === a.id);
          const color = m?.color ?? pickColor(a, []);
          return (
            <button
              key={a.id}
              type="button"
              disabled={!m}
              aria-pressed={follow === a.id}
              data-testid="agent-chip"
              title={!m ? `${a.name} is connected` : follow === a.id ? "Stop following" : `Follow ${a.name}: the view goes where it works`}
              className="inline-flex shrink-0 items-center gap-1.5 px-2 py-0.5 rounded-md bg-stone-900/90 border border-white/[0.06] text-[11px] font-medium text-stone-200 enabled:hover:border-white/20 aria-pressed:border-(--by) aria-pressed:bg-white/10"
              style={{ "--by": color } as React.CSSProperties}
              onClick={() => followAgent(follow === a.id ? null : a.id)}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: color }} />
              {a.name}
              {m?.busy && m.act && <span className="font-normal text-stone-400">{DOING[m.act.verb]}</span>}
              {follow === a.id && <span className="font-normal text-stone-400">· following</span>}
            </button>
          );
        })}
        {all.length === 0 && (
          <span className="text-[11px] text-stone-500">{online ? "none connected" : "offline, reconnecting…"}</span>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0 ml-2">
        <button
          type="button"
          className={button}
          aria-expanded={open === "connect"}
          data-testid="connect-agent"
          onClick={toggle("connect")}
        >
          <Plug className="h-3 w-3" />
          <span>Connect an agent</span>
        </button>
        <button
          type="button"
          className={button}
          aria-expanded={open === "activity"}
          data-testid="agent-activity"
          onClick={toggle("activity")}
        >
          <span>Activity</span>
          <ChevronDown className={cn("h-3 w-3 transition-transform", open === "activity" && "rotate-180")} />
        </button>
      </div>

      {open === "activity" && (
        <div className="absolute right-3 top-8 w-80 rounded-lg bg-[#18191d] border border-white/10 shadow-xl p-3 z-50 text-xs">
          <div className="pb-2 mb-2 border-b border-white/[0.08] text-[11px] font-medium text-stone-200">
            What agents did
          </div>
          {activity.length === 0 && <p className="text-[11px] text-stone-500">Nothing yet.</p>}
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {activity.map((e) => (
              <div key={`${e.at}-${e.text}`} className="text-[11px] pb-1.5 border-b border-white/[0.04] last:border-0">
                <div className="flex items-center justify-between text-[10px] text-stone-500 mb-0.5">
                  <span className="text-stone-300 font-medium">{e.agent}</span>
                  <span>{new Date(e.at).toLocaleTimeString()}</span>
                </div>
                <p className="text-stone-400 leading-tight">{e.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      {open === "connect" && <Connect />}
    </div>
  );
}

function Connect() {
  const url = `${window.location.origin}/api/mcp`;
  return (
    <div className="absolute right-3 top-8 w-[26rem] max-w-[calc(100vw-1.5rem)] rounded-lg bg-[#18191d] border border-white/10 shadow-xl p-3 z-50 text-xs space-y-3">
      <p className="text-[11px] leading-relaxed text-stone-400">
        Any agent that speaks MCP can read and edit this canvas while you watch. Keep the studio running, then add it
        once:
      </p>
      <Snippet label="Claude Code (terminal)" text={`claude mcp add --transport http anti-canvas ${url}`} />
      <Snippet label="Codex (~/.codex/config.toml)" text={`[mcp_servers.anti-canvas]\nurl = "${url}"`} />
      <Snippet label="Gemini CLI (terminal)" text={`gemini mcp add --scope user --transport http anti-canvas ${url}`} />
      <Snippet
        label="Antigravity (mcp_config.json)"
        text={`{ "mcpServers": { "anti-canvas": { "serverUrl": "${url}" } } }`}
      />
      <Snippet
        label="OpenCode (opencode.json)"
        text={`{ "mcp": { "anti-canvas": { "type": "remote", "url": "${url}" } } }`}
      />
      <Snippet label="Any other MCP client" text={url} />
    </div>
  );
}

function Snippet({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[10px] text-stone-400">
        <span>{label}</span>
        <button
          type="button"
          className="flex items-center gap-1 hover:text-white"
          onClick={() => {
            void navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="m-0 whitespace-pre-wrap break-all rounded bg-black/40 px-2 py-1.5 font-mono text-[11px] text-stone-200 select-text">
        {text}
      </pre>
    </div>
  );
}
