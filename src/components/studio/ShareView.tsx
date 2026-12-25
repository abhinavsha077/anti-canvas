"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Project } from "@/lib/types";
import { CanvasView } from "./CanvasView";
import { useStudio } from "@/lib/store";

export function ShareView({ token }: { token: string }) {
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");

  useEffect(() => {
    let live = true;
    fetch(`/api/share/${token}`)
      .then((res) => (res.ok ? (res.json() as Promise<Project>) : Promise.reject(new Error(String(res.status)))))
      .then((project) => {
        if (!live) return;
        useStudio.getState().openShared(project);
        setState("ready");
      })
      .catch(() => live && setState("missing"));
    return () => {
      live = false;
      // Leave nothing behind that the studio could mistake for the viewer's own project.
      if (useStudio.getState().readOnly) useStudio.setState({ project: null, hydrated: false, readOnly: false });
    };
  }, [token]);

  if (state === "missing") {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-[#120f18] text-stone-300">
        <p>This share link is missing or expired.</p>
        <Link href="/" className="text-amber-200">
          Back to Atelier
        </Link>
      </div>
    );
  }

  if (state === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#120f18] text-stone-400">Loading shared canvas…</div>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-[#120f18]">
      <div className="flex h-10 items-center justify-between border-b border-white/8 px-4 text-sm text-stone-400">
        <span>Shared canvas · read only</span>
        <Link href="/" className="text-amber-200">
          Open Atelier
        </Link>
      </div>
      <div className="min-h-0 flex-1">
        <CanvasView />
      </div>
    </div>
  );
}
