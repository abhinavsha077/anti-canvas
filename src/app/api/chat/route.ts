import { ATELIER_SYSTEM_PROMPT } from "@/lib/agent/prompt";
import { guard, readJson } from "@/server/guard";
import { callModel, errorText, hasServerKey, resolveSettings, textStream, type ChatTurn } from "@/server/model";
import type { ProviderSettings } from "@/lib/types";

/** Lets the studio know whether the server can answer without a key in the browser. */
export function GET(req: Request) {
  return guard(req) ?? Response.json({ serverKey: hasServerKey() });
}

export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<{ settings?: ProviderSettings; messages?: ChatTurn[] }>(req, 5_000_000);
  if (body instanceof Response) return body;
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map(({ role, content }) => ({ role, content }));
  if (messages.at(-1)?.role !== "user") return Response.json({ error: "The last message must be from the user" }, { status: 400 });
  const settings = resolveSettings(body.settings);
  if (!settings) {
    return Response.json({ error: "No API key. Add one in Settings or set a server env var." }, { status: 401 });
  }
  try {
    const res = await callModel(settings, { system: ATELIER_SYSTEM_PROMPT, messages, maxTokens: 32_000, stream: true }, req.signal);
    if (!res.ok || !res.body) return Response.json({ error: await errorText(res) }, { status: res.status });
    return new Response(textStream(res.body), {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache, no-transform" },
    });
  } catch (err) {
    return Response.json({ error: `Could not reach the model: ${err instanceof Error ? err.message : err}` }, { status: 502 });
  }
}
