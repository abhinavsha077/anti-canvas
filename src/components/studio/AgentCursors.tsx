"use client";

import { useEffect, useRef } from "react";
import { advance, followAgent, moverOf, onCrewMove, useCrew, type Member } from "@/lib/agent/crew";
import type { Verb } from "@/lib/agent/hub-types";
import { useStudio } from "@/lib/store";
import { cn } from "@/lib/cn";

export const DOING: Record<Verb, string> = {
  read: "reading", draw: "drawing", write: "rewriting", edit: "editing", tune: "tuning", look: "looking", import: "importing", delete: "deleting",
};
const EDGE = 14;

/**
 * One cursor per agent, above the boards. React draws them once; from then on a single loop moves
 * them by transform, and only while one is under way or the camera moves.
 */
export function AgentCursors({ wrap }: { wrap: React.RefObject<HTMLDivElement | null> }) {
  const members = useCrew((s) => s.members);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let frame = 0;
    let area = { width: el.clientWidth, height: el.clientHeight };
    const paint = (now: number) => {
      const { view } = useStudio.getState();
      let moving = false;
      for (const node of layer.current?.children ?? []) {
        const m = moverOf((node as HTMLElement).dataset.agent!);
        if (!m) continue;
        if (now) moving = advance(m, now) || moving;
        const [box, cursor] = node.children as unknown as [HTMLElement, HTMLElement];
        const x = m.x * view.zoom + view.panX;
        const y = m.y * view.zoom + view.panY;
        const cx = Math.min(area.width - EDGE, Math.max(EDGE, x));
        const cy = Math.min(area.height - EDGE, Math.max(EDGE, y));
        const away = Math.abs(x - cx) + Math.abs(y - cy) > EDGE + 6;
        cursor.style.transform = `translate3d(${away ? cx : x}px, ${away ? cy : y}px, 0)`;
        cursor.dataset.away = away ? "true" : "false";
        // Near the right and bottom edges the label opens to the other side, so it stays readable.
        cursor.dataset.side = x > area.width - 190 ? "left" : "right";
        cursor.dataset.up = y > area.height - 60 ? "true" : "false";
        if (away) cursor.style.setProperty("--turn", `${Math.round((Math.atan2(y - cy, x - cx) * 180) / Math.PI) + 135}deg`);
        box.dataset.on = m.box ? "true" : "false";
        if (m.box) {
          box.style.transform = `translate3d(${m.box.x * view.zoom + view.panX - 3}px, ${m.box.y * view.zoom + view.panY - 3}px, 0)`;
          box.style.width = `${m.box.width * view.zoom + 6}px`;
          box.style.height = `${m.box.height * view.zoom + 6}px`;
        }
      }
      return moving;
    };
    const loop = (now: number) => {
      frame = 0;
      if (paint(now)) again();
    };
    const again = () => {
      frame ||= requestAnimationFrame(loop);
    };
    const offCrew = onCrewMove(again);
    // In step with the camera, not a frame behind it.
    const offView = useStudio.subscribe((s, was) => {
      if (s.view !== was.view) paint(0);
    });
    const size = new ResizeObserver(() => {
      area = { width: el.clientWidth, height: el.clientHeight };
      again();
    });
    size.observe(el);
    again();
    return () => {
      cancelAnimationFrame(frame);
      offCrew();
      offView();
      size.disconnect();
    };
  }, [wrap, members.length]);

  return (
    <div ref={layer} data-testid="agent-cursors" className="pointer-events-none absolute inset-0 z-[25] overflow-hidden">
      {members.map((m) => (
        <Cursor key={m.id} member={m} />
      ))}
    </div>
  );
}

function Cursor({ member: m }: { member: Member }) {
  const doing = m.busy && m.act ? DOING[m.act.verb] : "";
  return (
    <div data-agent={m.id} data-testid="agent-cursor" data-name={m.name} style={{ "--by": m.color } as React.CSSProperties}>
      <div className="agent-box" data-on="false" data-verb={m.act?.verb} />
      <div className={cn("agent-cursor", m.idle && "agent-idle")} data-away="false">
        <svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true" className="agent-arrow">
          <path d="M2 1.5 17.6 11 10 12.8 6.2 19.7Z" fill="var(--by)" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
        <button type="button" data-canvas-ui tabIndex={-1} className="agent-label" title={`Go along with ${m.name}`} onClick={() => followAgent(m.id)}>
          <b>{m.name}</b>
          {doing && <span>{doing}</span>}
        </button>
      </div>
    </div>
  );
}
