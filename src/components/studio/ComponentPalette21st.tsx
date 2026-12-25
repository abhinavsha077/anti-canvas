"use client";

import React, { useState } from "react";
import { Search, Plus, Layers, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TWENTYONE_COMPONENTS, ComponentPreset } from "@/lib/twentyone/catalog";

interface ComponentPalette21stProps {
  onSelectComponent: (component: ComponentPreset) => void;
}

export function ComponentPalette21st({ onSelectComponent }: ComponentPalette21stProps) {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [mountedId, setMountedId] = useState<string | null>(null);

  const categories = ["all", "hero", "bento", "pricing", "dashboard"];

  const filtered = TWENTYONE_COMPONENTS.filter((c) => {
    const matchCat = activeCategory === "all" || c.category === activeCategory;
    const matchSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.description.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  const handleMount = (c: ComponentPreset) => {
    onSelectComponent(c);
    setMountedId(c.id);
    setTimeout(() => setMountedId(null), 1500);
  };

  return (
    <div className="flex flex-col h-full bg-[#090a0d] text-stone-200 border-l border-white/[0.08] w-80 font-sans text-xs">
      {/* Header */}
      <div className="p-3.5 border-b border-white/[0.08] bg-[#0c0d12]">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-violet-400" />
            <h3 className="font-semibold text-xs text-white">21st.dev Component Blocks</h3>
          </div>
          <span className="text-[10px] text-violet-300/80 font-mono bg-violet-500/10 border border-violet-500/20 px-1.5 py-0.5 rounded">{TWENTYONE_COMPONENTS.length} built in</span>
        </div>

        {/* Search */}
        <div className="relative mb-2.5">
          <Search className="h-3.5 w-3.5 absolute left-2.5 top-2 text-stone-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter components..."
            className="w-full bg-stone-900 border border-white/[0.08] rounded-md pl-8 pr-3 py-1.5 text-xs text-stone-200 focus:outline-none focus:border-white/20 transition-colors"
          />
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize whitespace-nowrap transition-colors ${
                activeCategory === cat
                  ? "bg-white text-stone-900 font-semibold"
                  : "bg-stone-800 text-stone-400 hover:text-white"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Component List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {filtered.map((c) => (
          <div
            key={c.id}
            className="p-3 rounded-lg bg-stone-900/60 border border-white/[0.06] hover:border-white/20 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] uppercase font-mono tracking-wider text-stone-400 font-semibold">
                  {c.category}
                </span>
                <span className="text-[10px] text-stone-500">React • TSX</span>
              </div>
              <h4 className="font-medium text-stone-200 text-xs mb-1">
                {c.name}
              </h4>
              <p className="text-[11px] text-stone-400 leading-normal mb-2.5">
                {c.description}
              </p>
            </div>

            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleMount(c)}
              className="w-full h-7 text-xs font-medium"
            >
              {mountedId === c.id ? (
                <>
                  <Check className="h-3.5 w-3.5 mr-1 text-emerald-400" />
                  <span>Added</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  <span>Insert to Canvas</span>
                </>
              )}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
