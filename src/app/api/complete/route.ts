import { guard, readJson } from "@/server/guard";
import { callModel, errorText, resolveSettings } from "@/server/model";
import type { ProviderSettings } from "@/lib/types";

const SYSTEM = "You are the in-artifact complete() helper for an Atelier sandbox. Answer briefly. No artboard tags.";

export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<{ prompt?: string; settings?: ProviderSettings }>(req, 200_000);
  if (body instanceof Response) return body;
  if (typeof body.prompt !== "string" || !body.prompt.trim()) return Response.json({ error: "prompt is required" }, { status: 400 });
  const settings = resolveSettings(body.settings);
  if (!settings) return Response.json({ text: `(offline) ${body.prompt.slice(0, 200)}` });
  try {
    const messages = [{ role: "user" as const, content: body.prompt }];
    // Thinking counts toward the limit on current models, so leave room for an answer after it.
    const res = await callModel(settings, { system: SYSTEM, messages, maxTokens: 4096, stream: false }, req.signal);
    if (!res.ok) return Response.json({ error: await errorText(res) }, { status: 502 });
    const json = (await res.json()) as {
      content?: { text?: string }[];
      choices?: { message?: { content?: string } }[];
    };
    return Response.json({ text: json.choices?.[0]?.message?.content ?? json.content?.map((c) => c.text ?? "").join("") ?? "" });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "complete failed" }, { status: 502 });
  }
}
