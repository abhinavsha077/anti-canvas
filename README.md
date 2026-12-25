# Anti-Canvas

A design canvas that runs on your machine, shared by you and any coding agent. Boards are real pages (HTML, React, SVG, Markdown, Mermaid) in sandboxed frames. You edit them by chat, by clicking the text, in code, or with knobs. Claude Code, Codex, Antigravity and any other MCP client work on the same boards while you watch.

## Start

```bash
npm install
npm run dev
```

Open the address it prints, normally <http://127.0.0.1:43173>. Windows sometimes reserves that port; the launcher then uses 4317 and says so. Choose your own with `npm run dev -- --port 5000`.

`pnpm install` and `pnpm dev` work too. For everyday use, `npm run build` once and then `npm start` is faster than `dev`.

## Connect an agent

Keep the studio running. **Connect an agent** in the studio shows these with your actual address, ready to copy.

**Claude Code**

```bash
claude mcp add --transport http anti-canvas http://127.0.0.1:43173/api/mcp
```

**Codex**, in `~/.codex/config.toml`

```toml
[mcp_servers.anti-canvas]
url = "http://127.0.0.1:43173/api/mcp"
```

**Gemini CLI**

```bash
gemini mcp add --scope user --transport http anti-canvas http://127.0.0.1:43173/api/mcp
```

**Antigravity**, in `mcp_config.json` (for one project: `.agents/mcp_config.json` in its folder)

```json
{ "mcpServers": { "anti-canvas": { "serverUrl": "http://127.0.0.1:43173/api/mcp" } } }
```

**OpenCode**, in `opencode.json`

```json
{ "mcp": { "anti-canvas": { "type": "remote", "url": "http://127.0.0.1:43173/api/mcp" } } }
```

**Clients that only start a program (stdio)**: run `node` with the full path to `bin/mcp.mjs` in this folder. It finds the running studio by itself; set `ANTI_CANVAS_URL` to point it elsewhere.

### Several agents at once

Connect as many as you like; they share one canvas. Each has a cursor in its own colour that goes to the board and element it works on, outlines it, and says whether the agent is drawing, editing, reading or looking. Changed text is typed out and changed styles ease over, so you can follow who does what. The agent already has its answer by then: the show costs it no time and no tokens.

- Click an agent's name in the bar, or its cursor's label, to follow it. Move the canvas yourself to stop following.
- `canvas_list` tells each agent which boards the others are working on.
- Small edits by two agents to one board both survive. Replacing a whole board that someone else changed after the agent last read it is refused until it reads the board again.
- Two windows of the same program show up as "Codex" and "Codex 2". Subagents that share one connection can pass a short name in `as` to get a cursor each.
- **Reduce motion** in the canvas bar, or the same setting of your system, turns the movement off; changes then appear at once.

Agents work on the project open in the studio tab. With no tab open, their work waits and appears when you open the project.

## Import a Claude canvas

Use **Import** in the toolbar, or drop files on the canvas. It takes:

- a Claude design canvas (ZIP or folder with `canvas.json`): every page, board and note keeps its place, links between boards work, and each board's own knobs appear under Tweaks
- a Claude artifact or ChatGPT canvas: HTML, JSX, TSX, SVG, Markdown or Mermaid, as a file or pasted
- a ZIP exported from this studio
- a link to a public page

React boards can use Tailwind, lucide-react, recharts, framer-motion, d3, lodash and the common `@/components/ui` parts, all offline.

A claude.ai link opens only for people signed in to it, so the studio cannot read it by itself. Export the design as a ZIP and drop that, or paste the link in the Import dialog and copy the request it gives you to an agent that has both this canvas and Claude's artifacts connector.

Importing the same files again updates their boards instead of adding copies. Hand-drawn lines, arrows and pen strokes are not brought over; the import says how many it left out, and which pictures or boards were missing from the files.

### Tools

| Tool | What it does |
| --- | --- |
| `canvas_list` | Boards, your selection, your open comments, render errors |
| `canvas_read` | Source of a board: whole, a line range, or only around some text |
| `canvas_edit` | Find-and-replace changes; also title, size, and settling comments |
| `canvas_write` | Add a board, or replace one completely |
| `canvas_tweak` | Set a board's knobs without touching code |
| `canvas_block` | List or place a ready-made React block |
| `canvas_import` | Put a Claude canvas, ZIP, folder or file on the canvas without reading it into the chat |
| `canvas_screenshot` | See a board as an image |
| `canvas_delete` | Remove a board |

### What keeps token use low

- All nine tool definitions together are about 4,600 characters, roughly 1,100 tokens.
- An import passes only a path. A canvas of 87 boards costs the agent a few lines, not its source.
- An edit sends only the changed text and gets a one-line answer that includes any render error, so there is no need to read the board again or take a screenshot.
- Long boards are read as an outline, a line range or a search. Reading an unchanged board again answers `unchanged`.
- Embedded images are replaced by short markers and put back on save.
- The built-in chat sends the board in question, not every board, and never resends old code. Its instructions are cached where the provider supports it.

### REST

The same canvas without MCP: `GET|POST /api/canvas/artboards`, `POST /api/canvas/patch`, `GET /api/canvas/state`, `GET /api/canvas/components?q=`, and `GET /api/canvas/events` (server-sent events). Send `content-type: application/json`.

## Built-in chat

Add a key under **More > Settings** (Anthropic, OpenAI, OpenRouter, or any OpenAI-compatible server such as a local one). Without a key, chat places simple offline drafts and connected agents still work fully.

| Variable | Use |
| --- | --- |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY` | Server-side keys, each used only with its own provider |
| `OPENAI_BASE_URL` | Send `OPENAI_API_KEY` to this compatible server instead |
| `ATELIER_MODEL` | Model to use with a server-side key |
| `ATELIER_ALLOWED_HOSTS` | Extra host names the studio may be served under, comma separated |

The API accepts requests only from the studio's own pages and from local programs. Anyone who can reach it can spend a server-side key, so do not expose it to a network without a login in front.

## Your data

Canvases are saved in the browser (IndexedDB) for the address you open: a different port or browser starts empty. `.data/` holds a copy of open boards for agents, and share links. Undo is Ctrl+Z; the Files tab keeps earlier versions.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

`npm test` needs Node 22.12 or newer. `test:e2e` needs `npx playwright install chromium`, or an existing browser in `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

How it works: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Components: [docs/DC-PROTOCOL.md](docs/DC-PROTOCOL.md).

## License

MIT. Not affiliated with Anthropic, OpenAI or Google.
