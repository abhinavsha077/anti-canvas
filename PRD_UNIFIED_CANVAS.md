# 📋 Product Requirements Document (PRD): Anti-Canvas

**Project Name:** Anti-Canvas (Unified Multi-Agent Design & Code Canvas)  
**Version:** 1.0.0-PROPOSAL  
**Author:** Antigravity AI Engineering & Research  
**Status:** Approved for Implementation  
**Target Repository:** `t:\ArcX\anti-canvas`  

---

## 1. Product Vision & Value Proposition

### 1.1 The Problem
Today's AI coding and visual prototyping tools exist in proprietary silos:
* **Claude Design** produces outstanding visual prototypes, multi-artboard layouts, and generative sliders, but is locked into Anthropic's web chat and Claude ecosystem.
* **OpenAI Canvas** pioneered selection-aware partial diffing, inline comments, and document co-editing, but is locked inside ChatGPT and Codex web.
* **Google Antigravity** provides unmatched local-first agent orchestration, terminal tools, and generative UI widgets, but lacks an infinite multi-artboard visual canvas where humans and agents co-design in real time.
* **Developers & Agencies** are forced to choose one ecosystem, cannot switch agents mid-workflow, and frequently receive "AI slop" due to lack of component engine integration.

### 1.2 The Solution: Anti-Canvas
**Anti-Canvas** is an open-source, local-first, agent-agnostic workspace that merges the best of **Claude Design** (infinite visual canvas, multi-artboards, generative sliders, design-sync) with **OpenAI Canvas** (selective line-level diffing, living document co-editing, inline annotations) and **Google Antigravity** (deep agentic execution, sidecars, MCP tools).

Anti-Canvas exposes a **unified MCP server and WebSocket bus**, enabling:
1. **Google Antigravity**, **Claude Code**, and **OpenAI Codex** to simultaneously read, inspect, and edit the exact same visual canvas and code documents.
2. Direct querying and injection of **12,000+ verified production components** via **21st.dev (`twentyone-mcp`)**.
3. Real-time human-in-the-loop interaction (adjusting generative tweak knobs, clicking to comment, editing code directly) with instant agent awareness.
4. Total freedom to run with local models, open APIs, or private LLM gateways without vendor lock-in.

---

## 2. User Personas & Use Cases

### 2.1 Personas
1. **The Full-Stack Architect:** Uses Claude Code for high-level architecture, Antigravity for automated testing and sidecar validation, and Codex for fast backend logic—all updating a single shared visual interface.
2. **The Product Designer / Front-End Engineer:** Iterates on design systems, visual fidelity, and multi-device viewports using natural language and direct manipulation sliders without writing boilerplate CSS.
3. **The Autonomous Workflow Orchestrator:** Scripts automated pipelines (e.g., via Antigravity workflows or custom Python scripts) that generate 10 UI variants, runs visual QA via headless browser subagents, and outputs a tested, deployable React app.

### 2.2 Core User Stories
* *As a developer using Antigravity*, I want to prompt my agent to *"Build a SaaS billing dashboard with 21st.dev components"*, and have it mount 3 live artboards (mobile, tablet, desktop) inside Anti-Canvas that I can tweak immediately.
* *As a designer using Claude Code*, I want to run `/design-sync` to import our Figma tokens, and then have Claude generate new UI screens adhering strictly to those tokens.
* *As an engineer reviewing code*, I want to select a specific 15-line function in the Canvas code view and ask Codex to *"optimize this async query"*, having it replace only those 15 lines without regenerating the rest of the file.

---

## 3. Product Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Anti-Canvas Ecosystem                           │
└────────────────────────────────────────────────────────────────────────┘

  [ Google Antigravity ]     [ Claude Code CLI ]     [ OpenAI Codex CLI ]
            │                         │                       │
            │ (MCP Protocol)          │ (MCP Protocol)        │ (MCP Protocol)
            ▼                         ▼                       ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   Anti-Canvas Hub (Local Node/Fastify)                  │
├────────────────────────────────────────────────────────────────────────┤
│  • MCP Server Bridge (Exposes canvas tools to all agents)              │
│  • WebSocket / SSE Server (Real-time bi-directional event bus)         │
│  • State Manager & Snapshot Store (JSON / CRDT / Undo-Redo tree)       │
│  • Selective Diff Engine (Character & line-level patch resolver)       │
│  • 21st.dev Integration Layer (@21st-dev/cli + search + install)       │
│  • File Syncer (Bi-directional sync with local filesystem workspace)   │
└────────────────────────────────────┬───────────────────────────────────┘
                                     │ (Local IPC / WebSocket)
                                     ▼
┌────────────────────────────────────────────────────────────────────────┐
│                  Anti-Canvas Studio (Next.js / Vite SPA)               │
├───────────────────────┬────────────────────────┬───────────────────────┤
│  Left Rail:           │  Center Studio:        │  Right Rail:          │
│  • Agent Chat & Logs  │  • Infinite Pan/Zoom   │  • Generative Tweaks  │
│  • Artboard Navigator │  • Multi-Artboards     │  • Design Tokens      │
│  • Revision History   │  • Dual View (Preview  │  • Component Inspector│
│  • Model / Mode Switch│    vs Monaco Editor)   │  • 21st.dev Palette   │
│                       │  • Opaque Iframe Box   │  • Export Center      │
└───────────────────────┴────────────────────────┴───────────────────────┘
```

---

## 4. Key Functional Specifications

### 4.1 Infinite Multi-Artboard Canvas (Claude Design Parity)
* **Infinite Pan & Zoom:** Smooth 60fps canvas navigation with mouse wheel, trackpad pinch, and minimap navigation.
* **Multi-Viewport Presets:** Instant generation of responsive artboard clusters:
  - Mobile: `375 x 812` (iPhone standard)
  - Tablet: `768 x 1024` (iPad standard)
  - Desktop: `1440 x 900` (MacBook standard)
  - Custom / Responsive Fluid frame
* **Streaming Render Engine:** Canvas mounts placeholder artboards immediately when an agent emits opening tags, displaying live streaming code and skeleton animations before full load.
* **Direct Manipulation (Inspect / Comment / Edit):**
  - **Inspect Mode:** Hover over any rendered DOM element in an artboard to inspect its computed styles, Tailwind classes, and React props.
  - **Comment Mode:** Pin sticky comment pins directly to visual elements. Agents read pin coordinates and feedback to make targeted visual revisions.
  - **Edit Mode:** Click any text node to edit copy directly in the preview, automatically syncing changes back to the source code.

### 4.2 Living Code Editor & Selective Diffing (OpenAI Canvas Parity)
* **Integrated Monaco Editor:** Side-by-side or tabbed view showing the live source code for any selected artboard.
* **Selection-Aware Targeted Edits:**
  - Highlighting a block of code triggers an inline floating toolbar: *"Rewrite"*, *"Optimize"*, *"Explain"*, *"Add Logs"*.
  - When the agent responds, it generates only the targeted replacement diff. The editor animates the replacement without touching the rest of the file.
* **Synthetic Inline Annotations:** Agents can insert inline suggestion badges directly on line gutters (warnings, performance tips, accessibility issues) with one-click *"Apply Fix"*.
* **Time-Travel Versioning:** Comprehensive history scrubber allowing rollback to any past turn or manual keystroke state.

### 4.3 Generative "Tweaks" (Design Knobs Engine)
* **Declarative Tweak Schema:** When an agent designs a component, it exports a tweak manifest:
  ```json
  {
    "tweaks": [
      { "id": "borderRadius", "label": "Card Corner Radius", "type": "range", "min": 0, "max": 24, "default": 12, "unit": "px" },
      { "id": "accentColor", "label": "Primary Accent", "type": "color", "default": "#6366f1" },
      { "id": "showBadge", "label": "Show 'Pro' Badge", "type": "boolean", "default": true }
    ]
  }
  ```
* **Real-Time Parameter Injection:** Adjusting a tweak slider instantly updates CSS variables and React props in the live iframe via `postMessage` with zero latency and zero LLM cost.

### 4.4 21st Component Engine Integration (`twentyone-mcp`)
* **Built-in Component Browser:** Integrated drawer inside Anti-Canvas allowing users and agents to browse and search 12,000+ shadcn/React components.
* **Direct Agent Query Tooling:** Agents call `canvas_search_21st(query)` and receive verified code, dependencies, and Tailwind classes.
* **Automatic Dependency Resolution:** When a 21st component uses Lucide icons or Radix primitives, the sandbox automatically resolves the import maps.

### 4.5 Security & Sandbox Isolation
* **Opaque Origin Iframe:** Sandboxes run with `sandbox="allow-scripts"` (strictly omitting `allow-same-origin` to isolate host storage, cookies, and tokens).
* **Strict CSP:**
  - `script-src 'self' 'unsafe-eval' https://unpkg.com https://cdn.jsdelivr.net https://www.gstatic.com`
  - `connect-src 'self' data: blob:`
  - `frame-ancestors 'self'`
* **Self-Healing Runtime Loop:** If an iframe encounters an unhandled React crash or JS syntax error:
  1. The iframe's `window.onerror` intercepts the exception and stack trace.
  2. The error payload is forwarded through `postMessage` to the Anti-Canvas Hub.
  3. The Hub invokes a background agent auto-fix turn: *"Fix this runtime error: TypeError: cannot read properties of undefined (reading 'map')"*.
  4. The agent updates the code and the artboard recovers seamlessly.

---

## 5. Multi-Agent Interoperability & MCP Specification

Anti-Canvas exposes a standardized **Model Context Protocol (MCP)** server so any coding agent can discover and invoke canvas tools natively.

### 5.1 Exposed MCP Tools

```json
[
  {
    "name": "canvas_create_artboard",
    "description": "Create a new visual design artboard on the Anti-Canvas studio.",
    "parameters": {
      "type": "object",
      "properties": {
        "title": { "type": "string", "description": "Title of the artboard (e.g. 'Hero Section - Desktop')" },
        "viewport": { "type": "string", "enum": ["mobile", "tablet", "desktop", "custom"] },
        "width": { "type": "number", "default": 1440 },
        "height": { "type": "number", "default": 900 },
        "code": { "type": "string", "description": "Self-contained React or HTML/Tailwind component code." },
        "tweaks": { "type": "array", "description": "Optional list of interactive tweak slider definitions." }
      },
      "required": ["title", "code"]
    }
  },
  {
    "name": "canvas_patch_block",
    "description": "Apply a selective diff or partial update to a specific line range or selector in an artboard.",
    "parameters": {
      "type": "object",
      "properties": {
        "artboard_id": { "type": "string" },
        "target_range": {
          "type": "object",
          "properties": {
            "start_line": { "type": "number" },
            "end_line": { "type": "number" }
          }
        },
        "replacement_code": { "type": "string" }
      },
      "required": ["artboard_id", "replacement_code"]
    }
  },
  {
    "name": "canvas_get_state",
    "description": "Get active artboard DOM structure, console logs, error states, and user tweak values.",
    "parameters": {
      "type": "object",
      "properties": {
        "artboard_id": { "type": "string" }
      },
      "required": ["artboard_id"]
    }
  },
  {
    "name": "canvas_search_components",
    "description": "Query 21st.dev library for production-grade shadcn/React UI blocks.",
    "parameters": {
      "type": "object",
      "properties": {
        "query": { "type": "string" },
        "category": { "type": "string" }
      },
      "required": ["query"]
    }
  }
]
```

---

## 6. Implementation Strategies: Fork vs. Clean-Room

### Option A: The Fast Fork Strategy (Recommended for Rapid Launch)
* **Base:** Fork **`liush2yuxjtu/atelier`** (MIT License).
* **What Atelier already has:**
  - Infinite zoom/pan multi-artboard canvas in React/Next.js.
  - Streaming `<artboard>` parser and opaque iframe sandbox.
  - Generative tweak engine and export module (HTML, PNG, ZIP, PPTX).
* **What we add to create Anti-Canvas:**
  1. **Decouple the backend:** Extract the proprietary client LLM loop into a local Fastify/Node hub.
  2. **Add MCP Server:** Embed a `@modelcontextprotocol/sdk` server inside the hub so Antigravity, Claude Code, and Codex can drive the canvas via MCP tools.
  3. **Add Monaco Code Canvas:** Add a split-screen code view with line-level diffing and gutter comment pins (adopting logic from `open-canvas`).
  4. **Wire 21st.dev MCP:** Connect `@21st-dev/cli` directly into the component drawer.

### Option B: The Modular Monorepo Clean Build
* **Stack:** Turborepo + Vite React SPA (Frontend) + Node.js TypeScript Fastify (Hub & MCP Server).
* **Pros:** Clean slate, zero technical debt from legacy chat UI, optimized for high concurrency multi-agent editing.
* **Cons:** Takes 2-3 weeks longer to recreate the infinite pan/zoom canvas and iframe sandbox from scratch.

**Recommended Strategy:** Proceed with **Option A+ (Accelerated Modular Fork)**. Leverage Atelier's proven canvas UI and sandbox primitives while re-architecting the backend as a decoupled, multi-agent MCP hub.

---

## 7. Phased Implementation Roadmap

### Phase 1: Environment Setup & Core Hub Scaffolding
- [x] Complete comparative research analysis (`RESEARCH_ANALYSIS.md`).
- [x] Author Product Requirements Document (`PRD_UNIFIED_CANVAS.md`).
- [ ] Initialize repository structure in `t:\ArcX\anti-canvas`.
- [ ] Set up Fastify Hub with WebSocket event bus and local file persistence.
- [ ] Implement the Anti-Canvas MCP Server with initial tool schemas (`canvas_create_artboard`, `canvas_get_state`).

### Phase 2: Canvas Studio & Sandbox Engine
- [ ] Integrate the infinite pan/zoom canvas viewport.
- [ ] Implement responsive multi-viewport presets (Mobile, Tablet, Desktop).
- [ ] Build the secure sandboxed iframe runner with typed `postMessage` protocol and nonce handshakes.
- [ ] Implement the runtime error interception and auto-fix loop.

### Phase 3: Generative Tweaks & 21st.dev Component Engine
- [ ] Implement the dynamic Generative Tweak inspector rail.
- [ ] Connect the 21st.dev (`twentyone-mcp`) search and retrieval pipeline.
- [ ] Inject Antigravity-compatible semantic CSS theme variables (`--background`, `--foreground`, `--card`, `--border`).

### Phase 4: Selective Code Diffing & Co-Editing (OpenAI Canvas Parity)
- [ ] Integrate Monaco / CodeMirror split editor with real-time bidirectional syncing.
- [ ] Implement selection-aware localized diff patching (partial rewrites).
- [ ] Implement gutter-anchored inline comments and review suggestion badges.
- [ ] Implement the time-travel versioning tree and snapshot rollbacks.

### Phase 5: Multi-Agent Testing & Production Hardening
- [ ] Verify simultaneous connections from **Google Antigravity**, **Claude Code**, and **OpenAI Codex**.
- [ ] End-to-end testing with complex multi-page apps and interactive components.
- [ ] Export pipelines (single HTML bundle, React component files, PNG screenshots, ZIP export).
- [ ] Final documentation and user guide.
