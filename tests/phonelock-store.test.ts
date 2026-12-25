import { describe, expect, it, vi, beforeEach } from "vitest";
import { useStudio } from "@/lib/store";
import type { Project } from "@/lib/types";

// Mock indexedDB and localStorage for test environment
const mockStore = new Map<string, Project>();
vi.mock("@/lib/storage", () => ({
  loadProject: vi.fn(async (id: string) => mockStore.get(id) ?? null),
  saveProject: vi.fn(async (project: Project) => {
    mockStore.set(project.id, project);
  }),
  deleteProject: vi.fn(async (id: string) => {
    mockStore.delete(id);
  }),
  listProjectMeta: vi.fn(() => []),
}));

describe("Store Hydration for Phone Lock (Arc Secure)", () => {
  beforeEach(() => {
    mockStore.clear();
  });

  it("hydrates a full phonelock project when id is 'phonelock'", async () => {
    await useStudio.getState().hydrate("phonelock");
    const state = useStudio.getState();
    expect(state.project).toBeDefined();
    expect(state.project?.id).toBe("phonelock");
    expect(state.project?.name).toBe("Arc Secure (Phone Lock)");
    expect(state.project?.artboards).toHaveLength(10);
  });

  it("hydrates when id is 'arc-secure'", async () => {
    await useStudio.getState().hydrate("arc-secure");
    const state = useStudio.getState();
    expect(state.project).toBeDefined();
    expect(state.project?.id).toBe("arc-secure");
    expect(state.project?.name).toBe("Arc Secure (Phone Lock)");
  });
});
