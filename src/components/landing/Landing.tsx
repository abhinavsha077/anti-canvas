"use client";

import { LocaleControl, useLocale } from "@/components/LocaleProvider";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  Sparkles,
  Sliders,
  Maximize2,
  Bot,
  Shield,
  LayoutGrid,
  FileCode,
  Box
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { createBlankProject, createDemoProject } from "@/lib/demo";
import { localizeDemoProject } from "@/lib/demo-locale";
import { listProjectMeta, loadProject, saveProject } from "@/lib/storage";

export function Landing() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [projects] = useState(() =>
    typeof window === "undefined" ? [] : listProjectMeta()
  );

  async function openDemo() {
    // The demo is a normal canvas: once someone has edited it, open theirs.
    const saved = await loadProject("demo").catch(() => "unknown");
    if (!saved) await saveProject(localizeDemoProject(createDemoProject("demo"), locale));
    router.push("/studio/demo");
  }

  async function openBlank() {
    const p = createBlankProject("Untitled canvas");
    await saveProject(p);
    router.push(`/studio/${p.id}`);
  }

  return (
    <div className="min-h-dvh bg-[#08090c] text-stone-100 selection:bg-violet-500/30 font-sans relative overflow-x-hidden">
      {/* Ambient background glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[500px] bg-gradient-to-b from-violet-600/10 via-indigo-600/5 to-transparent blur-3xl pointer-events-none -z-10" />

      {/* Top Header */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 text-xs font-mono font-bold text-white shadow-md shadow-violet-500/20">
            AC
          </div>
          <span className="font-semibold text-sm tracking-tight text-white">
            Anti-Canvas
          </span>
          <Badge className="bg-white/[0.06] text-stone-400 border-white/[0.08] text-[10px] font-mono">
            v0.1
          </Badge>
        </div>

        <nav className="flex items-center gap-5 text-xs text-stone-400">
          <LocaleControl />
          <Link href="/studio/phonelock" className="hover:text-stone-200 transition-colors">
            PhoneLock Demo
          </Link>
          <a href="#features" className="hover:text-stone-200 transition-colors">
            {t("How it works")}
          </a>
          <Button
            size="sm"
            onClick={() => void openDemo()}
            className="h-7 text-xs bg-white text-stone-900 hover:bg-stone-200 font-medium"
          >
            Open Studio
          </Button>
        </nav>
      </header>

      {/* Hero Section */}
      <main className="mx-auto max-w-6xl px-6 pb-24 pt-12">
        <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] py-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/25 bg-violet-500/10 px-3 py-1 text-xs text-violet-300 mb-6">
              <Sparkles className="size-3 text-violet-400" />
              <span>One canvas for you and every coding agent</span>
            </div>

            <h1 className="text-4xl md:text-5xl lg:text-6xl font-semibold tracking-tight text-white leading-[1.1]">
              {t("Chat on the left. Infinite canvas on the right.")}
            </h1>

            <p className="mt-5 text-base md:text-lg leading-relaxed text-stone-400 max-w-xl">
              An open-source canvas that runs on your machine. Ask for a page and edit it by hand, in code, or by
              selecting the lines to change. Claude Code, Codex, Antigravity and any other MCP client can work on the
              same boards while you watch.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/studio/phonelock">
                <Button size="lg" className="h-11 px-5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-xl shadow-indigo-600/25 border border-white/10 font-medium">
                  <Shield className="size-4 mr-2" />
                  <span>Open Phone Lock (Arc Secure)</span>
                  <ArrowRight className="size-4 ml-1.5" />
                </Button>
              </Link>
              <Button
                size="lg"
                variant="outline"
                onClick={() => void openDemo()}
                data-testid="open-demo"
                className="h-11 px-5 border-white/[0.12] bg-white/[0.04] text-stone-200 hover:bg-white/[0.08] hover:text-white"
              >
                {t("Open the Northbound demo")}
              </Button>
              <Button
                size="lg"
                variant="ghost"
                onClick={() => void openBlank()}
                data-testid="new-canvas"
                className="h-11 px-4 text-stone-400 hover:text-white hover:bg-white/[0.04]"
              >
                {t("New blank canvas")}
              </Button>
            </div>

            {/* Agent Integration Badges */}
            <div className="mt-8 pt-6 border-t border-white/[0.06] flex items-center gap-3 text-xs text-stone-500">
              <Bot className="size-4 text-stone-400" />
              <span>Works with:</span>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-400 border border-emerald-500/20">
                  <span className="size-1.5 rounded-full bg-emerald-400" /> Google Antigravity
                </span>
                <span className="inline-flex items-center gap-1.5 rounded bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300 border border-indigo-500/20">
                  <span className="size-1.5 rounded-full bg-indigo-400" /> Claude Code
                </span>
                <span className="inline-flex items-center gap-1.5 rounded bg-purple-500/10 px-2 py-0.5 text-[11px] font-medium text-purple-300 border border-purple-500/20">
                  <span className="size-1.5 rounded-full bg-purple-400" /> OpenAI Codex
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Workspace Preview Mockup */}
          <div className="relative group">
            <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-violet-600/30 to-indigo-600/30 blur-xl opacity-60 group-hover:opacity-100 transition duration-500" />
            <div className="relative rounded-2xl border border-white/10 bg-[#0f1015] p-3 shadow-2xl overflow-hidden">
              {/* Window Header */}
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.06] px-1">
                <div className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-red-500/80" />
                  <span className="size-2.5 rounded-full bg-yellow-500/80" />
                  <span className="size-2.5 rounded-full bg-emerald-500/80" />
                  <span className="ml-2 text-[11px] font-mono text-stone-400">anti-canvas / workspace</span>
                </div>
                <div className="flex items-center gap-1 rounded bg-black/40 px-2 py-0.5 text-[10px] text-stone-400 font-mono">
                  <span>Visual</span>
                  <span className="text-white font-medium">Split</span>
                  <span>Code</span>
                </div>
              </div>

              {/* Workspace Layout Preview */}
              <div className="grid grid-cols-[130px_1fr] gap-2.5 h-64 bg-[#090a0d] rounded-xl p-2.5 border border-white/[0.04]">
                {/* Left Mini Chat */}
                <div className="flex flex-col justify-between bg-stone-900/60 rounded-lg p-2 border border-white/[0.04] text-[10px]">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1 text-emerald-400 font-medium">
                      <span className="size-1.5 rounded-full bg-emerald-400" /> Antigravity
                    </div>
                    <div className="p-1.5 rounded bg-black/40 text-stone-400 leading-tight">
                      Generating responsive artboards for SaaS analytics...
                    </div>
                  </div>
                  <div className="h-5 rounded bg-white/[0.06] border border-white/[0.06] flex items-center px-1.5 text-stone-500">
                    Ask agent...
                  </div>
                </div>

                {/* Center Canvas with Artboards */}
                <div className="relative bg-[#060709] rounded-lg p-2 border border-white/[0.04] overflow-hidden flex items-center justify-around canvas-dot-grid-dense">
                  {/* Mobile Frame */}
                  <div className="w-16 h-40 rounded-lg bg-stone-900/90 border border-white/20 shadow-lg p-1 flex flex-col justify-between">
                    <div className="h-1.5 w-6 rounded-full bg-white/20 mx-auto" />
                    <div className="space-y-1 my-auto">
                      <div className="h-3 rounded bg-violet-500/30 w-full" />
                      <div className="h-8 rounded bg-white/5 w-full" />
                    </div>
                    <div className="h-1 rounded bg-white/20 w-8 mx-auto" />
                  </div>

                  {/* Tablet Frame */}
                  <div className="w-28 h-44 rounded-lg bg-stone-900/90 border border-white/20 shadow-lg p-1.5 flex flex-col justify-between hidden sm:flex">
                    <div className="flex items-center justify-between border-b border-white/10 pb-1">
                      <div className="h-2 w-8 rounded bg-white/20" />
                      <div className="h-2 w-4 rounded bg-indigo-500/40" />
                    </div>
                    <div className="grid grid-cols-2 gap-1 my-auto">
                      <div className="h-12 rounded bg-white/5" />
                      <div className="h-12 rounded bg-white/5" />
                    </div>
                    <div className="h-1.5 w-12 rounded bg-white/20 mx-auto" />
                  </div>

                  {/* Desktop Frame */}
                  <div className="w-36 h-44 rounded-lg bg-stone-900/90 border border-white/20 shadow-lg p-1.5 flex flex-col justify-between">
                    <div className="flex items-center justify-between border-b border-white/10 pb-1">
                      <div className="h-2 w-12 rounded bg-white/20" />
                      <div className="h-2 w-6 rounded bg-emerald-500/40" />
                    </div>
                    <div className="h-20 rounded bg-white/5 p-1">
                      <div className="h-2 w-16 rounded bg-violet-400/30 mb-1" />
                      <div className="h-10 rounded bg-gradient-to-t from-violet-500/20 to-transparent" />
                    </div>
                    <div className="h-1.5 w-16 rounded bg-white/20 mx-auto" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Bento Grid */}
        <section id="features" className="mt-16 pt-12 border-t border-white/[0.06]">
          <div className="mb-8">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              What it does
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Your canvases stay in this browser. Bring your own model key, or none and use your agent.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                icon: LayoutGrid,
                title: "Infinite canvas",
                desc: "HTML, React, SVG, Markdown and Mermaid boards side by side at real sizes. Each one runs in its own sandbox."
              },
              {
                icon: FileCode,
                title: "Edit the code, not the whole page",
                desc: "Select lines and ask for a change. Agents send small find-and-replace edits, so replies are quick and use few tokens."
              },
              {
                icon: Sliders,
                title: "Knobs for each design",
                desc: "Sliders and switches that change layout, copy and colour live, without asking a model again."
              },
              {
                icon: Box,
                title: "Reusable components",
                desc: "Components with typed props you can place, compose and restyle, plus React and Tailwind blocks to start from."
              },
              {
                icon: Bot,
                title: "Any agent, live",
                desc: "One MCP address. Agents read, edit and take screenshots of boards, and their changes appear as they are made."
              },
              {
                icon: Maximize2,
                title: "Present and export",
                desc: "A clean review view with before and after comparison. Export HTML, PNG, PDF, PPTX or ZIP, or share a read-only link."
              }
            ].map((feature, i) => (
              <div
                key={i}
                className="rounded-xl border border-white/[0.06] bg-[#0d0e12] p-5 hover:border-white/15 transition-all"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-white mb-3">
                  <feature.icon className="size-4 text-violet-400" />
                </div>
                <h3 className="font-medium text-sm text-stone-100">{feature.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-400">{feature.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Recent Canvases Hub */}
        {projects.length > 0 && (
          <section className="mt-16 pt-12 border-t border-white/[0.06]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold tracking-tight text-white">
                {t("Recent canvases")}
              </h2>
              <span className="text-xs text-stone-500 font-mono">{projects.length} saved</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((p) => (
                <Link
                  key={p.id}
                  href={`/studio/${p.id}`}
                  className="group rounded-xl border border-white/[0.06] bg-[#0d0e12] p-4 hover:border-violet-500/40 hover:bg-[#121319] transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-stone-400 mb-2">
                      <span className="font-mono text-[10px] text-stone-500">ID: {p.id}</span>
                    </div>
                    <h3 className="font-medium text-sm text-white group-hover:text-violet-300 transition-colors">
                      {p.name}
                    </h3>
                  </div>
                  <div className="mt-4 pt-3 border-t border-white/[0.04] flex items-center justify-between text-xs text-stone-500">
                    <span>{new Date(p.updatedAt).toLocaleDateString()}</span>
                    <span className="text-stone-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                      Open <ArrowRight className="size-3" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
