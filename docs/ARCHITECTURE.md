# Atelier architecture

Atelier is a Next.js App Router studio. The built-in chat loop lives in the browser tab, and the project is saved there (IndexedDB). The server passes chat to a model, stores share links, fetches pages for design extraction, and runs the **hub** that outside agents work through.

```
┌─────────────────────────────────────────────────────────────┐
│ Browser                                                     │
│  ChatPanel ──stream──► parse <artboard> tags                │
│       │                     │                               │
│       ▼                     ▼                               │
│  Zustand store ◄────── infinite canvas (pan/zoom)           │
│       │                     │                               │
│       │                     ▼                               │
│       │              Artboard iframe (sandbox=allow-scripts │
│       │              NO allow-same-origin → opaque origin)  │
│       │                     │ postMessage only              │
│       └─────────────────────┘                               │
│  Tweaks / Inspect / Comments apply live without a new turn  │
└──────────────────────────┬──────────────────────────────────┘
                           │ POST /api/chat  (BYOK key in body)
                           │ POST /api/complete (window.artifact)
                           │ POST /api/share
                           │ /api/canvas/sync + /events (live hub)
                           ▼
                     Next.js route handlers ◄── /api/mcp ◄── agents
```

## Agents and the hub

`src/server/canvas-hub.ts` mirrors the open project. A tab hands over its boards when it connects, pushes later changes (250 ms, only boards that changed), and listens on a server-sent event stream. An agent edits the mirror through `/api/mcp` (`src/server/mcp.ts`); the tab applies the change, draws it, and reports back, so the agent's reply says whether the board rendered. Changes made while no tab is open are held in `.data/hub-state.json` until a tab confirms it has saved them. `bin/mcp.mjs` forwards stdio clients to the same endpoint and keeps no state.

There is one hub per server process. Tabs that open the same project id share it and stay in step.

Every route passes `src/server/guard.ts`: local host names only, same origin only, JSON only. That stops other websites and sandboxed boards from calling the API.

### Showing who does what

The hub knows each MCP session by the client name it gave (`Actor`), and each `as` name on it as a worker of its own. Before a tool call changes or reads something it sends tabs an `act` event: who, what, which board, and a few text hints about where. `src/lib/agent/crew.ts` turns that into cursor movement, and `AgentCursors.tsx` draws the cursors in one layer above the boards, moved by a spring in a single `requestAnimationFrame` loop that stops when nothing moves.

Where exactly is something only the frame knows. For a read, the tab asks it (`locate`). For an edit, the frame patches the page first, then plays the difference (`src/lib/sandbox/show.ts`) and reports the places it touched (`shown`) so the cursor visits them in the same order. The page already holds the final state, and the agent gets its answer without waiting. A screenshot, an export or a click in the page ends the show first.

The hub also remembers which revision of a board each worker has seen. `canvas_write` over a board that another worker changed since is refused; `canvas_edit` is not, because its find text has to match anyway.

## Drawing without flashes

Jumps of the camera (fit, zoom buttons, a mouse wheel's notches, following an agent) glide through `src/lib/fly.ts`; a trackpad, a drag or a pinch moves it directly and cancels a glide.

The camera (`view`) is separate from the project, so panning and zooming moves one element and redraws no board. A page without scripts is patched in place inside its frame, which keeps scroll and focus. A page with scripts loads in a second hidden frame that takes over once ready. Tailwind CSS is generated in the studio and inserted as plain CSS.

## Model turns

`src/lib/agent/context.ts` describes the canvas once, in the newest message: one line per board (above 40 boards, only id and title for those the request is not about), the selection, open comments, and the source of the board in question. Old replies are sent without their code. The model answers with `<edit>` blocks for changes and `<artboard>` for new boards. `src/lib/agent/run.ts` applies each finished command once while the reply streams. If an edit does not match or a board stops loading, it asks for one repair.

## Sandbox protocol

Each artboard compiles to a `srcdoc` document. The host injects `src/lib/sandbox/runtime.ts`, a zero-dependency script that:

- reports `ready` / `loaded` / `error`
- applies `--tweak-*` CSS variables
- in edit/comment/inspect modes, hit-tests elements and emits `selected` / `comment-pin`
- paints itself to an image through an SVG `foreignObject` (html2canvas is the fallback)
- exposes `window.artifact.complete(prompt)` which RPCs to `/api/complete`

The envelope is `{ channel: "atelier", nonce, payload }`. The nonce is unique to each loaded document. The host accepts a message only from a frame it created, with that frame's nonce.

## Tweaks

Original wire format (not Anthropic's `EDITMODE` block):

```
/*@atelier-tweaks
{ "mood": { "type": "select", "control": "radio", "value": "saas", "options": ["editorial","saas","playful"], "structural": true } }
@atelier-tweaks*/
```

or `<script type="application/atelier-tweaks">`. The right rail generates **contextual** controls from the schema (radios, sliders, toggles, palette chips) labeled “Prepared for this design.” Changing a knob posts `apply-tweaks` into the iframe, which sets `data-*` attributes, swaps `[data-copy-for]` packs, shows/hides `[data-tweak-show]`, and counts `[data-tweak-count]` children — layout and copy restructure without regenerating the page. The Inspect tab remains the property inspector.

Project-level **theme** (`look`, `accent`, `paper`, `ink`) and **shared sections** still bind linked pages. **Apply across canvas** copies the active look pack. Canvas chrome has its own Global bar (theme / density / grid / snap / reduce motion), separate from Tweaks.

## Streaming

`parseStreaming` in `src/lib/agent/parse.ts` incrementally reads `<artboard>` and `<dc-write>` tags, including an unclosed last tag, and lays new boards out to the right of existing ones.

## Design Components

Reusable pieces are `.dc.html` files with an `application/atelier-dc` schema block, `{{prop}}` holes, `<dc-import>` children, and `<slot>` / `<dc-slot>`. The host (`src/lib/dc/`) parses the schema, builds an import graph, rejects cycles, and **flattens** a tree into ordinary HTML for the iframe and for export. Instance props live on the artboard (`dcPath` / `dcProps`); `setTweaks` for `kind === "dc"` updates those props and recompiles without rewriting the file. Changing a file hot-recompiles every dependent artboard. Full spec: [DC-PROTOCOL.md](DC-PROTOCOL.md).

## Import

`src/lib/import/index.ts` turns files into boards, in the browser (Import dialog, drop) or on the server (`canvas_import`, `src/server/import-path.ts`). A Claude design canvas is recognised by its `canvas.json`; its pages are laid out in rows because this canvas is one space. Each board remembers the file it came from, so a second import updates it. Pictures go to `.data/assets` under a name made from their content and are served by `/api/asset/{name}`.

`.dc.html` files from Claude become boards of kind `design`. `src/lib/design/` is our own reader for that format: it parses the template, compiles it, and runs the page's logic class inside the sandboxed frame. None of Anthropic's runtime is included.

React boards import from a fixed list of packages. `scripts/build-vendor.mjs` bundles each into `public/vendor/`, and a board loads only the ones it uses.

## Large canvases

Only boards big enough on screen to read run as live frames (`src/lib/awake.ts`); the others show a picture of themselves, drawn while the camera rests. A board being checked or photographed for an agent is kept live. If it is off screen, it is placed unseen inside the view for that moment, because browsers pause frames nobody can see and its charts would stay empty.

## Persistence

- Projects: IndexedDB `atelier/projects`
- Index + provider keys: `localStorage`
- Share snapshots: `.data/shares/{token}.json` on the server
- Versions: snapshots on the project record after each chat turn
- A slow or blocked database shows an error with Retry; it is never treated as an empty project

## Export

| Format | Path |
| --- | --- |
| HTML | compile minus the runtime, with styles, React or Mermaid included in the file |
| ZIP | JSZip of `canvas.json` + standalone HTML + files |
| PNG | the frame paints itself at 2×; several boards become a ZIP |
| PDF | jsPDF, page size = artboard CSS px / 2 (2× raster) |
| PPTX | pptxgenjs, one slide per board, slide size = the largest board |
| Share | POST snapshot, open `/share/{token}` read-only |

## BYOK

Settings store provider + model + key in `localStorage`. The server also reads `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY` and `OPENAI_BASE_URL`. A server key is used only with its own provider and is never sent to an address supplied by the browser. With no key, a local streaming fallback still places a real artboard so the canvas is usable.

## What we studied, what we wrote

Community captures of Claude Design (tool lists, iframe sandbox, print-to-PDF page size, tweak panels, comments) informed **behavior**. Prompts, the postMessage vocabulary, and the tweaks block are original Atelier source under MIT. Anthropic prompt text is not copied into this repository.
