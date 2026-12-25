#!/usr/bin/env node
/**
 * stdio bridge for agents that cannot use an HTTP MCP server. It holds no state: every message goes
 * to the running studio. No dependencies, so it starts instantly from any folder.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";

/** Read each time: the studio may start later, or on another port. */
function url() {
  if (process.env.ANTI_CANVAS_URL) return process.env.ANTI_CANVAS_URL;
  let base = "http://127.0.0.1:43173";
  try {
    base = JSON.parse(readFileSync(new URL("../.data/server.json", import.meta.url), "utf8")).url;
  } catch {
    /* started without the launcher */
  }
  return `${base}/api/mcp`;
}
const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const tools = JSON.parse(readFileSync(new URL("../src/server/mcp-tools.json", import.meta.url), "utf8"));
let session = "";
let hello = null; // last initialize, replayed when the studio restarts

const write = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);

async function post(msg) {
  const res = await fetch(url(), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", ...(session ? { "mcp-session-id": session } : {}) },
    body: JSON.stringify(msg),
  });
  session = res.headers.get("mcp-session-id") ?? session;
  if (res.status === 202) return null;
  return res.json();
}

/** With the studio closed, stay a valid server and say what to do. */
function offline(msg) {
  if (msg.id === undefined) return null;
  const ok = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  if (msg.method === "initialize") {
    return ok({
      protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
      serverInfo: { name: "anti-canvas", version: "2.0.0" },
      capabilities: { tools: {} },
    });
  }
  if (msg.method === "tools/list") return ok({ tools });
  if (msg.method === "ping") return ok({});
  return ok({ isError: true, content: [{ type: "text", text: `The studio is not answering at ${new URL(url()).origin}. If it was just started, try again in a few seconds. Otherwise start it with: npm --prefix "${root}" run dev` }] });
}

async function handle(line) {
  let msg;
  try {
    msg = JSON.parse(line.replace(/^\uFEFF/, ""));
  } catch {
    return write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  if (msg.method === "initialize") hello = msg;
  let reply;
  try {
    if (!session && hello && msg !== hello) await post(hello);
    reply = await post(msg);
  } catch {
    session = "";
    reply = offline(msg);
  }
  if (reply) write(reply);
}

// In order, so an edit never overtakes the write before it.
let queue = Promise.resolve();
const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  if (line.trim()) queue = queue.then(() => handle(line));
});
rl.on("close", () => {
  // No process.exit here: on Windows it can crash Node while a connection is still closing.
  void queue.then(async () => {
    if (session) await fetch(url(), { method: "DELETE", headers: { "mcp-session-id": session } }).catch(() => {});
  });
});
