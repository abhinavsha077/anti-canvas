"use client";

import { create } from "zustand";
import { nanoid } from "nanoid";
import type {
  Artboard,
  CanvasPrefs,
  CanvasState,
  PinComment,
  Project,
  ProviderSettings,
  StudioMode,
  TweakMap,
  TweakSchema,
  TweakVariant,
} from "./types";
import { DEFAULT_CANVAS_PREFS, DEFAULT_SETTINGS } from "./types";
import { changedProps } from "./design/parse";
import { createBlankProject, createDemoProject } from "./demo";
import { createPhoneLockProject } from "./phonelock-demo";
import { loadProject, saveProject } from "./storage";
import { loadSettings, saveSettings } from "./providers";
import { editElided, type Edit } from "./edits";
import { editSource, type ElementPatch, type ElementRef } from "./source-edit";
import { applyTweaksToSource, mapsEqual, parseTweaksSchema, schemaToMap } from "./tweaks";
import { applyLook } from "./palettes";
import { boardSchema, enrichSchema } from "./infer-tweaks";
import { placeImport, type Imported } from "./import";
import { inferGenerativeSchema, mapAcrossCanvas } from "./tweak-bind";
import {
  applySectionPatch,
  defaultSections,
  defaultThemeSchema,
  defaultThemeTweaks,
  isSectionUnlinked,
  isThemeKey,
  isTokenUnlinked,
  moveSectionUp,
  THEME_KEYS,
  parseSectionKey,
  resolveBoardTweaks,
  sectionSchema,
  snapshotTheme,
} from "./theme";
import type { SharedSection, TokenUsage } from "./types";
import type { HubBoard } from "./agent/hub-types";
import { layoutNewArtboards, type ParsedCommand } from "./agent/parse";
import {
  dependentsOf,
  filesFromList,
  flattenAllSafe,
  schemaToTweakSchema,
  setFileProps,
  tweakMapFromSchema,
} from "./dc";

/** What undo restores. All values are immutable, so an entry costs a few pointers. */
type Slice = Pick<Project, "artboards" | "files" | "theme" | "sections" | "componentTweaks">;

export interface EditFailure {
  board: string;
  errors: string[];
}

interface StudioStore {
  project: Project | null;
  /** Pan and zoom live outside `project`, so moving the camera re-renders only the camera. */
  view: CanvasState;
  /** Shared links open read-only: nothing is saved and nothing can spend the viewer's API key. */
  readOnly: boolean;
  loadError: string | null;
  past: Slice[];
  future: Slice[];
  undo: () => void;
  redo: () => void;
  flush: () => Promise<void>;
  setSource: (id: string, source: string) => void;
  editElement: (id: string, ref: ElementRef, patch: ElementPatch) => boolean;
  updateComment: (artboardId: string, commentId: string, body: string) => void;
  removeComment: (artboardId: string, commentId: string) => void;
  settings: ProviderSettings;
  busy: boolean;
  hydrated: boolean;
  hydrate: (id: string) => Promise<void>;
  /** Show someone else's canvas without saving anything. */
  openShared: (project: Project) => void;
  persist: () => void;
  setSettings: (s: ProviderSettings) => void;
  setName: (name: string) => void;
  setCanvas: (canvas: Project["canvas"]) => void;
  setMode: (mode: StudioMode) => void;
  selectArtboard: (id: string | null) => void;
  updateArtboard: (id: string, patch: Partial<Artboard>) => void;
  addArtboard: (partial?: Partial<Artboard>) => string;
  duplicateArtboard: (id: string) => string | null;
  removeArtboard: (id: string) => void;
  /** Put imported boards on the canvas. Returns their ids. */
  importBoards: (imported: Imported) => string[];
  arrangeArtboards: () => void;
  setTweaks: (id: string, tweaks: TweakMap) => void;
  undoTweaks: (id: string) => void;
  redoTweaks: (id: string) => void;
  applyPalette: (id: string, lookId: string) => void;
  saveVariant: (id: string, label: string) => string | null;
  approveLook: (id: string) => string | null;
  setCompare: (variantId: string | null) => void;
  setPresenting: (on: boolean) => void;
  generateKnobs: (id: string) => void;
  applyAcrossCanvas: (id: string) => void;
  setCanvasPrefs: (patch: Partial<CanvasPrefs>) => void;
  unlinkTweak: (id: string, key: string) => void;
  pushOverride: (id: string, key: string) => void;
  moveSharedSection: (id: string, sectionId: string) => void;
  addComment: (id: string, comment: Omit<PinComment, "id" | "createdAt">) => void;
  resolveComment: (artboardId: string, commentId: string) => void;
  applySelection: (
    artboardId: string,
    sel: { selector: string; path: number[]; tag: string; html: string; text: string; styles: Record<string, string> },
  ) => void;
  snapshot: (label: string) => void;
  restoreVersion: (versionId: string) => void;
  addMessage: (role: Project["messages"][number]["role"], content: string) => string;
  setMessage: (id: string, content: string, usage?: TokenUsage) => void;
  applyParsed: (parsed: ParsedCommand, streaming: boolean) => EditFailure[];
  writeFile: (path: string, content: string) => void;
  placeDc: (path: string, at?: { x: number; y: number }) => string | null;
  /** Take in changes an outside agent made through the hub. */
  mergeRemote: (boards: HubBoard[], deleted: string[], seq: number) => void;
  setBusy: (busy: boolean) => void;
}

const LOOK_PACK_KEYS = ["accent", "paper", "ink", "fxAccent2"];

function touch(p: Project): Project {
  return { ...p, updatedAt: Date.now() };
}

function normalizeProject(p: Project): Project {
  const theme = p.theme ?? defaultThemeTweaks();
  const themeSchema = p.themeSchema ?? defaultThemeSchema();
  const sections = p.sections ?? defaultSections();
  return {
    ...p,
    files: p.files ?? [],
    presenting: p.presenting ?? false,
    compareVariantId: p.compareVariantId ?? null,
    theme,
    themeSchema,
    sections,
    componentTweaks: p.componentTweaks ?? {},
    themeUndo: p.themeUndo ?? [],
    themeRedo: p.themeRedo ?? [],
    canvasPrefs: { ...DEFAULT_CANVAS_PREFS, ...(p.canvasPrefs ?? {}) },
    artboards: (p.artboards ?? []).map((b) => ({
      ...b,
      tweakUndo: b.tweakUndo ?? [],
      tweakRedo: b.tweakRedo ?? [],
      variants: b.variants ?? [],
      approvedVariantId: b.approvedVariantId ?? null,
      unlinked: b.unlinked ?? [],
      unlinkedSections: b.unlinkedSections ?? [],
    })),
  };
}

function paintTweaks(b: Artboard, tweaks: TweakMap, files: ReturnType<typeof filesFromList>): Artboard {
  if (mapsEqual(b.tweaks, tweaks)) return b;
  if (b.kind === "dc" && b.dcPath) {
    const flat = flattenAllSafe(b.dcPath, files, tweaks);
    return {
      ...b,
      tweaks,
      dcProps: tweaks,
      source: flat.html,
      version: b.version + 1,
      error: flat.error ?? null,
    };
  }
  // Only HTML carries its knob values inside the source; a <script> tag would break JSX, SVG or Markdown.
  return b.kind === "html"
    ? { ...b, tweaks, source: applyTweaksToSource(b.source, tweaks, b.tweakSchema) }
    : { ...b, tweaks };
}

function withTweaks(b: Artboard, tweaks: TweakMap, files: ReturnType<typeof filesFromList>): Artboard {
  if (mapsEqual(b.tweaks, tweaks)) return b;
  const painted = paintTweaks(b, tweaks, files);
  return {
    ...painted,
    tweakUndo: [...(b.tweakUndo ?? []), b.tweaks].slice(-40),
    tweakRedo: [],
  };
}

function propagate(
  project: Project,
  files: ReturnType<typeof filesFromList>,
  theme: TweakMap,
  sections: Record<string, SharedSection>,
  componentTweaks: Record<string, TweakMap>,
): Artboard[] {
  const layer = { theme, sections, componentTweaks };
  return project.artboards.map((b) => paintTweaks(b, resolveBoardTweaks(layer, b), files));
}

const SEED = 1;

/** Built-in demos saved by an older build are refreshed once; after that the user's copy is theirs. */
function isStaleSeed(project: Project, id: string): boolean {
  if ((project.seed ?? 0) >= SEED) return false;
  if (id === "demo") {
    const find = (bid: string) => project.artboards?.find((b) => b.id === bid);
    const landing = find("ab-landing");
    return (
      !project.files?.some((f) => f.path === "RoastGrid.dc.html") ||
      !landing?.tweakSchema?.look ||
      !landing?.tweakSchema?.mood ||
      !find("ab-about") ||
      !find("ab-dashboard") ||
      !project.theme
    );
  }
  if (id === "phonelock" || id === "arc-secure") {
    const first = project.artboards?.find((b) => b.id === "ab-pl-onboarding")?.source;
    return (
      !first ||
      !first.includes("Enter Passcode") ||
      !first.includes("sf-switch") ||
      first.includes("brand-lock-icon") ||
      (project.artboards?.length ?? 0) < 10
    );
  }
  return false;
}

function seedProject(id: string): Project {
  const project =
    id === "demo"
      ? createDemoProject("demo")
      : id === "phonelock" || id === "arc-secure"
        ? createPhoneLockProject(id)
        : createBlankProject();
  return { ...project, id: id === "new" ? project.id : id, seed: SEED };
}

const slice = (p: Project): Slice => ({
  artboards: p.artboards,
  files: p.files,
  theme: p.theme,
  sections: p.sections,
  componentTweaks: p.componentTweaks,
});

/** A restored board may share its version number with a different source; move past both so frames refresh. */
function restoreBoards(boards: Artboard[], current: Artboard[]): Artboard[] {
  return boards.map((b) => {
    const now = current.find((c) => c.id === b.id);
    return now === b ? b : { ...b, version: Math.max(b.version, now?.version ?? 0) + 1 };
  });
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** When the oldest unsaved change was made; 0 if at most the camera moved. */
let unsavedSince = 0;
/** Save once things are quiet. A moving camera never holds back a changed board, and nothing does for over two seconds. */
function saveSoon(onlyCamera: boolean) {
  if (useStudio.getState().readOnly || (onlyCamera && unsavedSince)) return;
  const now = Date.now();
  if (!onlyCamera) unsavedSince ||= now;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void useStudio.getState().flush(), onlyCamera ? 500 : Math.max(0, Math.min(500, unsavedSince + 2000 - now)));
}

export const useStudio = create<StudioStore>((set, get) => ({
  project: null,
  view: { panX: 80, panY: 80, zoom: 0.7 },
  readOnly: false,
  loadError: null,
  past: [],
  future: [],
  settings: DEFAULT_SETTINGS,
  busy: false,
  hydrated: false,

  hydrate: async (id: string) => {
    await get().flush();
    set({ hydrated: false, loadError: null, readOnly: false, past: [], future: [] });
    const settings = loadSettings();
    let project: Project | null;
    try {
      project = await loadProject(id);
    } catch (err) {
      // Storage is there but did not answer. Opening a blank canvas here would overwrite the saved one.
      set({ settings, loadError: err instanceof Error ? err.message : String(err) });
      return;
    }
    if (project && isStaleSeed(project, id)) {
      await saveProject({ ...project, id: `${id}-backup-${Date.now()}`, name: `${project.name} (backup)` });
      project = null;
    }
    if (!project) {
      project = seedProject(id);
      void saveProject(project);
    }
    const ready = normalizeProject(project);
    set({ project: ready, view: ready.canvas, settings, hydrated: true });
  },

  openShared: (project) => {
    const ready = normalizeProject({ ...project, mode: "preview", selectedArtboardId: null, selectedSelector: null, presenting: false });
    set({ project: ready, view: ready.canvas, readOnly: true, hydrated: true, loadError: null, past: [], future: [] });
  },

  persist: () => saveSoon(false),

  flush: async () => {
    if (saveTimer === undefined) return;
    clearTimeout(saveTimer);
    saveTimer = undefined;
    unsavedSince = 0;
    const { project, view, readOnly } = get();
    if (project && !readOnly) await saveProject({ ...project, canvas: view });
  },

  undo: () => {
    const { project: p, past, future } = get();
    const prev = past.at(-1);
    if (!p || !prev) return;
    set({
      project: touch({ ...p, ...prev, artboards: restoreBoards(prev.artboards, p.artboards) }),
      past: past.slice(0, -1),
      future: [slice(p), ...future],
    });
    get().persist();
  },

  redo: () => {
    const { project: p, past, future } = get();
    const next = future[0];
    if (!p || !next) return;
    set({
      project: touch({ ...p, ...next, artboards: restoreBoards(next.artboards, p.artboards) }),
      past: [...past, slice(p)],
      future: future.slice(1),
    });
    get().persist();
  },

  setSource: (id, source) => {
    const board = get().project?.artboards.find((b) => b.id === id);
    if (!board || board.source === source) return;
    if (board.kind === "dc" && board.dcPath) return get().writeFile(board.dcPath, source);
    const schema = board.kind === "design" ? boardSchema("design", source) : parseTweaksSchema(source);
    get().updateArtboard(id, {
      source,
      version: board.version + 1,
      error: null,
      ...(Object.keys(schema).length
        ? { tweakSchema: { ...board.tweakSchema, ...schema }, tweaks: { ...board.tweaks, ...schemaToMap(schema) } }
        : {}),
    });
  },

  editElement: (id, ref, patch) => {
    const p = get().project;
    const board = p?.artboards.find((b) => b.id === id);
    if (!p || !board) return false;
    // Text that comes from a knob is changed through the knob.
    const plain = (h: string) => h.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    if (patch.html !== undefined) {
      const knob = Object.entries(board.tweakSchema).find(
        ([k, f]) => f.type === "text" && plain(String(board.tweaks[k] ?? "")) === plain(ref.before) && plain(ref.before) !== "",
      )?.[0];
      if (knob) {
        get().setTweaks(id, { ...board.tweaks, [knob]: plain(patch.html) });
        return true;
      }
    }
    const file = board.kind === "dc" ? p.files.find((f) => f.path === board.dcPath) : undefined;
    const next = editSource(board.kind, file?.content ?? board.source, ref, patch);
    if (next === null) return false;
    if (file) get().writeFile(file.path, next);
    // The frame already shows this edit, so an HTML board keeps its version and does not refresh.
    else get().updateArtboard(id, { source: next });
    return true;
  },

  updateComment: (artboardId, commentId, body) => {
    const board = get().project?.artboards.find((b) => b.id === artboardId);
    if (!board) return;
    get().updateArtboard(artboardId, {
      comments: board.comments.map((c) => (c.id === commentId ? { ...c, body, queued: true } : c)),
    });
  },

  removeComment: (artboardId, commentId) => {
    const board = get().project?.artboards.find((b) => b.id === artboardId);
    if (!board) return;
    get().updateArtboard(artboardId, { comments: board.comments.filter((c) => c.id !== commentId) });
  },

  setSettings: (s) => {
    saveSettings(s);
    set({ settings: s });
  },

  setName: (name) => {
    const p = get().project;
    if (!p) return;
    set({ project: touch({ ...p, name }) });
    get().persist();
  },

  setCanvas: (canvas) => {
    set({ view: canvas });
    saveSoon(true);
  },

  setMode: (mode) => {
    const p = get().project;
    if (!p) return;
    set({ project: { ...p, mode } });
  },

  selectArtboard: (id) => {
    const p = get().project;
    if (!p) return;
    set({
      project: {
        ...p,
        selectedArtboardId: id,
        selectedSelector: null,
        selectedPath: null,
        selectedStyles: null,
        selectedText: null,
      },
    });
  },

  updateArtboard: (id, patch) => {
    const p = get().project;
    if (!p) return;
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      }),
    });
    get().persist();
  },

  addArtboard: (partial = {}) => {
    const p = get().project;
    if (!p) return "";
    const id = partial.id || nanoid(8);
    const schema = partial.tweakSchema ?? boardSchema(partial.kind ?? "html", partial.source || "");
    const board: Artboard = {
      id,
      title: partial.title || "Artboard",
      kind: partial.kind || "html",
      source: partial.source ?? "<!DOCTYPE html><html><body><h1>New artboard</h1></body></html>",
      x: partial.x ?? 80 + p.artboards.length * 40,
      y: partial.y ?? 80 + p.artboards.length * 40,
      width: partial.width ?? 1280,
      height: partial.height ?? 800,
      tweaks: partial.tweaks ?? schemaToMap(schema),
      tweakSchema: schema,
      comments: partial.comments ?? [],
      error: null,
      status: "ready",
      autoFixed: false,
      version: 1,
      path: partial.path,
      dcPath: partial.dcPath,
      dcProps: partial.dcProps,
    };
    set({
      project: touch({
        ...p,
        artboards: [...p.artboards, board],
        selectedArtboardId: id,
      }),
    });
    get().persist();
    return id;
  },

  duplicateArtboard: (id) => {
    const p = get().project;
    if (!p) return null;
    const src = p.artboards.find((b) => b.id === id);
    if (!src) return null;
    const nextId = nanoid(8);
    const copy: Artboard = {
      ...structuredClone(src),
      id: nextId,
      path: undefined, // links and re-imports keep going to the original
      title: src.title + " copy",
      x: src.x + 60,
      y: src.y + 60,
      comments: [],
    };
    set({
      project: touch({
        ...p,
        artboards: [...p.artboards, copy],
        selectedArtboardId: nextId,
      }),
    });
    get().persist();
    return nextId;
  },

  importBoards: ({ name, boards, files }) => {
    const p = get().project;
    if (!p) return [];
    lastPush = 0; // one undo step, apart from whatever came before
    const { fresh, again } = placeImport(p.artboards, boards);
    const next = new Map(again.map((a) => [a.board.id, a.next]));
    const added = fresh.map((b): Artboard => ({
      ...b, id: nanoid(8), comments: [], error: null, status: "ready", autoFixed: false, version: 1,
      ...(b.dcPath ? { dcProps: b.tweaks } : {}),
    }));
    const known = new Set(files.map((f) => f.path));
    const blank = p.artboards.length === 0 && /^untitled/i.test(p.name);
    set({
      project: touch({
        ...p,
        name: blank ? name : p.name,
        files: files.length ? [...p.files.filter((f) => !known.has(f.path)), ...files] : p.files,
        artboards: [
          ...p.artboards.map((b) => {
            const n = next.get(b.id);
            if (!n) return b;
            const { title, kind, source, width, height, tweakSchema } = n;
            const tweaks = kind === "note" ? n.tweaks : { ...n.tweaks, ...changedProps(b.tweaks, b.tweakSchema) };
            return { ...b, title, kind, source, width, height, tweakSchema, tweaks, error: null, version: b.version + 1 };
          }),
          ...added,
        ],
        selectedArtboardId: null,
      }),
    });
    get().persist();
    return [...added.map((b) => b.id), ...next.keys()];
  },

  removeArtboard: (id) => {
    const p = get().project;
    if (!p) return;
    set({
      project: touch({
        ...p,
        artboards: p.artboards.filter((b) => b.id !== id),
        selectedArtboardId: p.selectedArtboardId === id ? null : p.selectedArtboardId,
      }),
    });
    get().persist();
  },

  arrangeArtboards: () => {
    const p = get().project;
    if (!p) return;
    let x = 80;
    const y = 80;
    const gap = 80;
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) => {
          const next = { ...b, x, y };
          x += b.width + gap;
          return next;
        }),
      }),
    });
    get().persist();
  },

  setTweaks: (id, tweaks) => {
    const p = get().project;
    if (!p) return;
    const board = p.artboards.find((b) => b.id === id);
    if (!board) return;
    const files = filesFromList(p.files);
    const snap = snapshotTheme(p);
    let theme = { ...(p.theme ?? defaultThemeTweaks()) };
    let sections = { ...(p.sections ?? defaultSections()) };
    let componentTweaks = { ...(p.componentTweaks ?? {}) };

    for (const [key, value] of Object.entries(tweaks)) {
      if (board.tweaks[key] === value) continue;
      const sec = parseSectionKey(key);
      if (sec) {
        if (!isSectionUnlinked(board, sec.id)) {
          sections = applySectionPatch(sections, sec.id, sec.prop, value);
        }
        continue;
      }
      if (board.kind === "dc" && board.dcPath && !isTokenUnlinked(board, "*component") && !isTokenUnlinked(board, key)) {
        componentTweaks = {
          ...componentTweaks,
          [board.dcPath]: { ...(componentTweaks[board.dcPath] ?? {}), [key]: value },
        };
        continue;
      }
      if (isThemeKey(key, p.themeSchema) && !isTokenUnlinked(board, key)) {
        theme = { ...theme, [key]: value };
      }
    }

    const withLocal = p.artboards.map((b) =>
      b.id === id ? { ...b, tweaks: { ...b.tweaks, ...tweaks } } : b,
    );
    const artboards = propagate(
      { ...p, artboards: withLocal, theme, sections, componentTweaks },
      files,
      theme,
      sections,
      componentTweaks,
    ).map((b) =>
      b.id === id
        ? { ...b, tweakUndo: [...(board.tweakUndo ?? []), board.tweaks].slice(-40), tweakRedo: [] }
        : b,
    );

    set({
      project: touch({
        ...p,
        theme,
        sections,
        componentTweaks,
        artboards,
        themeUndo: [...(p.themeUndo ?? []), snap].slice(-40),
        themeRedo: [],
      }),
    });
    get().persist();
  },

  undoTweaks: (id) => {
    const p = get().project;
    if (!p) return;
    const files = filesFromList(p.files);
    const stack = p.themeUndo ?? [];
    if (stack.length > 0) {
      const prev = stack[stack.length - 1]!;
      const now = snapshotTheme(p);
      const artboards = p.artboards.map((b) =>
        paintTweaks(b, prev.boards[b.id] ?? resolveBoardTweaks(prev, b), files),
      );
      set({
        project: touch({
          ...p,
          theme: prev.theme,
          sections: prev.sections,
          componentTweaks: prev.componentTweaks,
          artboards,
          themeUndo: stack.slice(0, -1),
          themeRedo: [now, ...(p.themeRedo ?? [])].slice(0, 40),
        }),
      });
      get().persist();
      return;
    }
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) => {
          if (b.id !== id) return b;
          const local = b.tweakUndo ?? [];
          if (local.length === 0) return b;
          const prev = local[local.length - 1]!;
          const patched = withTweaks(b, prev, files);
          return {
            ...patched,
            tweakUndo: local.slice(0, -1),
            tweakRedo: [b.tweaks, ...(b.tweakRedo ?? [])].slice(0, 40),
          };
        }),
      }),
    });
    get().persist();
  },

  redoTweaks: (id) => {
    const p = get().project;
    if (!p) return;
    const files = filesFromList(p.files);
    const redo = p.themeRedo ?? [];
    if (redo.length > 0) {
      const next = redo[0]!;
      const now = snapshotTheme(p);
      const artboards = p.artboards.map((b) =>
        paintTweaks(b, next.boards[b.id] ?? resolveBoardTweaks(next, b), files),
      );
      set({
        project: touch({
          ...p,
          theme: next.theme,
          sections: next.sections,
          componentTweaks: next.componentTweaks,
          artboards,
          themeUndo: [...(p.themeUndo ?? []), now].slice(-40),
          themeRedo: redo.slice(1),
        }),
      });
      get().persist();
      return;
    }
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) => {
          if (b.id !== id) return b;
          const local = b.tweakRedo ?? [];
          const next = local[0];
          if (!next) return b;
          const applied = withTweaks({ ...b, tweakRedo: [] }, next, files);
          return { ...applied, tweakRedo: local.slice(1) };
        }),
      }),
    });
    get().persist();
  },

  applyPalette: (id, lookId) => {
    const p = get().project;
    if (!p) return;
    const board = p.artboards.find((b) => b.id === id);
    if (!board) return;
    const field = board.tweakSchema.look ?? p.themeSchema?.look;
    const next = applyLook({ ...(p.theme ?? board.tweaks) }, lookId, field?.swatches);
    get().setTweaks(id, { ...board.tweaks, ...next });
  },

  saveVariant: (id, label) => {
    const p = get().project;
    if (!p) return null;
    const variant: TweakVariant = {
      id: nanoid(8),
      label,
      tweaks: { ...(p.artboards.find((b) => b.id === id)?.tweaks ?? {}) },
      createdAt: Date.now(),
      theme: { ...(p.theme ?? {}) },
      sections: structuredClone(p.sections ?? {}),
    };
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) =>
          b.id === id ? { ...b, variants: [variant, ...(b.variants ?? [])].slice(0, 20) } : b,
        ),
      }),
    });
    get().persist();
    return variant.id;
  },

  approveLook: (id) => {
    const saved = get().saveVariant(id, "Approved");
    const p = get().project;
    if (!p || !saved) return null;
    set({
      project: touch({
        ...p,
        compareVariantId: null,
        artboards: p.artboards.map((b) => (b.id === id ? { ...b, approvedVariantId: saved } : b)),
      }),
    });
    get().persist();
    return saved;
  },

  setCompare: (variantId) => {
    const p = get().project;
    if (!p) return;
    set({ project: { ...p, compareVariantId: variantId } });
  },

  setPresenting: (on) => {
    const p = get().project;
    if (!p) return;
    if (on && p.selectedArtboardId) {
      const board = p.artboards.find((b) => b.id === p.selectedArtboardId);
      if (board && !(board.variants ?? []).some((v) => v.label === "Before")) {
        get().saveVariant(p.selectedArtboardId, "Before");
      }
    }
    const next = get().project ?? p;
    set({
      project: {
        ...next,
        presenting: on,
        mode: on ? "preview" : next.mode,
        compareVariantId: on ? next.compareVariantId : null,
      },
    });
  },

  generateKnobs: (id) => {
    const p = get().project;
    if (!p) return;
    const snap = snapshotTheme(p);
    const themeSchema = { ...defaultThemeSchema(), ...(p.themeSchema ?? {}) };
    let theme = { ...defaultThemeTweaks(), ...(p.theme ?? {}) };
    const files = filesFromList(p.files);
    const sections = p.sections ?? defaultSections();
    const structural = sectionSchema(sections);
    const artboards = p.artboards.map((b) => {
      if (b.kind === "design" || b.kind === "note") return b;
      const schema = b.id === id ? inferGenerativeSchema(b.source) : enrichSchema(b.source);
      const extra =
        b.id === id
          ? schema
          : b.page
            ? { ...pickThemeFields(schema), ...structural }
            : {};
      const mergedSchema = { ...b.tweakSchema, ...extra };
      const nextBoard = { ...b, tweakSchema: mergedSchema, tweaks: { ...b.tweaks, ...schemaToMap(extra) } };
      return paintTweaks(nextBoard, resolveBoardTweaks({ theme, sections, componentTweaks: p.componentTweaks ?? {} }, nextBoard), files);
    });
    const source = artboards.find((b) => b.id === id);
    if (source) {
      theme = { ...theme, ...pickThemeValues(source.tweaks) };
    }
    set({
      project: touch({
        ...p,
        theme,
        themeSchema,
        sections: p.sections ?? defaultSections(),
        artboards,
        themeUndo: [...(p.themeUndo ?? []), snap].slice(-40),
        themeRedo: [],
      }),
    });
    get().persist();
  },

  applyAcrossCanvas: (id) => {
    get().pushOverride(id, "look");
    const p = get().project;
    if (!p) return;
    const board = p.artboards.find((b) => b.id === id);
    if (!board) return;
    const files = filesFromList(p.files);
    const mapped = p.artboards.map((b) => {
      if (b.id === id || b.kind === "dc") return b;
      const next = mapAcrossCanvas(board.tweaks, b.tweaks);
      return paintTweaks({ ...b, unlinked: (b.unlinked ?? []).filter((k) => k !== "look") }, next, files);
    });
    set({
      project: touch({
        ...p,
        artboards: mapped,
      }),
    });
    get().persist();
  },

  setCanvasPrefs: (patch) => {
    const p = get().project;
    if (!p) return;
    set({
      project: touch({
        ...p,
        canvasPrefs: { ...DEFAULT_CANVAS_PREFS, ...(p.canvasPrefs ?? {}), ...patch },
      }),
    });
    get().persist();
  },

  unlinkTweak: (id, key) => {
    const p = get().project;
    if (!p) return;
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) => {
          if (b.id !== id) return b;
          const sec = parseSectionKey(key);
          if (sec) {
            return { ...b, unlinkedSections: [...new Set([...(b.unlinkedSections ?? []), sec.id])] };
          }
          // A Look is a pack (accent, paper, ink, glow): unlinking it detaches the
          // whole pack so "keep this page different" really keeps it different.
          const keys = key === "look" ? [key, ...LOOK_PACK_KEYS] : [key];
          return { ...b, unlinked: [...new Set([...(b.unlinked ?? []), ...keys])] };
        }),
      }),
    });
    get().persist();
  },

  pushOverride: (id, key) => {
    const p = get().project;
    if (!p) return;
    const board = p.artboards.find((b) => b.id === id);
    if (!board) return;
    const files = filesFromList(p.files);
    const snap = snapshotTheme(p);
    const sec = parseSectionKey(key);
    let theme = { ...(p.theme ?? {}) };
    let sections = { ...(p.sections ?? {}) };
    let componentTweaks = { ...(p.componentTweaks ?? {}) };
    let artboards = p.artboards;
    if (sec) {
      const value = board.tweaks[key];
      if (value !== undefined) sections = applySectionPatch(sections, sec.id, sec.prop, value);
      artboards = artboards.map((b) => ({
        ...b,
        unlinkedSections: (b.unlinkedSections ?? []).filter((s) => s !== sec.id),
      }));
    } else if (board.kind === "dc" && board.dcPath) {
      componentTweaks = { ...componentTweaks, [board.dcPath]: { ...board.tweaks } };
      artboards = artboards.map((b) => ({
        ...b,
        unlinked: (b.unlinked ?? []).filter((k) => k !== key && k !== "*component"),
      }));
    } else {
      const keys = key === "look" ? [key, ...LOOK_PACK_KEYS] : [key];
      for (const k of keys) {
        if (board.tweaks[k] !== undefined) theme = { ...theme, [k]: board.tweaks[k] };
      }
      artboards = artboards.map((b) => ({
        ...b,
        unlinked: (b.unlinked ?? []).filter((k) => !keys.includes(k)),
      }));
    }
    const painted = propagate({ ...p, artboards, theme, sections, componentTweaks }, files, theme, sections, componentTweaks);
    set({
      project: touch({
        ...p,
        theme,
        sections,
        componentTweaks,
        artboards: painted,
        themeUndo: [...(p.themeUndo ?? []), snap].slice(-40),
        themeRedo: [],
      }),
    });
    get().persist();
  },

  moveSharedSection: (id, sectionId) => {
    const p = get().project;
    if (!p) return;
    const board = p.artboards.find((b) => b.id === id);
    if (!board || isSectionUnlinked(board, sectionId)) return;
    const snap = snapshotTheme(p);
    const sections = moveSectionUp(p.sections ?? defaultSections(), sectionId);
    const files = filesFromList(p.files);
    const theme = p.theme ?? defaultThemeTweaks();
    const componentTweaks = p.componentTweaks ?? {};
    set({
      project: touch({
        ...p,
        sections,
        artboards: propagate(p, files, theme, sections, componentTweaks),
        themeUndo: [...(p.themeUndo ?? []), snap].slice(-40),
        themeRedo: [],
      }),
    });
    get().persist();
  },

  addComment: (id, comment) => {
    const p = get().project;
    if (!p) return;
    const pin: PinComment = {
      ...comment,
      id: nanoid(8),
      createdAt: Date.now(),
    };
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) =>
          b.id === id ? { ...b, comments: [...b.comments, pin] } : b,
        ),
      }),
    });
    get().persist();
  },

  resolveComment: (artboardId, commentId) => {
    const p = get().project;
    if (!p) return;
    set({
      project: touch({
        ...p,
        artboards: p.artboards.map((b) =>
          b.id === artboardId
            ? {
                ...b,
                comments: b.comments.map((c) =>
                  c.id === commentId ? { ...c, resolved: true, queued: false } : c,
                ),
              }
            : b,
        ),
      }),
    });
    get().persist();
  },

  applySelection: (artboardId, sel) => {
    const p = get().project;
    if (!p) return;
    set({
      project: {
        ...p,
        selectedArtboardId: artboardId,
        selectedSelector: sel.selector,
        selectedPath: sel.path,
        selectedTag: sel.tag,
        selectedHtml: sel.html,
        selectedText: sel.text,
        selectedStyles: sel.styles,
      },
    });
  },

  snapshot: (label) => {
    const p = get().project;
    if (!p) return;
    set({
      project: touch({
        ...p,
        versions: [
          {
            id: nanoid(8),
            label,
            createdAt: Date.now(),
            // Shared references: storage writes each distinct board once, not once per snapshot.
            ...slice(p),
            artboards: p.artboards.map(forSnapshot),
          },
          ...p.versions,
        ].slice(0, 40),
      }),
    });
    get().persist();
  },

  restoreVersion: (versionId) => {
    const p = get().project;
    if (!p) return;
    const v = p.versions.find((x) => x.id === versionId);
    if (!v) return;
    set({
      project: touch({
        ...p,
        artboards: restoreBoards(v.artboards, p.artboards),
        files: v.files,
        theme: v.theme ?? p.theme,
        sections: v.sections ?? p.sections,
        componentTweaks: v.componentTweaks ?? p.componentTweaks,
      }),
    });
    get().persist();
  },

  addMessage: (role, content) => {
    const p = get().project;
    if (!p) return "";
    const id = nanoid(10);
    set({
      project: touch({
        ...p,
        messages: [...p.messages, { id, role, content, createdAt: Date.now() }],
      }),
    });
    return id;
  },

  setMessage: (id, content, usage) => {
    const p = get().project;
    if (!p) return;
    set({
      project: {
        ...p,
        messages: p.messages.map((m) => (m.id === id ? { ...m, content, ...(usage ? { usage } : {}) } : m)),
      },
    });
  },

  applyParsed: (parsed, streaming) => {
    const p = get().project;
    if (!p) return [];
    let artboards = [...p.artboards];
    const files = [...p.files];
    const changedDc: string[] = [];
    const failures: EditFailure[] = [];

    for (const { target, edits } of parsed.edits) {
      const board = findBoard(artboards, target) ?? artboards.find((b) => b.id === p.selectedArtboardId && !target);
      const path = board?.dcPath ?? target;
      const at = files.findIndex((f) => f.path === path);
      if (!board && at < 0) {
        failures.push({ board: target, errors: ["no such artboard or file"] });
        continue;
      }
      const res = editElided(at >= 0 ? files[at]!.content : board!.source, edits);
      if (res.errors.length) failures.push({ board: board?.title ?? target, errors: res.errors });
      if (at >= 0) {
        files[at] = { ...files[at]!, content: res.source, updatedAt: Date.now() };
        if (path.endsWith(".dc.html")) changedDc.push(path);
      } else if (res.source !== board!.source) {
        const schema = boardSchema(board!.kind, res.source);
        artboards = artboards.map((b) =>
          b.id === board!.id
            ? {
                ...b,
                source: res.source,
                tweakSchema: { ...b.tweakSchema, ...schema },
                tweaks: { ...schemaToMap(schema), ...b.tweaks },
                error: null,
                version: b.version + 1,
              }
            : b,
        );
      }
    }

    for (const write of parsed.dcWrites) {
      const path = write.path.endsWith(".dc.html") ? write.path : `${write.path}.dc.html`;
      const row = { path, content: write.source, updatedAt: Date.now() };
      const idx = files.findIndex((x) => x.path === path);
      if (idx >= 0) files[idx] = row;
      else files.push(row);
      changedDc.push(path);
      if (write.mount) {
        const map = filesFromList(files);
        const flat = flattenAllSafe(path, map);
        const tweaks = tweakMapFromSchema(flat.schema);
        const existing = artboards.find((b) => b.dcPath === path || b.title === write.title);
        if (existing) {
          artboards = artboards.map((b) =>
            b.id === existing.id
              ? {
                  ...b,
                  title: write.title,
                  kind: "dc" as const,
                  source: flat.html,
                  width: write.width,
                  height: write.height,
                  tweaks: { ...tweaks, ...b.tweaks },
                  tweakSchema: schemaToTweakSchema(flat.schema),
                  dcPath: path,
                  dcProps: { ...tweaks, ...b.dcProps },
                  status: streaming ? "streaming" : "ready",
                  error: flat.error ?? null,
                  version: b.version + 1,
                }
              : b,
          );
        } else {
          const pos = layoutNewArtboards(artboards, [
            { title: write.title, kind: "dc", width: write.width, height: write.height, source: "" },
          ])[0];
          artboards.push({
            id: nanoid(8),
            title: write.title,
            kind: "dc",
            source: flat.html,
            x: pos?.x ?? 80,
            y: pos?.y ?? 80,
            width: write.width,
            height: write.height,
            tweaks,
            tweakSchema: schemaToTweakSchema(flat.schema),
            comments: [],
            error: flat.error ?? null,
            status: streaming ? "streaming" : "ready",
            autoFixed: false,
            version: 1,
            dcPath: path,
            dcProps: tweaks,
          });
        }
      }
    }

    for (const setp of parsed.dcSetProps) {
      if (!setp.path) continue;
      if (setp.instance) {
        artboards = artboards.map((b) => {
          if (b.id !== setp.instance && b.title !== setp.instance) return b;
          const nextProps = { ...(b.dcProps ?? b.tweaks), ...setp.props };
          return { ...b, tweaks: nextProps, dcProps: nextProps };
        });
        const board = artboards.find((b) => b.id === setp.instance || b.title === setp.instance);
        if (board?.dcPath) changedDc.push(board.dcPath);
      } else {
        const idx = files.findIndex((f) => f.path === setp.path);
        if (idx >= 0) {
          files[idx] = {
            ...files[idx],
            content: setFileProps(files[idx].content, setp.props),
            updatedAt: Date.now(),
          };
          changedDc.push(setp.path);
        }
      }
    }

    for (const incoming of parsed.artboards) {
      const existing = artboards.find((b) => b.title === incoming.title);
      // Re-parsing the stream yields finished boards again; leave those alone.
      if (existing && existing.source === incoming.source && existing.status === "ready") continue;
      const schema = boardSchema(incoming.kind, incoming.source);
      if (existing) {
        artboards = artboards.map((b) =>
          b.id === existing.id
            ? {
                ...b,
                source: incoming.source,
                kind: incoming.kind,
                width: incoming.width,
                height: incoming.height,
                tweakSchema: schema,
                tweaks: { ...schemaToMap(schema), ...b.tweaks },
                status: streaming ? "streaming" : "ready",
                error: null,
                version: b.version + 1,
                dcPath: incoming.dcPath ?? b.dcPath,
                dcProps: incoming.dcProps ?? b.dcProps,
              }
            : b,
        );
      } else {
        const pos = layoutNewArtboards(artboards, [incoming])[0]!;
        artboards.push({
          id: nanoid(8),
          title: incoming.title,
          kind: incoming.kind,
          source: incoming.source,
          x: pos.x,
          y: pos.y,
          width: incoming.width,
          height: incoming.height,
          tweaks: schemaToMap(schema),
          tweakSchema: schema,
          comments: [],
          error: null,
          status: streaming ? "streaming" : "ready",
          autoFixed: false,
          version: 1,
          dcPath: incoming.dcPath,
          dcProps: incoming.dcProps,
        });
      }
    }
    if (!streaming) {
      artboards = artboards.map((b) => (b.status === "streaming" ? { ...b, status: "ready" } : b));
    }
    for (const id of parsed.resolveCommentIds) {
      artboards = artboards.map((b) => ({
        ...b,
        comments: b.comments.map((c) => (c.id === id ? { ...c, resolved: true, queued: false } : c)),
      }));
    }
    for (const f of parsed.files) {
      const idx = files.findIndex((x) => x.path === f.path);
      const row = { path: f.path, content: f.content, updatedAt: Date.now() };
      if (idx >= 0) files[idx] = row;
      else files.push(row);
      if (f.path.endsWith(".dc.html")) changedDc.push(f.path);
    }

    if (changedDc.length) {
      artboards = recompileDcArtboards(artboards, files, changedDc);
    }

    set({ project: touch({ ...p, artboards, files }) });
    if (!streaming) get().persist();
    return failures;
  },

  writeFile: (path, content) => {
    const p = get().project;
    if (!p) return;
    const files = [...p.files];
    const idx = files.findIndex((f) => f.path === path);
    const row = { path, content, updatedAt: Date.now() };
    if (idx >= 0) files[idx] = row;
    else files.push(row);
    const artboards = path.endsWith(".dc.html")
      ? recompileDcArtboards(p.artboards, files, [path])
      : p.artboards;
    set({ project: touch({ ...p, files, artboards }) });
    get().persist();
  },

  placeDc: (path, at) => {
    const p = get().project;
    if (!p) return null;
    const map = filesFromList(p.files);
    const flat = flattenAllSafe(path, map);
    const schema = flat.schema;
    const tweaks = tweakMapFromSchema(schema);
    const id = nanoid(8);
    const preview = schema.preview ?? { width: 960, height: 640 };
    const laid = layoutNewArtboards(p.artboards, [
      { title: schema.name, kind: "dc", width: preview.width, height: preview.height, source: "" },
    ])[0];
    const pos = at ?? laid ?? { x: 80, y: 80 };
    const board: Artboard = {
      id,
      title: schema.name || path.replace(/\.dc\.html$/i, ""),
      kind: "dc",
      source: flat.html,
      x: pos.x,
      y: pos.y,
      width: preview.width,
      height: preview.height,
      tweaks,
      tweakSchema: schemaToTweakSchema(schema),
      comments: [],
      error: flat.error ?? null,
      status: "ready",
      autoFixed: false,
      version: 1,
      dcPath: path,
      dcProps: tweaks,
    };
    const z = get().view.zoom;
    set({
      view: { zoom: z, panX: 48 - pos.x * z, panY: 48 - pos.y * z },
      project: touch({
        ...p,
        artboards: [...p.artboards, board],
        selectedArtboardId: id,
      }),
    });
    get().persist();
    return id;
  },

  mergeRemote: (boards, deleted, seq) => {
    const p = get().project;
    if (!p) return;
    lastPush = 0; // each agent change is its own undo step, however quickly it follows
    const files = [...p.files];
    const changedDc: string[] = [];
    let artboards = p.artboards.filter((b) => !deleted.includes(b.id));
    for (const r of boards) {
      const now = artboards.find((b) => b.id === r.id);
      const isDc = r.kind === "dc" && Boolean(r.dcPath);
      if (isDc) {
        const at = files.findIndex((f) => f.path === r.dcPath);
        if (files[at]?.content !== r.source) {
          const row = { path: r.dcPath!, content: r.source, updatedAt: Date.now() };
          if (at >= 0) files[at] = row;
          else files.push(row);
          changedDc.push(r.dcPath!);
        }
      }
      const { id, title, kind, x, y, width, height, tweakSchema, dcPath, path } = r;
      const base = { id, title, kind, x, y, width, height, tweakSchema, dcPath, path };
      if (now) {
        // Keep the same object when nothing differs, so knobs and frames are not disturbed.
        const tweaks = mapsEqual(now.tweaks, r.tweaks) ? now.tweaks : r.tweaks;
        const redraw = !isDc && now.source !== r.source;
        const next: Artboard = {
          ...now,
          ...base,
          tweaks,
          ...(redraw ? { source: r.source, version: now.version + 1, error: null, status: "ready" as const } : {}),
          comments: now.comments.map((c) => {
            const settled = r.comments.find((o) => o.id === c.id)?.resolved;
            return settled && !c.resolved ? { ...c, resolved: true, queued: false } : c;
          }),
        };
        artboards = artboards.map((b) => (b.id === id ? next : b));
      } else {
        artboards = [
          ...artboards,
          {
            ...base,
            source: r.source,
            tweaks: r.tweaks,
            comments: r.comments.map((c) => ({ ...c, x: 40, y: 40, createdAt: Date.now() })),
            error: null,
            status: "ready",
            autoFixed: false,
            version: 1,
            dcProps: isDc ? r.tweaks : undefined,
          },
        ];
        if (isDc) changedDc.push(r.dcPath!);
      }
    }
    if (changedDc.length) artboards = recompileDcArtboards(artboards, files, changedDc);
    const selected = deleted.includes(p.selectedArtboardId ?? "") ? null : p.selectedArtboardId;
    set({
      project: touch({
        ...p,
        artboards,
        files: changedDc.length ? files : p.files,
        selectedArtboardId: selected,
        hubSeq: Math.max(p.hubSeq ?? 0, seq),
      }),
    });
    get().persist();
  },

  setBusy: (busy) => {
    turnRecorded = false;
    set({ busy });
  },
}));

const designKey = (b: Artboard) => [b.source, b.title, b.x, b.y, b.width, b.height, b.tweaks] as unknown[];

/** Undo history: any change to the design is recorded; frame status and selection are not. */
let lastPush = 0;
let turnRecorded = false;
useStudio.subscribe((now, before) => {
  const a = before.project;
  const b = now.project;
  if (!a || !b || a === b || a.id !== b.id || now.readOnly || now.past !== before.past) return;
  if (a.artboards === b.artboards && a.files === b.files && a.theme === b.theme) return;
  const same =
    a.files === b.files &&
    a.artboards.length === b.artboards.length &&
    a.artboards.every((x, i) => {
      const y = b.artboards[i]!;
      return x === y || (x.id === y.id && designKey(x).every((v, k) => v === designKey(y)[k]));
    });
  if (same) return;
  const t = Date.now();
  // A drag, a slider or one agent turn is a single step.
  const joined = now.past.length > 0 && (t - lastPush < 600 || (now.busy && turnRecorded));
  turnRecorded = now.busy;
  lastPush = t;
  if (!joined) useStudio.setState({ past: [...now.past, slice(a)].slice(-60), future: [] });
  else if (now.future.length) useStudio.setState({ future: [] });
});

if (typeof window !== "undefined") {
  // Closing the tab must not lose the last half second.
  window.addEventListener("pagehide", () => void useStudio.getState().flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void useStudio.getState().flush();
  });
}

function forSnapshot(b: Artboard): Artboard {
  return b.tweakUndo?.length || b.tweakRedo?.length ? { ...b, tweakUndo: [], tweakRedo: [] } : b;
}

/** Agents refer to a board by id or by title. */
export function findBoard(boards: Artboard[], target: string): Artboard | undefined {
  const t = target.trim().toLowerCase();
  return boards.find((b) => b.id === target) ?? boards.find((b) => b.title.trim().toLowerCase() === t);
}

export type { Edit };

function recompileDcArtboards(
  artboards: Artboard[],
  files: Project["files"],
  changedPaths: string[],
): Artboard[] {
  const map = filesFromList(files);
  const affected = new Set<string>();
  for (const path of changedPaths) {
    for (const dep of dependentsOf(map, path)) affected.add(dep);
  }
  return artboards.map((b) => {
    if (b.kind !== "dc" || !b.dcPath || !affected.has(b.dcPath)) return b;
    const flat = flattenAllSafe(b.dcPath, map, b.dcProps ?? b.tweaks);
    return {
      ...b,
      source: flat.html,
      tweakSchema: schemaToTweakSchema(flat.schema),
      version: b.version + 1,
      error: flat.error ?? null,
      status: b.status === "streaming" ? "streaming" : flat.error ? "error" : "ready",
    };
  });
}

function pickThemeFields(schema: TweakSchema): TweakSchema {
  const out: TweakSchema = {};
  for (const k of THEME_KEYS) {
    if (schema[k]) out[k] = schema[k]!;
  }
  return out;
}

function pickThemeValues(tweaks: TweakMap): TweakMap {
  const out: TweakMap = {};
  for (const k of THEME_KEYS) {
    if (tweaks[k] !== undefined) out[k] = tweaks[k]!;
  }
  return out;
}
