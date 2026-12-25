import { afterEach, beforeEach, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ calls: [] as { name: string; canvas: { panX: number } }[] }));
vi.mock("@/lib/storage", async (original) => ({
  ...(await original<typeof import("@/lib/storage")>()),
  loadProject: async () => null,
  saveProject: async (p: { name: string; canvas: { panX: number } }) => void saved.calls.push(p),
}));
import { useStudio } from "@/lib/store";

beforeEach(async () => {
  vi.useFakeTimers();
  await useStudio.getState().hydrate("autosave");
  saved.calls.length = 0;
});
afterEach(() => vi.useRealTimers());
const move = (x: number) => useStudio.getState().setCanvas({ panX: x, panY: 0, zoom: 1 });

it("a moving camera does not hold back a changed project", () => {
  useStudio.getState().setName("Changed");
  for (let t = 0; t < 600; t += 16) {
    move(t);
    vi.advanceTimersByTime(16);
  }
  expect(saved.calls.map((p) => p.name)).toContain("Changed");
  // Where the camera came to rest is saved as well.
  vi.advanceTimersByTime(600);
  expect(saved.calls.at(-1)!.canvas.panX).toBe(592);
});

it("changes that never pause are saved every two seconds", () => {
  for (let t = 0; t < 4500; t += 100) {
    useStudio.getState().setName(`Name ${t}`);
    vi.advanceTimersByTime(100);
  }
  expect(saved.calls).toHaveLength(2);
});

it("moving the camera alone is saved once, when it rests", () => {
  for (let t = 0; t < 3000; t += 16) {
    move(t);
    vi.advanceTimersByTime(16);
  }
  expect(saved.calls).toHaveLength(0);
  vi.advanceTimersByTime(600);
  expect(saved.calls).toHaveLength(1);
});
