import { expect, test, type Page } from "@playwright/test";
import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";

/** What only shows up with a real browser, a real server and a real MCP client. */

let rpcId = 0;
const sessions = new WeakMap<Page, string>();
async function mcp(page: Page, method: string, params: object = {}) {
  const session = sessions.get(page);
  const res = await page.request.post("/api/mcp", {
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(session ? { "mcp-session-id": session } : {}) },
    data: { jsonrpc: "2.0", id: ++rpcId, method, params },
  });
  const id = res.headers()["mcp-session-id"];
  if (id) sessions.set(page, id);
  return (await res.json()).result;
}
async function tool(page: Page, name: string, args: object = {}) {
  const r = await mcp(page, "tools/call", { name, arguments: args });
  return r.content[0] as { type: string; text: string; data: string; mimeType: string };
}

async function blank(page: Page) {
  await page.goto("/");
  await page.getByTestId("new-canvas").click();
  await expect(page.getByTestId("canvas-view")).toBeVisible();
  // The tab is attached once the hub names it as the open project.
  const id = page.url().split("/").pop()!;
  await mcp(page, "initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "test-agent", version: "1" } });
  await expect.poll(async () => (await tool(page, "canvas_list")).text).not.toContain("No studio tab");
  return id;
}
/** The view glides to its place; wait until it is there before aiming at something inside a board. */
async function settled(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await page.locator('[data-testid^="artboard-frame-"]').first().boundingBox());
      const same = now === last;
      last = now;
      return same;
    }, { intervals: [120] })
    .toBe(true);
}
const frame = (page: Page, id: string) => page.frameLocator(`[data-testid="artboard-frame-${id}"] iframe:not([aria-hidden])`);

test("a chart off screen is finished when the agent looks at it", async ({ page }) => {
  await blank(page);
  await page.getByTestId("canvas-view").hover();
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 600);
  const wrote = await tool(page, "canvas_write", {
    title: "Chart", kind: "react", width: 600, height: 400,
    code: `import { BarChart, Bar, ResponsiveContainer } from "recharts";
export default () => <div className="h-full flex flex-col"><div className="flex-1 min-h-0"><ResponsiveContainer width="100%" height="100%"><BarChart data={[{ v: 3 }, { v: 9 }]}><Bar dataKey="v" fill="#059669" /></BarChart></ResponsiveContainer></div></div>;`,
  });
  expect(wrote.text).toMatch(/rendered$/);
  const id = wrote.text.split(" ")[1]!;
  const shot = await tool(page, "canvas_screenshot", { id, width: 300 });
  // Count green pixels: about a third of the picture is bars.
  const green = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! < 60 && d[i + 1]! > 110) n++;
    return n / (d.length / 4);
  }, `data:${shot.mimeType};base64,${shot.data}`);
  expect(green).toBeGreaterThan(0.25);
  // And the board lies where it belongs again.
  await expect(page.getByTestId(`artboard-${id}`)).not.toHaveCSS("opacity", "0");
});

test("an outside agent draws, edits and sees a board while the user watches", async ({ page }) => {
  await blank(page);
  const wrote = await tool(page, "canvas_write", { title: "Hello", code: "<h1>One</h1>\n<p class='b'>Price</p>", width: 640, height: 400 });
  expect(wrote.text).toMatch(/^ok \S+ rev 1 · rendered/);
  const id = wrote.text.split(" ")[1]!;
  await expect(frame(page, id).locator("h1")).toHaveText("One");
  await expect(page.getByTestId(`artboard-${id}`)).toBeInViewport();
  await expect(page.getByTestId("agent-bar")).toContainText("test-agent");

  const edited = await tool(page, "canvas_edit", { id, edits: [{ find: "Price", replace: "$19 $& now" }] });
  expect(edited.text).toContain("lines 2 · rendered");
  await expect(frame(page, id).locator("p")).toHaveText("$19 $& now");

  const shot = await tool(page, "canvas_screenshot", { id, width: 320 });
  expect(shot.type).toBe("image");
  expect(shot.data.length).toBeGreaterThan(500);

  await page.getByTestId("undo").click();
  await expect(frame(page, id).locator("p")).toHaveText("Price");
  await expect.poll(async () => (await tool(page, "canvas_read", { id })).text).toContain("Price</p>");
  await page.getByTestId("redo").click();
  await expect(frame(page, id).locator("p")).toHaveText("$19 $& now");

  await page.waitForTimeout(1200);
  await page.reload();
  await expect(frame(page, id).locator("p")).toHaveText("$19 $& now");
});

test("a broken change is reported to the agent that made it", async ({ page }) => {
  await blank(page);
  const r = await tool(page, "canvas_write", { title: "Bad", kind: "react", code: "export default function A(){ return <b>{nope.x}</b> }" });
  expect(r.text).toContain("RENDER ERROR");
  expect(r.text).toContain("nope");
});

test("a chat reply that breaks a board is repaired once", async ({ page }) => {
  const model = await fakeModel((b) =>
    b.messages.at(-1)!.content.includes("fails to load")
      ? ['<edit board="Doc"><find>missing()</find><replace>localStorage.setItem("n", "1"); document.body.append(localStorage.getItem("n"))</replace></edit>']
      : ['<artboard title="Doc" kind="html" width="640" height="400"><h1>Hi</h1><script>missing()</script></artboard>'],
  );
  await useModel(page, model.url);
  await blank(page);
  await page.getByTestId("chat-input").fill("draw");
  await page.getByTestId("chat-input").press("Enter");
  await expect(page.frameLocator('[data-testid^="artboard-frame-"] iframe:not([aria-hidden])').locator("body")).toContainText("Hi1");
  await expect(page.getByTestId("chat-send")).toBeVisible();
  await expect(page.getByText("Load error")).toHaveCount(0);
  expect(model.seen).toHaveLength(2);
  model.server.close();
});

test("ready-made React blocks render with Tailwind styles", async ({ page }) => {
  await blank(page);
  const list = (await tool(page, "canvas_block", {})).text.split("\n").map((l) => l.split(":")[0]!);
  expect(list.length).toBeGreaterThan(2);
  for (const block of list) {
    const r = await tool(page, "canvas_block", { id: block });
    expect(r.text, block).toMatch(/· rendered/);
    const root = frame(page, r.text.split(" ")[1]!).locator("#root > *").first();
    await expect(root).toBeVisible();
    expect(await root.evaluate((el) => getComputedStyle(el).backgroundColor + getComputedStyle(el).padding), block).not.toBe("rgba(0, 0, 0, 0)0px");
  }
});

test("stdio bridge reaches the same live canvas", async ({ page, baseURL }) => {
  await blank(page);
  const child = spawn(process.execPath, [path.join(process.cwd(), "bin", "mcp.mjs")], { env: { ...process.env, ANTI_CANVAS_URL: `${baseURL}/api/mcp` } });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  const send = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "stdio-agent" } } });
  send({ method: "notifications/initialized" });
  send({ id: 2, method: "tools/list" });
  send({ id: 3, method: "tools/call", params: { name: "canvas_write", arguments: { title: "Via stdio", code: "<h1>Bridge</h1>" } } });
  await expect.poll(() => out.trim().split("\n").length).toBe(3);
  child.stdin.end();
  const replies = out.trim().split("\n").map((l) => JSON.parse(l));
  expect(replies[1].result.tools).toHaveLength(9);
  const id = replies[2].result.content[0].text.split(" ")[1];
  await expect(frame(page, id).locator("h1")).toHaveText("Bridge");
});

test("spaces, hand edits and code edits all reach the saved source", async ({ page }) => {
  await blank(page);
  const id = (await tool(page, "canvas_write", { title: "Doc", code: "<h1>Old title</h1>\n<p>Body</p>", width: 640, height: 400 })).text.split(" ")[1]!;
  await expect(frame(page, id).locator("h1")).toHaveText("Old title");

  await page.getByTestId("chat-input").pressSequentially("a b c");
  await expect(page.getByTestId("chat-input")).toHaveValue("a b c");

  // Playwright aims inside a scaled frame only roughly.
  await page.getByTestId("zoom-label").click();
  await settled(page);
  await page.getByTestId("mode-edit").click();
  const h1 = frame(page, id).locator("h1");
  await h1.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("New big title");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await tool(page, "canvas_read", { id })).text).toContain("<h1>New big title</h1>\n<p>Body</p>");

  await page.getByTestId("tab-inspect").click();
  await frame(page, id).locator("p").click();
  await page.getByTestId("inspect-text-color").fill("rgb(255, 0, 0)");
  await page.getByTestId("inspect-text-color").press("Enter");
  await expect.poll(async () => (await tool(page, "canvas_read", { id })).text).toMatch(/<p style="color: rgb\(255, 0, 0\);?">Body<\/p>/);

  await page.getByTestId("mode-preview").click();
  await page.getByTestId("view-split").click();
  const editor = page.getByTestId("code-editor");
  await editor.fill("<h1>From code</h1>");
  await expect(h1).toHaveText("From code");
});

test("a comment pinned by the user reaches the agent, which settles it", async ({ page }) => {
  await blank(page);
  const id = (await tool(page, "canvas_write", { title: "Doc", code: "<h1>Title</h1>", width: 640, height: 400 })).text.split(" ")[1]!;
  await expect(frame(page, id).locator("h1")).toHaveText("Title");
  await page.getByTestId("zoom-label").click();
  await settled(page);
  await page.getByTestId("mode-comment").click();
  await frame(page, id).locator("h1").click();
  const body = page.locator('[data-testid^="comment-body-"]').first();
  await body.fill("Make this friendlier");
  await body.blur();
  await expect.poll(async () => (await tool(page, "canvas_list")).text).toContain("Make this friendlier");
  const cid = (await body.getAttribute("data-testid"))!.replace("comment-body-", "");
  await tool(page, "canvas_edit", { id, edits: [{ find: "Title", replace: "Hello there" }], resolve: [cid] });
  await expect(frame(page, id).locator("h1")).toHaveText("Hello there");
  await expect.poll(async () => (await tool(page, "canvas_list")).text).not.toContain("Make this friendlier");
});

/** A stand-in for a model provider, so the whole chat path runs without a key. */
async function fakeModel(reply: (body: { messages: { role: string; content: string }[] }) => string[], delay = 15) {
  const seen: { messages: { role: string; content: string }[] }[] = [];
  let closedEarly = false;
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    seen.push(body);
    res.writeHead(200, { "content-type": "text/event-stream" });
    let finished = false;
    res.on("close", () => (closedEarly ||= !finished));
    for (const part of reply(body)) {
      if (res.destroyed) return;
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: part } }] })}\n\n`);
      await new Promise((r) => setTimeout(r, delay));
    }
    finished = true;
    res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 1200, completion_tokens: 90 } })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}/v1`, seen, server, wasCut: () => closedEarly };
}
const pieces = (s: string, n = 12) => s.match(new RegExp(`[\\s\\S]{1,${n}}`, "g"))!;
const useModel = (page: Page, baseUrl: string) =>
  page.addInitScript((s) => { if (window === window.top) localStorage.setItem("atelier:settings", s); }, JSON.stringify({ provider: "compatible", model: "fake", apiKey: "k", baseUrl }));

test("chat edits the selected board with a small reply", async ({ page }) => {
  const model = await fakeModel((b) =>
    b.messages.at(-1)!.content.includes("<source") && b.messages.at(-1)!.content.includes("shorter")
      ? pieces('Made it shorter.\n<edit board="Doc"><find>A very long title</find><replace>Short</replace></edit>')
      : pieces('<artboard title="Doc" kind="html" width="640" height="400"><h1>A very long title</h1><p>Body</p></artboard>'),
  );
  await useModel(page, model.url);
  await blank(page);
  await page.getByTestId("chat-input").fill("draw a doc");
  await page.getByTestId("chat-input").press("Enter");
  const h1 = page.frameLocator('[data-testid^="artboard-frame-"] iframe:not([aria-hidden])').locator("h1");
  await expect(h1).toHaveText("A very long title");
  await expect(page.getByTestId("chat-send")).toBeVisible();
  expect(model.seen).toHaveLength(1);
  await expect(page.getByTestId("msg-assistant")).toHaveText("[Drew Doc]");

  await page.getByTestId("chat-input").fill("make the title shorter");
  await page.getByTestId("chat-input").press("Enter");
  await expect(h1).toHaveText("Short");
  await expect(page.locator("[data-artboard=true]")).toHaveCount(1);
  await expect(page.getByText("1.2k in · 90 out").last()).toBeVisible();
  // Old replies are not sent again as code.
  expect(JSON.stringify(model.seen[1]!.messages.slice(1, -1))).not.toContain("<h1>");
  model.server.close();
});

test("Stop ends the reply, hangs up on the model and keeps the old board", async ({ page }) => {
  let turn = 0;
  const model = await fakeModel(() =>
    turn++ === 0
      ? ['<artboard title="Doc" kind="html" width="640" height="400"><h1>Keep me</h1></artboard>']
      : ['<artboard title="Doc" kind="html" width="640" height="400"><h1>Half</h1>', ...Array.from({ length: 400 }, (_, i) => `<p>${i}</p>`)],
  );
  await useModel(page, model.url);
  await blank(page);
  await page.getByTestId("chat-input").fill("draw");
  await page.getByTestId("chat-input").press("Enter");
  const h1 = page.frameLocator('[data-testid^="artboard-frame-"] iframe:not([aria-hidden])').locator("h1");
  await expect(h1).toHaveText("Keep me");
  await expect(page.getByTestId("chat-send")).toBeVisible();
  await page.getByTestId("chat-input").fill("redo it");
  await page.getByTestId("chat-input").press("Enter");
  await expect(h1).toHaveText("Half");
  await page.getByTestId("chat-stop").click();
  await expect(h1).toHaveText("Keep me");
  await expect(page.getByTestId("msg-assistant").last()).toContainText("Stopped.");
  await expect.poll(model.wasCut).toBe(true);
  model.server.close();
});

test("exports are real files and a shared link is read-only", async ({ page, context }) => {
  await blank(page);
  const code = '<div class="p-8 bg-blue-500 text-white rounded-xl"><h1 class="text-4xl font-bold">Export me</h1></div>';
  const id = (await tool(page, "canvas_write", { title: "Doc", code, width: 640, height: 400 })).text.split(" ")[1]!;
  await expect(frame(page, id).locator("h1")).toBeVisible();
  await page.getByTestId("open-export").click();
  const magic: Record<string, string> = { png: "\x89PNG", pdf: "%PDF", pptx: "PK", zip: "PK", html: "<!DOCTYPE" };
  for (const [kind, start] of Object.entries(magic)) {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`export-${kind}`).click()]);
    const chunks: Buffer[] = [];
    for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
    const data = Buffer.concat(chunks);
    expect(data.subarray(0, start.length).toString("latin1"), kind).toBe(start);
    if (kind === "html") expect(data.toString()).toContain(".bg-blue-500");
    await expect(page.getByRole("status")).toHaveText("Done.");
  }
  await page.getByTestId("export-share").click();
  const url = await page.getByTestId("share-url").innerText();
  const guest = await context.newPage();
  await guest.goto(url);
  await expect(guest.frameLocator("iframe").locator("h1")).toHaveText("Export me");
  await expect(guest.getByText("read only")).toBeVisible();
});

test("moving the camera does not redraw boards", async ({ page }) => {
  await page.goto("/studio/demo");
  await expect(page.locator("[data-artboard=true]")).toHaveCount(8);
  await page.waitForTimeout(1500);
  const box = (await page.getByTestId("canvas-view").boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.evaluate(() => {
    const w = window as unknown as { changes: number };
    w.changes = 0;
    new MutationObserver((l) => (w.changes += l.filter((m) => (m.target as Element).getAttribute?.("data-testid") !== "canvas-stage").length)).observe(
      document.querySelector('[data-testid="canvas-stage"]')!,
      { subtree: true, childList: true, attributes: true },
    );
  });
  const before = await page.getByTestId("canvas-stage").getAttribute("style");
  for (let i = 0; i < 30; i++) await page.mouse.wheel(4, 7);
  await expect(page.getByTestId("canvas-stage")).not.toHaveAttribute("style", before!);
  expect(await page.evaluate(() => (window as unknown as { changes: number }).changes)).toBe(0);
});

/** Another agent with a session of its own. */
async function joinAs(page: Page, name: string) {
  let session = "";
  const rpc = async (method: string, params: object) => {
    const res = await page.request.post("/api/mcp", {
      headers: { "content-type": "application/json", ...(session ? { "mcp-session-id": session } : {}) },
      data: { jsonrpc: "2.0", id: ++rpcId, method, params },
    });
    session = res.headers()["mcp-session-id"] ?? session;
    return (await res.json()).result;
  };
  await rpc("initialize", { clientInfo: { name } });
  return async (tool: string, args: object) => (await rpc("tools/call", { name: tool, arguments: args })).content[0].text as string;
}

test("three agents work at once, each with its own cursor where its change lands", async ({ page }) => {
  await blank(page);
  const [claude, codex, gemini] = await Promise.all(["claude-code", "codex-mcp-client", "gemini-cli-mcp-client"].map((n) => joinAs(page, n)));
  const react = `export default function App(){ return <div className="p-10"><h1>Team</h1><button className="bg-emerald-600">Add task</button></div> }`;
  const wrote = await Promise.all([
    claude!("canvas_write", { title: "One", code: "<style>h1{color:#111}</style><h1>Weekly planner</h1><p>Plan it</p>", width: 640, height: 400 }),
    codex!("canvas_write", { title: "Two", code: react, kind: "react", width: 640, height: 400 }),
    gemini!("canvas_write", { title: "Three", code: "<h1>Prices</h1><p>Per month</p>", width: 640, height: 400 }),
  ]);
  for (const r of wrote) expect(r).toMatch(/rendered$/);
  const [one, two, three] = wrote.map((r) => r.split(" ")[1]!);
  await expect(page.getByTestId("agent-cursor")).toHaveCount(3);
  // Nothing was selected and the boards did not fit, so the view made room for all of them.
  for (const id of [one, two, three]) await expect(page.getByTestId(`artboard-frame-${id}`)).toBeInViewport({ ratio: 0.99 });

  const edits = await Promise.all([
    claude!("canvas_edit", { id: one, edits: [{ find: "Weekly planner", replace: "Your week, sorted" }, { find: "#111", replace: "#b91c1c" }] }),
    codex!("canvas_edit", { id: two, edits: [{ find: "Add task", replace: "New task" }] }),
    gemini!("canvas_read", { id: three, find: "Per month" }),
  ]);
  expect(edits[0]).toMatch(/rendered$/);
  expect(edits[1]).toMatch(/rendered$/);

  // Each cursor's outline ends up on the element that changed, whatever kind of board it is.
  await settled(page);
  const over = (name: string, id: string, css: string) => async () => {
    const mark = await page.locator(`[data-testid="agent-cursor"][data-name^="${name}"] .agent-box[data-on="true"]`).boundingBox({ timeout: 500 }).catch(() => null);
    const outer = (await page.getByTestId(`artboard-frame-${id}`).boundingBox())!;
    // Its place inside the page, scaled like the canvas.
    const el = await frame(page, id).locator(css).last().evaluate((n) => {
      const r = n.getBoundingClientRect();
      return { x: r.x / innerWidth, y: (r.y + r.height / 2) / innerHeight };
    });
    return Boolean(mark && Math.abs(mark.x + 3 - (outer.x + el.x * outer.width)) < 4 && Math.abs(mark.y + mark.height / 2 - (outer.y + el.y * outer.height)) < 4);
  };
  await Promise.all([
    expect.poll(over("Claude Code", one!, "h1"), { intervals: [40] }).toBe(true),
    expect.poll(over("Codex", two!, "button"), { intervals: [40] }).toBe(true),
    expect.poll(over("Gemini CLI", three!, "p"), { intervals: [40] }).toBe(true),
  ]);
  await expect(frame(page, one!).locator("h1")).toHaveText("Your week, sorted");
  await expect(frame(page, one!).locator("h1")).toHaveCSS("color", "rgb(185, 28, 28)");
  await expect(frame(page, two!).locator("button").last()).toHaveText("New task");
});

test("a picture taken while a change is still being shown has the final text", async ({ page }) => {
  await blank(page);
  const id = (await tool(page, "canvas_write", { title: "Words", code: "<h1>Old</h1>", width: 600, height: 300 })).text.split(" ")[1]!;
  await tool(page, "canvas_edit", { id, edits: [{ find: "Old", replace: "A much longer line of new text" }] });
  expect((await tool(page, "canvas_screenshot", { id, width: 300 })).type).toBe("image");
  expect(await frame(page, id).locator("h1").textContent()).toBe("A much longer line of new text");
});

test("with reduced motion a change is simply there, and following an agent moves the view to it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await blank(page);
  const near = (await tool(page, "canvas_write", { title: "Near", code: "<h1>Near</h1>", width: 600, height: 300 })).text.split(" ")[1]!;
  for (let i = 0; i < 5; i++) await tool(page, "canvas_write", { title: `Far ${i}`, code: `<h1>Far ${i}</h1>`, width: 1400, height: 900 });
  // Sessions of earlier tests may still be listed; the one that works here comes first.
  await page.getByTestId("agent-chip").first().click();
  await expect(page.getByTestId("agent-chip").first()).toHaveAttribute("aria-pressed", "true");
  await tool(page, "canvas_edit", { id: near, edits: [{ find: "Near", replace: "Changed" }] });
  expect(await frame(page, near).locator("h1").textContent()).toBe("Changed");
  await expect(page.getByTestId(`artboard-frame-${near}`)).toBeInViewport({ ratio: 0.99 });
  // The user takes over by moving the canvas.
  await page.getByTestId("canvas-view").hover();
  await page.mouse.wheel(0, 120);
  await expect(page.getByTestId("agent-chip").first()).toHaveAttribute("aria-pressed", "false");
});
