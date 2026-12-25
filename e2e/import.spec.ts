import { expect, test, type Locator, type Page } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";

/** Bringing canvases and artifacts in, in a real browser. */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
const BLOB = "0123456789abcdef0123456789abcdef";

const design = (body: string, props = "{}", logic = "class Component extends DCLogic { renderVals() { return {}; } }") => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><script src="./support.js"></script></head><body><x-dc>${body}</x-dc>
<script type="text/x-dc" data-dc-script data-props='${props}'>${logic}</script></body></html>`;

/** A canvas as Claude exports it: two pages, a shared part with logic, links, a picture, a note. */
async function claudeCanvas(extra = 0): Promise<Buffer> {
  const zip = new JSZip();
  const boards: Record<string, object> = {
    "Main.dc.html": { x: 0, y: 0, w: 800, h: 600, page: "a", title: "Home" },
    "Cart.dc.html": { x: 900, y: 0, w: 800, h: 600, page: "a", title: "Cart" },
    "Phone.dc.html": { x: 0, y: 0, w: 390, h: 700, page: "b", title: "Phone home" },
  };
  for (let i = 0; i < extra; i++) boards[`Extra${i}.dc.html`] = { x: (i % 6) * 900, y: 800 + Math.floor(i / 6) * 700, w: 800, h: 600, page: "a" };
  for (let i = 0; i < extra; i++) zip.file(`project/Extra${i}.dc.html`, design(`<h1>Extra ${i}</h1>`));
  zip.file("project/canvas.json", JSON.stringify({
    v: 3, title: "Shop", pages: [{ id: "a", name: "Web" }, { id: "b", name: "Mobile" }], boards,
    notes: { n1: { x: 0, y: 650, w: 300, text: "Check the prices", page: "a" } },
  }));
  zip.file("project/Main.dc.html", design(`<h1>Shop</h1><img alt="Pic" src="/_blob/${BLOB}"><dc-import name="Counter"></dc-import><a href="Cart.dc.html">Open cart</a>`));
  zip.file("project/Counter.dc.html", design(
    '<button onClick="{{add}}">Added {{n}}</button>', "{}",
    "class Component extends DCLogic { state = { n: 0 }; renderVals() { return { n: this.state.n, add: () => this.setState({ n: this.state.n + 1 }) }; } }",
  ));
  zip.file("project/Cart.dc.html", design("<h1>Your cart</h1>"));
  zip.file("project/Phone.dc.html", design("<h1>Hi phone</h1>"));
  zip.file(`${BLOB}.png`, PNG);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function blank(page: Page) {
  await page.goto("/");
  await page.getByTestId("new-canvas").click();
  await expect(page.getByTestId("canvas-view")).toBeVisible();
}
async function importZip(page: Page, buffer: Buffer, name = "shop.zip") {
  await page.getByTestId("open-import").click();
  await page.getByTestId("import-files").setInputFiles({ name, mimeType: "application/zip", buffer });
  await expect(page.getByTestId("import-status")).toContainText("Imported");
}
const board = (page: Page, title: string) => page.locator('[data-testid^="artboard-frame-"]').filter({ has: page.locator(`iframe[title="${title}"]`) });
/** Click where the user would: Playwright's own aim ignores that the canvas scales the frame. */
async function press(page: Page, frame: Locator, target: Locator, clickCount = 1) {
  const outer = (await frame.locator("iframe").first().boundingBox())!;
  const at = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: (r.x + r.width / 2) / innerWidth, y: (r.y + r.height / 2) / innerHeight };
  });
  await page.mouse.click(outer.x + at.x * outer.width, outer.y + at.y * outer.height, { clickCount });
}
async function zoomTo(page: Page, title: string) {
  await page.locator(`[data-testid^="artboard-title-"]:text-is("${title}")`).dblclick();
  // The view glides there; aim only once it has arrived.
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await board(page, title).boundingBox());
      const same = now === last;
      last = now;
      return same;
    }, { intervals: [120] })
    .toBe(true);
}
async function paste(page: Page, code: string) {
  await page.getByTestId("open-import").click();
  await page.getByTestId("import-code").fill(code);
  await page.getByTestId("import-paste").click();
  await expect(page.getByTestId("import-dialog")).toBeHidden();
}

test("a Claude canvas arrives whole: layout, picture, live logic, notes and links between boards", async ({ page }) => {
  await blank(page);
  await importZip(page, await claudeCanvas());
  await expect(page.locator("iframe")).toHaveCount(4);
  const home = board(page, "Home");
  const inside = home.frameLocator("iframe");
  await expect(inside.getByRole("heading", { name: "Shop" })).toBeVisible();
  await expect.poll(() => inside.getByAltText("Pic").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
  await expect(page.getByText("Check the prices")).toBeVisible();

  // The first click selects, then the page itself is in use.
  await home.getByRole("button", { name: "Select Home" }).click();
  await zoomTo(page, "Home");
  await press(page, home, inside.getByRole("button", { name: "Added 0" }));
  await expect(inside.getByRole("button", { name: "Added 1" })).toBeVisible();
  await press(page, home, inside.getByRole("link", { name: "Open cart" }));
  await expect(page.locator('[data-testid^="artboard-title-"]').filter({ hasText: "Cart" })).toBeInViewport();
  await expect(board(page, "Cart").getByRole("button", { name: "Select Cart" })).toHaveCount(0);

  // It is all still there after a reload.
  await page.waitForTimeout(800);
  await page.reload();
  await expect(board(page, "Home").frameLocator("iframe").getByRole("button", { name: "Added 0" })).toBeVisible();
});

test("text in an imported design is edited in place and the file keeps its form", async ({ page }) => {
  await blank(page);
  await importZip(page, await claudeCanvas());
  const cart = board(page, "Cart");
  await cart.getByRole("button", { name: "Select Cart" }).click();
  await zoomTo(page, "Cart");
  const h1 = cart.frameLocator("iframe:not([aria-hidden])").getByRole("heading");
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await press(page, cart, h1, 2);
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Your basket");
  await page.getByRole("button", { name: "Code", exact: true }).first().click();
  await expect(page.locator("body")).toContainText("<h1>Your basket</h1>");
  await expect(page.locator("body")).toContainText("<x-dc>");
});

test("a large canvas runs only the boards that can be read", async ({ page }) => {
  await blank(page);
  await importZip(page, await claudeCanvas(60));
  const pictures = page.locator('[data-testid^="artboard-asleep-"] img');
  await expect.poll(() => pictures.count(), { timeout: 45_000 }).toBe(64);
  expect(await page.locator("iframe").count()).toBe(0);
  await page.getByTestId("pages-menu").click();
  await page.getByRole("button", { name: "Mobile", exact: true }).click();
  await zoomTo(page, "Phone home");
  await expect(board(page, "Phone home").frameLocator("iframe").getByRole("heading", { name: "Hi phone" })).toBeVisible();
  expect(await page.locator("iframe").count()).toBeLessThanOrEqual(24);
});

test("pasted React artifacts run with the libraries Claude and ChatGPT give them", async ({ page }) => {
  await blank(page);
  await paste(page, `import React, { useState } from "react";
import { LineChart, Line, XAxis, ResponsiveContainer } from "recharts";
import { AlertTriangle, Camera } from "lucide-react";
import { motion } from "framer-motion";
import _ from "lodash";
import * as d3 from "d3";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export default function Dashboard() {
  const [n, setN] = useState(0);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={cn("p-6", n && "bg-emerald-50")}>
      <Card><CardHeader><CardTitle>Sales {_.sum([1, 2])} {d3.max([4, 9])}</CardTitle></CardHeader>
        <CardContent>
          <AlertTriangle data-testid="icon" /><Camera />
          <Button onClick={() => setN(n + 1)}>Count {n}</Button>
          <Select defaultValue="b"><SelectTrigger aria-label="Range"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="a">Week</SelectItem><SelectItem value="b">Month</SelectItem></SelectContent></Select>
          <Tabs defaultValue="one"><TabsList><TabsTrigger value="one">One</TabsTrigger><TabsTrigger value="two">Two</TabsTrigger></TabsList>
            <TabsContent value="one">First tab</TabsContent><TabsContent value="two">Second tab</TabsContent></Tabs>
          <div style={{ width: 400, height: 200 }}><ResponsiveContainer><LineChart data={[{ d: "Mon", v: 1 }, { d: "Tue", v: 5 }]}><XAxis dataKey="d" /><Line dataKey="v" isAnimationActive={false} /></LineChart></ResponsiveContainer></div>
        </CardContent></Card>
    </motion.div>
  );
}`);
  const inside = page.frameLocator('[data-testid^="artboard-frame-"] iframe:not([aria-hidden])').first();
  await expect(inside.getByRole("heading", { name: "Sales 3 9" })).toBeVisible();
  await expect(inside.locator(".recharts-line path").first()).toBeAttached();
  await expect(inside.getByTestId("icon")).toBeVisible();
  await expect(inside.getByLabel("Range")).toHaveValue("b");
  await page.locator('[data-testid^="artboard-select-"]').click();
  const frame = page.locator('[data-testid^="artboard-frame-"]');
  await press(page, frame, inside.getByRole("button", { name: "Count 0" }));
  await expect(inside.getByRole("button", { name: "Count 1" })).toBeVisible();
  await press(page, frame, inside.getByRole("tab", { name: "Two" }));
  await expect(inside.getByText("Second tab")).toBeVisible();
  // The component's own classes are styled, not only those in the source.
  expect(await inside.getByRole("button", { name: "Count 1" }).evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await expect(page.getByRole("alert").filter({ hasText: "Load error" })).toHaveCount(0);
});

test("files dropped on the canvas come in, and a missing package is named", async ({ page }) => {
  await blank(page);
  const drop = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["<title>Dropped</title><h1>Dropped page</h1>"], "dropped.html", { type: "text/html" }));
    dt.items.add(new File(['import x from "left-pad"; export default () => <b>{x}</b>'], "Bad.jsx", { type: "text/plain" }));
    return dt;
  });
  await page.getByTestId("canvas-view").dispatchEvent("drop", { dataTransfer: drop });
  await expect(page.getByTestId("import-status")).toContainText("2 artboards");
  await expect(board(page, "Dropped").frameLocator("iframe").getByRole("heading")).toHaveText("Dropped page");
  await expect(page.getByRole("alert").filter({ hasText: 'Package "left-pad" is not available' })).toBeVisible();
});

test("a claude.ai link explains the ways that work instead of failing", async ({ page }) => {
  await blank(page);
  await page.getByTestId("open-import").click();
  await page.getByTestId("import-link").fill("https://claude.ai/artifact/abc");
  await expect(page.getByTestId("claude-link-help")).toContainText("Ask a coding agent");
  const res = await page.request.post("/api/import", { data: { url: "http://127.0.0.1:1/x" } });
  expect(res.ok()).toBe(false);
});

test("notes are written on the canvas, and a ZIP of the project imports back with its picture", async ({ page }) => {
  await blank(page);
  await page.getByTestId("add-note").click();
  await page.keyboard.type("Ship on Friday");
  await page.getByTestId("canvas-view").click({ position: { x: 20, y: 20 } });
  await expect(page.locator('[data-testid^="note-"]').filter({ hasText: "Ship on Friday" })).toBeVisible();
  await importZip(page, await claudeCanvas());
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-zip").click()]);
  const buffer = await readFile(await download.path());
  const zip = await JSZip.loadAsync(buffer);
  expect(Object.keys(zip.files).some((f) => /assets\/.+\.png$/.test(f))).toBe(true);
  const home = Object.keys(zip.files).find((f) => /artboards\/home\.html$/.test(f))!;
  const html = await zip.file(home)!.async("string");
  expect(html).toContain("data:image/png;base64,");
  expect(html).not.toMatch(/\/api\/asset\/|src="\/vendor/);

  await page.keyboard.press("Escape");
  await blank(page);
  await importZip(page, buffer);
  await expect(page.locator('[data-testid^="note-"]').filter({ hasText: "Ship on Friday" })).toBeVisible();
  await expect.poll(() => board(page, "Home").frameLocator("iframe").getByAltText("Pic").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
});
