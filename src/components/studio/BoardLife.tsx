"use client";

import { useEffect } from "react";
import { keepShot, MAX_LIVE, planLive, SHOOTING, shotOf, SHOT_WIDTH, useAwake } from "@/lib/awake";
import { captureBoard } from "@/lib/frames";
import { useStudio } from "@/lib/store";

const REST = 120;
const sameSet = (a: ReadonlySet<string> | null, b: ReadonlySet<string> | null) =>
  a === b || Boolean(a && b && a.size === b.size && [...a].every((x) => b.has(x)));

/** Decides which boards of a large canvas run as pages, and photographs the others. Draws nothing. */
export function BoardLife({ wrap }: { wrap: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    let moved = 0;
    let alive = true;
    const shooting = new Set<string>();

    const plan = () => {
      timer = undefined;
      // Loading pages and taking pictures wait for the camera to rest, or at most half a second.
      const now = performance.now();
      const moving = now - moved < REST;
      if (moving && now - last < 500) return soon();
      last = now;
      const { project, view } = useStudio.getState();
      const { live, shots, held } = useAwake.getState();
      const area = wrap.current?.getBoundingClientRect();
      if (!project || !area?.width) return;
      const boards = project.artboards.filter((b) => b.kind !== "note");
      if (boards.length <= MAX_LIVE) {
        if (live) useAwake.setState({ live: null });
        return;
      }
      const byId = new Map(boards.map((b) => [b.id, b]));
      const forced = new Set([
        ...Object.keys(held),
        ...boards.filter((b) => b.id === project.selectedArtboardId || b.status === "streaming" || (project.presenting && b.page)).map((b) => b.id),
      ]);
      const next = planLive(boards, view, area, {
        forced,
        hasShot: (id) => Boolean(shotOf(byId.get(id)!, shots)),
        now: live ?? undefined,
        density: window.devicePixelRatio,
      })!;
      if (!sameSet(live, next)) useAwake.setState({ live: next });
      if (moving) soon();

      for (const id of next) {
        const b = byId.get(id);
        if (!b || moving || shooting.size >= SHOOTING) continue;
        if (shooting.has(id) || shotOf(b, shots) || b.status === "streaming") continue;
        shooting.add(id);
        const { source, tweaks } = b;
        void captureBoard(id, { format: "jpeg", maxWidth: SHOT_WIDTH, quick: true })
          .then((r) => r.data, () => "") // a board that cannot be drawn shows its name instead
          .then((url) => {
            shooting.delete(id);
            if (alive) keepShot(id, { url, source, tweaks });
          });
      }
    };
    const soon = () => {
      timer ??= setTimeout(plan, REST);
    };
    soon();
    const offStudio = useStudio.subscribe((now, before) => {
      if (now.view !== before.view) moved = performance.now();
      if (now.project !== before.project || now.view !== before.view) soon();
    });
    const offAwake = useAwake.subscribe((now, before) => {
      if (now.held !== before.held || now.shots !== before.shots) soon();
    });
    window.addEventListener("resize", soon);
    return () => {
      alive = false;
      clearTimeout(timer);
      offStudio();
      offAwake();
      window.removeEventListener("resize", soon);
      useAwake.setState({ live: null, shots: {}, held: {} });
    };
  }, [wrap]);
  return null;
}
