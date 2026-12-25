/**
 * Starts Next on the usual port. Windows sometimes reserves a block of ports that includes it, and
 * then nothing can listen there, so fall back to the next candidate. The address goes to
 * .data/server.json, where bin/mcp.mjs looks it up.
 *
 *   node scripts/serve.mjs dev|start [--port 1234] [other next options]
 */
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const [mode = "dev", ...rest] = process.argv.slice(2);
const at = rest.findIndex((a) => a === "--port" || a === "-p");
const asked = at >= 0 ? rest.splice(at, 2)[1] : process.env.PORT;

const canListen = (port) =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", (err) => resolve(err.code));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });

let port = Number(asked) || 0;
if (!port) {
  for (const candidate of [43173, 4317, 4318]) {
    const free = await canListen(candidate);
    if (free === true) {
      port = candidate;
      break;
    }
    if (free === "EADDRINUSE") {
      console.error(`Port ${candidate} is in use. The studio may already be running at http://127.0.0.1:${candidate}`);
      process.exit(1);
    }
    console.warn(`Port ${candidate} is reserved by the system, trying another.`);
  }
}
if (!port) {
  console.error("No usual port is available. Choose one with --port.");
  process.exit(1);
}

const file = new URL("../.data/server.json", import.meta.url);
mkdirSync(new URL("../.data/", import.meta.url), { recursive: true });
writeFileSync(file, JSON.stringify({ url: `http://127.0.0.1:${port}` }));

const child = spawn(process.execPath, [next, mode, "--port", String(port), "--hostname", "127.0.0.1", ...rest], {
  cwd: root,
  stdio: "inherit",
});
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => {
  rmSync(file, { force: true });
  process.exit(code ?? 0);
});
