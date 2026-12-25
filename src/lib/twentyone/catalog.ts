import type { TweakSchema } from "@/lib/types";

export interface ComponentPreset {
  id: string;
  name: string;
  category: "hero" | "pricing" | "dashboard" | "bento" | "features" | "navbar";
  description: string;
  code: string;
  tweaks: TweakSchema;
}

export const TWENTYONE_COMPONENTS: ComponentPreset[] = [
  {
    id: "saas-hero-glow",
    name: "Modern SaaS Hero with Aurora Glow",
    category: "hero",
    description: "High-conversion SaaS hero section with gradient badge, glowing ambient backdrop, and dual CTA buttons.",
    code: `import React, { useState } from 'react';

export default function SaasHero({ title = "Accelerate Your Engineering Velocity", subtitle = "Anti-Canvas merges visual design studio, code co-editing, and multi-agent workflows into one unified workspace.", badgeText = "v1.0 Ready • Open Source", primaryCta = "Get Started Free", showSecondary = true }) {
  return (
    <div className="relative min-h-[540px] w-full overflow-hidden bg-slate-950 px-8 py-20 text-white font-sans flex flex-col items-center justify-center text-center">
      {/* Background radial glow */}
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[700px] h-[380px] bg-indigo-600/25 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute top-20 right-10 w-[300px] h-[200px] bg-purple-600/20 blur-[100px] rounded-full pointer-events-none" />
      
      {/* Badge */}
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 text-xs font-medium mb-6 backdrop-blur-sm shadow-sm">
        <span className="flex h-2 w-2 rounded-full bg-indigo-400 animate-pulse" />
        {badgeText}
      </div>

      {/* Main Heading */}
      <h1 className="max-w-4xl text-4xl sm:text-6xl font-extrabold tracking-tight text-white mb-6 leading-tight">
        {title.split(" ").slice(0, 3).join(" ")}{" "}
        <span className="bg-gradient-to-r from-indigo-400 via-purple-300 to-pink-400 bg-clip-text text-transparent">
          {title.split(" ").slice(3).join(" ")}
        </span>
      </h1>

      {/* Subtitle */}
      <p className="max-w-2xl text-lg text-slate-400 mb-10 leading-relaxed font-normal">
        {subtitle}
      </p>

      {/* CTAs */}
      <div className="flex flex-wrap items-center justify-center gap-4">
        <button className="px-6 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-lg shadow-indigo-600/25 transition-all hover:scale-105 active:scale-95 text-sm">
          {primaryCta}
        </button>
        {showSecondary && (
          <button className="px-6 py-3 rounded-lg border border-slate-800 hover:border-slate-700 bg-slate-900/60 hover:bg-slate-900 text-slate-300 font-semibold transition-all text-sm backdrop-blur-sm">
            Read Architecture
          </button>
        )}
      </div>
    </div>
  );
}
`,
    tweaks: {
      title: { type: "text", value: "Accelerate Your Engineering Velocity", label: "Heading Text" },
      badgeText: { type: "text", value: "v1.0 Ready • Open Source", label: "Badge Label" },
      primaryCta: { type: "text", value: "Get Started Free", label: "Button Label" },
      showSecondary: { type: "boolean", value: true, label: "Show Secondary CTA" }
    }
  },
  {
    id: "bento-grid-features",
    name: "Interactive Bento Grid Showcases",
    category: "bento",
    description: "Bento box architecture grid highlighting multi-agent orchestration, selective diffing, and live preview.",
    code: `import React from 'react';

export default function BentoGrid({ cardRadius = 16, accent = "#6366f1" }) {
  const cards = [
    {
      title: "Multi-Agent MCP Bridge",
      desc: "Connects Google Antigravity, Claude Code, and Codex CLI to a single living canvas.",
      span: "col-span-12 md:col-span-8",
      tag: "Interoperability"
    },
    {
      title: "Living Code Diffs",
      desc: "Selective line-level updates. No full document regeneration.",
      span: "col-span-12 md:col-span-4",
      tag: "OpenAI Canvas"
    },
    {
      title: "Generative Knobs",
      desc: "Tweak props and CSS parameters in real-time with 0 latency.",
      span: "col-span-12 md:col-span-4",
      tag: "Claude Design"
    },
    {
      title: "21st Component Engine",
      desc: "Ready-made React and Tailwind blocks to place and change.",
      span: "col-span-12 md:col-span-8",
      tag: "Design System"
    }
  ];

  return (
    <div className="w-full bg-slate-950 p-8 text-white font-sans">
      <div className="max-w-5xl mx-auto">
        <div className="text-center mb-10">
          <h2 className="text-3xl font-bold mb-3 tracking-tight">Engineered for Autonomous Design</h2>
          <p className="text-slate-400 text-sm">Every capability needed to turn agent prompts into production interfaces.</p>
        </div>
        <div className="grid grid-cols-12 gap-4">
          {cards.map((c, i) => (
            <div 
              key={i} 
              style={{ borderRadius: cardRadius }}
              className={\`\${c.span} p-6 bg-slate-900/50 border border-slate-800/80 hover:border-indigo-500/40 transition-all flex flex-col justify-between group\`}
            >
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-indigo-400 mb-2 block">{c.tag}</span>
                <h3 className="text-xl font-bold text-slate-100 mb-2">{c.title}</h3>
                <p className="text-slate-400 text-sm leading-relaxed">{c.desc}</p>
              </div>
              <div className="mt-6 flex items-center gap-2 text-xs text-indigo-400 font-medium group-hover:translate-x-1 transition-transform">
                Explore feature →
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
`,
    tweaks: {
      cardRadius: { type: "range", value: 16, min: 4, max: 32, step: 2, unit: "px", label: "Corner Radius" },
      accent: { type: "color", value: "#6366f1", label: "Accent Color" }
    }
  },
  {
    id: "pricing-tier-matrix",
    name: "Tiered SaaS Pricing Matrix",
    category: "pricing",
    description: "Three-tier pricing table with highlighted popular plan, monthly/annual toggle, and feature checklists.",
    code: `import React, { useState } from 'react';

export default function PricingMatrix({ currency = "$", popularPlan = "Pro Team", annualDiscount = 20 }) {
  const [annual, setAnnual] = useState(true);

  const plans = [
    { name: "Hobbyist", price: annual ? 0 : 0, desc: "For solo developers prototyping visual canvases.", features: ["1 Active Canvas", "Local Models", "Community Discord", "Basic Export"] },
    { name: "Pro Team", price: annual ? 29 : 39, desc: "For teams connecting Antigravity, Claude, & Codex.", features: ["Unlimited Artboards", "Full MCP Server Bridge", "21st.dev Component Access", "Selective Diffing Engine", "Direct Figma Token Sync"] },
    { name: "Enterprise", price: annual ? 99 : 129, desc: "For organizations requiring custom LLM gateways.", features: ["Custom VPC Sandboxing", "SSO & Audit Logs", "Custom Component Registries", "24/7 SLA Support"] }
  ];

  return (
    <div className="w-full bg-slate-950 p-8 text-white font-sans flex flex-col items-center">
      <div className="max-w-5xl w-full">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-extrabold tracking-tight mb-3">Transparent, Predictable Pricing</h2>
          <p className="text-slate-400 text-sm mb-6">Choose the workspace configuration that fits your multi-agent development flow.</p>
          
          {/* Toggle */}
          <div className="inline-flex items-center gap-3 bg-slate-900 border border-slate-800 p-1 rounded-full text-xs font-medium">
            <button 
              onClick={() => setAnnual(false)} 
              className={\`px-4 py-1.5 rounded-full transition-colors \${!annual ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'}\`}
            >
              Monthly
            </button>
            <button 
              onClick={() => setAnnual(true)} 
              className={\`px-4 py-1.5 rounded-full transition-colors \${annual ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'}\`}
            >
              Annual <span className="text-[10px] text-indigo-300 font-bold ml-1">Save {annualDiscount}%</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((p, i) => {
            const isPopular = p.name === popularPlan;
            return (
              <div 
                key={i} 
                className={\`rounded-2xl p-6 flex flex-col justify-between border transition-all \${
                  isPopular 
                    ? 'bg-slate-900/90 border-indigo-500 shadow-xl shadow-indigo-500/10 scale-105 z-10' 
                    : 'bg-slate-900/40 border-slate-800/80 hover:border-slate-700'
                }\`}
              >
                <div>
                  {isPopular && (
                    <span className="bg-indigo-500 text-white text-[10px] font-bold px-3 py-0.5 rounded-full uppercase tracking-wider mb-4 inline-block">
                      Most Popular
                    </span>
                  )}
                  <h3 className="text-xl font-bold mb-1">{p.name}</h3>
                  <p className="text-slate-400 text-xs mb-6">{p.desc}</p>
                  <div className="flex items-baseline gap-1 mb-6">
                    <span className="text-4xl font-extrabold">{currency}{p.price}</span>
                    <span className="text-slate-400 text-xs font-normal">/ month</span>
                  </div>
                  <ul className="space-y-3 mb-8">
                    {p.features.map((f, fi) => (
                      <li key={fi} className="text-xs text-slate-300 flex items-center gap-2">
                        <span className="text-indigo-400 font-bold">✓</span> {f}
                      </li>
                    ))}
                  </ul>
                </div>
                <button className={\`w-full py-2.5 rounded-xl font-semibold text-xs transition-all \${
                  isPopular 
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md' 
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }\`}>
                  Choose {p.name}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
`,
    tweaks: {
      currency: { type: "text", value: "$", label: "Currency Symbol" },
      annualDiscount: { type: "range", value: 20, min: 5, max: 40, step: 5, unit: "%", label: "Annual Discount %" }
    }
  },
  {
    id: "analytics-stat-dashboard",
    name: "Executive Analytics KPI Dashboard",
    category: "dashboard",
    description: "Data-dense analytics metrics overview with trend indicators, progress tracks, and recent events.",
    code: `import React from 'react';

export default function AnalyticsDashboard({ period = "Last 30 Days", mrr = "$48,250", growth = "+18.4%" }) {
  const metrics = [
    { label: "Monthly Recurring Revenue", val: mrr, delta: growth, positive: true },
    { label: "Active Canvas Sessions", val: "1,420", delta: "+34.2%", positive: true },
    { label: "Avg Agent Turn Latency", val: "420ms", delta: "-28.1%", positive: true },
    { label: "Error Auto-Recovery Rate", val: "99.2%", delta: "+1.2%", positive: true }
  ];

  return (
    <div className="w-full bg-slate-950 p-8 text-white font-sans">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-8 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">System Performance & Telemetry</h2>
            <p className="text-xs text-slate-400 mt-1">Multi-Agent Anti-Canvas Operational Statistics</p>
          </div>
          <span className="text-xs bg-slate-900 border border-slate-800 px-3 py-1 rounded-md text-slate-300 font-mono">
            {period}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {metrics.map((m, i) => (
            <div key={i} className="bg-slate-900/50 border border-slate-800/80 p-5 rounded-xl">
              <span className="text-xs text-slate-400 font-medium block mb-2">{m.label}</span>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-extrabold text-white">{m.val}</span>
                <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">
                  {m.delta}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-6">
          <h3 className="text-sm font-semibold mb-4 text-slate-200">Active Agent Workstreams</h3>
          <div className="space-y-3">
            {[
              { agent: "Google Antigravity", task: "Generating responsive artboard layout for mobile viewport", status: "Active (Turn #4)", color: "text-purple-400" },
              { agent: "Claude Code", task: "Synchronizing Tailwind v4 theme variables to local tokens", status: "Synchronized", color: "text-amber-400" },
              { agent: "OpenAI Codex", task: "Applying selective diff patch to PricingMatrix component", status: "Applied", color: "text-emerald-400" }
            ].map((a, i) => (
              <div key={i} className="flex items-center justify-between text-xs py-2 border-b border-slate-800/40 last:border-0">
                <div className="flex items-center gap-3">
                  <span className={\`font-mono font-bold \${a.color}\`}>{a.agent}</span>
                  <span className="text-slate-300">{a.task}</span>
                </div>
                <span className="text-slate-400 font-mono text-[11px]">{a.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
`,
    tweaks: {
      period: { type: "text", value: "Last 30 Days", label: "Date Range" },
      mrr: { type: "text", value: "$48,250", label: "MRR Display" },
      growth: { type: "text", value: "+18.4%", label: "Growth Rate" }
    }
  }
];
