import { between } from "./camera";
import { useStudio } from "./store";
import type { CanvasState } from "./types";

/** The moving camera. Anything else that sets the view (a drag, a trackpad) stops it at once. */
interface Flight {
  goal: CanvasState;
  /** What this flight set last; a different view means someone else took over. */
  at: CanvasState;
  step: (now: number, view: CanvasState) => { view: CanvasState; done: boolean };
}
let flight: Flight | null = null;
let frame = 0;

export const calm = (): boolean =>
  Boolean(useStudio.getState().project?.canvasPrefs?.reduceMotion) || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const flying = () => (flight && flight.at === useStudio.getState().view ? flight : null);

/** Where the camera will come to rest: new moves add to this, not to a view half way there. */
export const headedFor = (): CanvasState => flying()?.goal ?? useStudio.getState().view;

function start(goal: CanvasState, step: Flight["step"]) {
  const { view, setCanvas } = useStudio.getState();
  // A hidden tab draws no frames, so a flight there would never land.
  if (calm() || document.hidden) {
    flight = null;
    return setCanvas(goal);
  }
  flight = { goal, at: view, step };
  frame ||= requestAnimationFrame(tick);
}

function tick(now: number) {
  frame = 0;
  const f = flying();
  if (!f) return void (flight = null);
  const { view, done } = f.step(now, f.at);
  f.at = view;
  if (done) flight = null;
  useStudio.getState().setCanvas(view);
  if (!done) frame ||= requestAnimationFrame(tick);
}

/** Travel to a place: speeds up, slows down. */
export function flyTo(goal: CanvasState, ms = 420): void {
  const from = useStudio.getState().view;
  let began = 0;
  start(goal, (now) => {
    began ||= now;
    const t = Math.min(1, (now - began) / ms);
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
    return { view: between(from, goal, eased), done: t >= 1 };
  });
}

/** Chase a goal that may keep moving, such as the turns of a wheel. */
export function glideTo(goal: CanvasState): void {
  let last = 0;
  start(goal, (now, view) => {
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    const next = between(view, goal, 1 - Math.exp(-dt / 45));
    const near = Math.abs(goal.panX - next.panX) + Math.abs(goal.panY - next.panY) < 0.5 && Math.abs(goal.zoom / next.zoom - 1) < 0.001;
    return near ? { view: goal, done: true } : { view: next, done: false };
  });
}
