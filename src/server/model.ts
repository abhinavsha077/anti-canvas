import { defaultModel, endpointFor } from "@/lib/providers";
import type { ProviderSettings } from "@/lib/types";

type Provider = ProviderSettings["provider"];
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

const PROVIDERS: Provider[] = ["anthropic", "openai", "openrouter", "compatible"];

/** The server's own keys. Each is used only with its own provider. */
function envKeys(): Partial<Record<Provider, { apiKey: string; baseUrl: string }>> {
  const { ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY, OPENAI_BASE_URL } = process.env;
  return {
    ...(ANTHROPIC_API_KEY ? { anthropic: { apiKey: ANTHROPIC_API_KEY, baseUrl: "" } } : {}),
    ...(OPENAI_API_KEY
      ? { [OPENAI_BASE_URL ? "compatible" : "openai"]: { apiKey: OPENAI_API_KEY, baseUrl: OPENAI_BASE_URL ?? "" } }
      : {}),
    ...(OPENROUTER_API_KEY ? { openrouter: { apiKey: OPENROUTER_API_KEY, baseUrl: "" } } : {}),
  };
}

export const hasServerKey = () => Object.keys(envKeys()).length > 0;

/**
 * Which model to call, or null when nobody supplied a key. A server key never goes to an address
 * the browser sent: that would hand the key to whoever wrote the request.
 */
export function resolveSettings(from: Partial<ProviderSettings> | undefined): ProviderSettings | null {
  const provider = PROVIDERS.find((p) => p === from?.provider);
  const model = typeof from?.model === "string" ? from.model.trim() : "";
  const apiKey = typeof from?.apiKey === "string" ? from.apiKey.trim() : "";
  const baseUrl = typeof from?.baseUrl === "string" ? from.baseUrl.trim() : "";
  if (provider === "compatible" && baseUrl) {
    // Local servers such as Ollama need no key.
    if (!/^https?:\/\//i.test(baseUrl)) return null;
    return { provider, model: model || defaultModel(provider), apiKey, baseUrl };
  }
  if (provider && apiKey) return { provider, model: model || defaultModel(provider), apiKey, baseUrl: "" };

  const keys = envKeys();
  const use = provider && keys[provider] ? provider : PROVIDERS.find((p) => keys[p]);
  if (!use) return null;
  const own = use === provider ? model : "";
  return { provider: use, model: own || process.env.ATELIER_MODEL || defaultModel(use), ...keys[use]! };
}

export function callModel(
  s: ProviderSettings,
  req: { system: string; messages: ChatTurn[]; maxTokens: number; stream: boolean },
  signal: AbortSignal,
): Promise<Response> {
  const { url, headers } = endpointFor(s);
  // The system prompt is the same on every turn, so cached reads cost a fraction.
  const cached = [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }];
  const body =
    s.provider === "anthropic"
      ? {
          model: s.model,
          max_tokens: /claude-3-(?!7)/.test(s.model) ? Math.min(req.maxTokens, 8192) : req.maxTokens,
          stream: req.stream,
          system: cached,
          messages: req.messages,
          ...(/claude-(sonnet|opus|haiku|fable)-5/.test(s.model) ? { output_config: { effort: "medium" } } : {}),
        }
      : {
          model: s.model,
          stream: req.stream,
          messages: [
            { role: "system", content: s.provider === "openrouter" && s.model.startsWith("anthropic/") ? cached : req.system },
            ...req.messages,
          ],
          ...(s.provider === "openrouter" ? { max_tokens: req.maxTokens } : {}),
          ...(req.stream && s.provider !== "compatible" ? { stream_options: { include_usage: true } } : {}),
        };
  return fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
}

/** Provider errors are JSON of various shapes; show the sentence inside. */
export async function errorText(res: Response): Promise<string> {
  const raw = await res.text();
  try {
    const json = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
    const msg = typeof json.error === "string" ? json.error : (json.error?.message ?? json.message);
    if (msg) return msg;
  } catch {
    /* not JSON */
  }
  return raw.slice(0, 400) || `HTTP ${res.status}`;
}

export interface TurnEnd {
  /** Cut off at the output limit. */
  truncated?: boolean;
  refused?: boolean;
  error?: string;
  input?: number;
  cached?: number;
  output?: number;
}

/** Separates the reply text from a closing JSON record of how the turn ended. */
export const END_MARK = "\u0000";

interface StreamEvent {
  type?: string;
  error?: { message?: string };
  message?: { usage?: Record<string, number> };
  delta?: { text?: string; stop_reason?: string };
  usage?: Record<string, number> & { prompt_tokens_details?: { cached_tokens?: number } };
  choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
}

/** Turn either provider's event stream into plain text followed by END_MARK and a TurnEnd. */
export function textStream(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const end: TurnEnd = {};
  let buf = "";

  const read = (line: string): string => {
    if (!line.startsWith("data:")) return "";
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return "";
    let e: StreamEvent;
    try {
      e = JSON.parse(data) as StreamEvent;
    } catch {
      return "";
    }
    if (e.error) end.error = e.error.message ?? "The model stopped with an error";
    const u = e.message?.usage ?? e.usage;
    if (u) {
      const cached = u.cache_read_input_tokens ?? e.usage?.prompt_tokens_details?.cached_tokens;
      if (cached !== undefined) end.cached = cached;
      // Anthropic counts cached tokens apart from input_tokens, OpenAI counts them inside.
      if (u.input_tokens !== undefined) end.input = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      if (u.prompt_tokens !== undefined) end.input = u.prompt_tokens;
      end.output = u.output_tokens ?? u.completion_tokens ?? end.output;
    }
    const stop = e.delta?.stop_reason ?? e.choices?.[0]?.finish_reason;
    if (stop === "max_tokens" || stop === "length") end.truncated = true;
    if (stop === "refusal" || stop === "content_filter") end.refused = true;
    return (e.type === "content_block_delta" ? e.delta?.text : e.choices?.[0]?.delta?.content) ?? "";
  };

  return new ReadableStream({
    async pull(controller) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          buf += done ? "\n" : decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          const text = lines.map((l) => read(l.trim())).join("");
          if (text) controller.enqueue(encoder.encode(text));
          if (done) break;
          if (text) return;
        }
      } catch (err) {
        end.error ??= err instanceof Error ? err.message : String(err);
      }
      controller.enqueue(encoder.encode(END_MARK + JSON.stringify(end)));
      controller.close();
    },
    // The user pressed Stop: hang up so the provider stops generating and billing.
    cancel: (reason) => reader.cancel(reason),
  });
}
