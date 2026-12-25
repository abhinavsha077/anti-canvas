import { describe, expect, it } from "vitest";
import { createPhoneLockProject } from "@/lib/phonelock-demo";
import { parseTweaksSchema } from "@/lib/tweaks";

describe("Phone Lock (Arc Secure) Artboard Suite", () => {
  it("creates a complete Phone Lock project with 10 coordinated artboards", () => {
    const project = createPhoneLockProject("phonelock");
    expect(project.id).toBe("phonelock");
    expect(project.name).toBe("Arc Secure (Phone Lock)");
    expect(project.artboards).toHaveLength(10);
  });

  it("contains all master screens required for the complete privacy app flow", () => {
    const project = createPhoneLockProject();
    const ids = project.artboards.map((b) => b.id);
    expect(ids).toContain("ab-pl-onboarding");
    expect(ids).toContain("ab-pl-cover");
    expect(ids).toContain("ab-pl-vault");
    expect(ids).toContain("ab-pl-viewer");
    expect(ids).toContain("ab-pl-decoy");
    expect(ids).toContain("ab-pl-applock");
    expect(ids).toContain("ab-pl-health");
    expect(ids).toContain("ab-pl-transfer");
    expect(ids).toContain("ab-pl-tablet");
    expect(ids).toContain("ab-pl-web");
  });

  it("declares valid parseable atelier-tweaks schema in every artboard", () => {
    const project = createPhoneLockProject();
    for (const board of project.artboards) {
      const schema = parseTweaksSchema(board.source);
      expect(schema).toBeDefined();
      expect(typeof schema).toBe("object");
      expect(Object.keys(schema).length).toBeGreaterThan(0);
    }
  });

  it("embeds genuine and decoy stealth unlock triggers in the cover artboard", () => {
    const project = createPhoneLockProject();
    const cover = project.artboards.find((b) => b.id === "ab-pl-cover");
    expect(cover).toBeDefined();
    expect(cover!.source).toContain("1337");
    expect(cover!.source).toContain("9999");
    expect(cover!.source).toContain("133.7");
  });

  it("configures responsive viewport dimensions appropriate for mobile, tablet, and desktop", () => {
    const project = createPhoneLockProject();
    const phoneBoards = project.artboards.filter((b) => b.width === 390 && b.height === 844);
    expect(phoneBoards.length).toBe(8); // 8 mobile phone screens

    const tabletBoard = project.artboards.find((b) => b.id === "ab-pl-tablet");
    expect(tabletBoard?.width).toBe(1024);
    expect(tabletBoard?.height).toBe(768);

    const webBoard = project.artboards.find((b) => b.id === "ab-pl-web");
    expect(webBoard?.width).toBe(1280);
    expect(webBoard?.height).toBe(750);
  });
});
