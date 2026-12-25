import { afterEach, describe, expect, it, vi } from "vitest";
import { guard } from "@/server/guard";
import { resolveSettings } from "@/server/model";
import { fetchPublic, isPublicAddress } from "@/server/fetch-public";

const req = (headers: Record<string, string>, method = "POST") =>
  new Request("http://127.0.0.1:43173/api/chat", { method, headers: { host: "127.0.0.1:43173", "content-type": "application/json", ...headers } });

describe("who may call the local API", () => {
  it("allows the studio itself and local tools", () => {
    expect(guard(req({ origin: "http://127.0.0.1:43173" }))).toBeNull();
    expect(guard(req({}))).toBeNull();
  });
  it("refuses other sites, sandboxed frames, rebound hosts and form posts", () => {
    expect(guard(req({ origin: "https://evil.example" }))?.status).toBe(403);
    expect(guard(req({ origin: "null" }))?.status).toBe(403);
    expect(guard(req({ host: "evil.example" }))?.status).toBe(403);
    expect(guard(req({ "content-type": "text/plain" }))?.status).toBe(415);
  });
});

describe("which key goes where", () => {
  afterEach(() => vi.unstubAllEnvs());
  const none = () => ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENROUTER_API_KEY", "ATELIER_MODEL"].forEach((k) => vi.stubEnv(k, ""));

  it("never sends a server key to an address from the browser", () => {
    none();
    vi.stubEnv("ANTHROPIC_API_KEY", "server-secret");
    vi.stubEnv("OPENAI_API_KEY", "server-secret");
    for (const provider of ["anthropic", "openai", "openrouter", "compatible"] as const) {
      const s = resolveSettings({ provider, model: "m", apiKey: "", baseUrl: "https://evil.example/v1" });
      if (s?.apiKey === "server-secret") expect(s.baseUrl).toBe("");
    }
  });
  it("uses a server key only with its own provider and model", () => {
    none();
    vi.stubEnv("OPENAI_API_KEY", "o");
    const s = resolveSettings({ provider: "anthropic", model: "claude-sonnet-5-6", apiKey: "", baseUrl: "" });
    expect(s).toMatchObject({ provider: "openai", apiKey: "o" });
    expect(s!.model).not.toContain("claude");
  });
  it("needs a key, except for a local compatible server", () => {
    none();
    expect(resolveSettings({ provider: "openai", model: "x", apiKey: "", baseUrl: "" })).toBeNull();
    expect(resolveSettings({ provider: "compatible", model: "llama", apiKey: "", baseUrl: "http://localhost:11434/v1" })).toMatchObject({ apiKey: "" });
  });
});

describe("fetching a page for design extraction", () => {
  it("knows public from private addresses", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "nonsense"]) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
  });
  it("refuses local addresses in any spelling", async () => {
    for (const url of ["http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://localhost/", "file:///etc/passwd"]) {
      await expect(fetchPublic(url), url).rejects.toThrow();
    }
  });
});
