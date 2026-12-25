import { describe, expect, it } from "vitest";
import { createPhoneLockProject } from "@/lib/phonelock-demo";
import { applyTweaksToSource, parseTweaksSchema } from "@/lib/tweaks";

describe("Phone Lock Tweaks Binding & Mutation", () => {
  it("mutates color and palette tweaks on the Vault artboard", () => {
    const project = createPhoneLockProject();
    const vault = project.artboards.find((b) => b.id === "ab-pl-vault")!;
    expect(vault).toBeDefined();

    const schema = parseTweaksSchema(vault.source);
    const updatedSource = applyTweaksToSource(
      vault.source,
      {
        accent: "#10b981",
        look: "obsidian",
        paper: "#09090b",
      },
      schema,
    );

    const parsedUpdated = parseTweaksSchema(updatedSource);
    expect(parsedUpdated.accent?.value).toBe("#10b981");
    expect(parsedUpdated.look?.value).toBe("obsidian");
    expect(parsedUpdated.paper?.value).toBe("#09090b");
  });

  it("mutates camouflage activeCover tweak on Cover artboard", () => {
    const project = createPhoneLockProject();
    const cover = project.artboards.find((b) => b.id === "ab-pl-cover")!;
    expect(cover).toBeDefined();

    const schema = parseTweaksSchema(cover.source);
    const updatedSource = applyTweaksToSource(
      cover.source,
      {
        activeCover: "radio",
        accent: "#f59e0b",
      },
      schema,
    );

    const parsedUpdated = parseTweaksSchema(updatedSource);
    expect(parsedUpdated.activeCover?.value).toBe("radio");
    expect(parsedUpdated.accent?.value).toBe("#f59e0b");
  });

  it("mutates intruderAlert boolean toggle on App Locker artboard", () => {
    const project = createPhoneLockProject();
    const applock = project.artboards.find((b) => b.id === "ab-pl-applock")!;
    expect(applock).toBeDefined();

    const schema = parseTweaksSchema(applock.source);
    const updatedSource = applyTweaksToSource(
      applock.source,
      {
        intruderAlert: false,
      },
      schema,
    );

    const parsedUpdated = parseTweaksSchema(updatedSource);
    expect(parsedUpdated.intruderAlert?.value).toBe(false);
  });
});
