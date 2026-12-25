/**
 * The API runs on the user's machine and can spend their model keys, so only the studio's own
 * pages and local tools may call it. Blocks cross-site requests and DNS rebinding.
 */
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function allowedHost(hostname: string): boolean {
  if (LOCAL.has(hostname) || hostname.endsWith(".localhost")) return true;
  const extra = process.env.ATELIER_ALLOWED_HOSTS ?? "";
  return extra.split(",").some((h) => h.trim().toLowerCase() === hostname);
}

function hostnameOf(host: string | null): string | null {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

const deny = (error: string, status: number) => Response.json({ error }, { status });

/** Only the host check: for files that boards themselves load. */
export function guardHost(req: Request): Response | null {
  const hostname = hostnameOf(req.headers.get("host"));
  if (hostname && allowedHost(hostname)) return null;
  return deny("Host not allowed. Set ATELIER_ALLOWED_HOSTS to serve the studio under another name.", 403);
}

/** Returns a refusal, or null when the request may proceed. */
export function guard(req: Request): Response | null {
  const refused = guardHost(req);
  if (refused) return refused;
  const host = req.headers.get("host");
  const origin = req.headers.get("origin");
  if (origin !== null) {
    let originHost = "";
    try {
      originHost = new URL(origin).host;
    } catch {
      /* "null": a sandboxed frame or a local file */
    }
    if (originHost !== host) return deny("Cross-origin request refused", 403);
  }
  if (req.method === "POST" && !/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) {
    return deny("content-type must be application/json", 415);
  }
  return null;
}

/** Parse a JSON body with a size cap. */
export async function readJson<T>(req: Request, maxBytes = 20_000_000): Promise<T | Response> {
  const tooBig = () => deny(`Body larger than ${Math.round(maxBytes / 1e6)} MB`, 413);
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return tooBig();
  const text = await req.text();
  if (text.length > maxBytes) return tooBig();
  try {
    const body = JSON.parse(text) as unknown;
    if (!body || typeof body !== "object") return deny("Expected a JSON object", 400);
    return body as T;
  } catch {
    return deny("Invalid JSON", 400);
  }
}
