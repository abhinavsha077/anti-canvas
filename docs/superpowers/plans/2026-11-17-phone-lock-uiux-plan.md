# Phone Lock (Arc Secure) UI/UX Suite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete, production-grade 10-artboard UI/UX master suite for Phone Lock (Arc Secure) inside Anti-Canvas, with interactive stealth covers, genuine/decoy vaults, app lock, crypto health, tablet split-pane, web companion, and live generative tweak knobs for instant click-review.

**Architecture:** Create a dedicated project generator (`src/lib/phonelock-demo.ts`) defining 10 self-contained, responsive, interactive HTML5/CSS3/JS artboards with embedded `<script type="application/atelier-tweaks">` schemas. Wire it into the Anti-Canvas studio hydration pipeline (`src/lib/store.ts`) and project switcher UI (`src/components/studio/Toolbar.tsx`), and verify end-to-end via automated tests and browser verification.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS, Zustand store, Anti-Canvas postMessage Tweak Protocol, HTML5 Canvas / SVG, Vitest.

## Global Constraints
- Target workspace: `t:\ArcX\anti-canvas`
- All artboards must support live theme/tweak syncing via `postMessage` (`atelier-tweaks-update`).
- Palettes must support `cyber`, `obsidian`, `stealth`, and `titanium`.
- Disguise triggers must match PRD: Calculator `1337=` (genuine) and `9999=` (decoy); Radio tuner slider `133.7 MHz`.
- Clean TypeScript compilation (`pnpm build` or `tsc --noEmit`) without type errors.

---

### Task 1: Phone Lock Artboard Engine & Screen Templates
**Files:**
- Create: `src/lib/phonelock-demo.ts`
- Test: `tests/phonelock-artboards.test.ts`

**Interfaces:**
- Produces: `export function createPhoneLockProject(id?: string): Project`
- Produces individual artboard HTML strings: `ONBOARDING_SCREEN`, `COVER_SCREEN`, `VAULT_SCREEN`, `VIEWER_SCREEN`, `DECOY_SCREEN`, `APPLOCK_SCREEN`, `HEALTH_SCREEN`, `TRANSFER_SCREEN`, `TABLET_SCREEN`, `WEB_SCREEN`.

- [ ] **Step 1: Write test validating Phone Lock project generation and 10 artboard contracts**
- [ ] **Step 2: Run test to verify it fails (module not found)**
- [ ] **Step 3: Implement `src/lib/phonelock-demo.ts` with all 10 high-fidelity interactive screens and tweak schemas**
- [ ] **Step 4: Run test to verify it passes**

---

### Task 2: Store Hydration & Project Switcher Integration
**Files:**
- Modify: `src/lib/store.ts`
- Modify: `src/components/studio/Toolbar.tsx`
- Modify: `src/components/studio/LibraryPanel.tsx`
- Test: `tests/phonelock-store.test.ts`

**Interfaces:**
- Consumes: `createPhoneLockProject` from `src/lib/phonelock-demo.ts`
- Modifies: `useStudio.hydrate` to recognize `"phonelock"` and `"arc-secure"` project IDs and auto-seed if not present.
- Modifies: `Toolbar.tsx` to include quick-switch pills between "Northbound Demo" and "Phone Lock (Arc Secure)".

- [ ] **Step 1: Write test for store hydration of 'phonelock' project**
- [ ] **Step 2: Run test to verify failure**
- [ ] **Step 3: Update `store.ts`, `Toolbar.tsx`, and `LibraryPanel.tsx`**
- [ ] **Step 4: Run test to verify passing**

---

### Task 3: Interactive Micro-Interactions & Tweak Binding Verification
**Files:**
- Test: `tests/phonelock-tweaks.test.ts`

**Interfaces:**
- Consumes: Tweak engine from `src/lib/tweaks.ts` and artboards from `src/lib/phonelock-demo.ts`
- Verifies: `applyTweaksToSource` correctly mutates CSS custom properties (`--tweak-accent`, `--tweak-paper`, `--tweak-ink`) and data attributes (`data-cover-type`, `data-vault-mode`, `data-density`) across all 10 artboards.

- [ ] **Step 1: Write comprehensive tweak mutation tests**
- [ ] **Step 2: Run test to verify tweak mapping integrity**
- [ ] **Step 3: Fix any syntax or CSS selector edge cases in artboard sources**

---

### Task 4: Full Build & End-to-End Verification
**Files:**
- Test: Run `pnpm build` or `pnpm test`

- [ ] **Step 1: Run TypeScript compiler and unit tests**
- [ ] **Step 2: Verify zero regression in existing Anti-Canvas components**
- [ ] **Step 3: Launch preview or test artboard rendering**
