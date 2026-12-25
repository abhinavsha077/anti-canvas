import { githubRawUrl } from "@/lib/extract";
import { fetchPublic } from "@/server/fetch-public";
import { guard, readJson } from "@/server/guard";

export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<{ url?: string }>(req, 10_000);
  if (body instanceof Response) return body;
  const typed = typeof body.url === "string" ? body.url.trim() : "";
  const url = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  if (!typed || !URL.canParse(url)) return Response.json({ error: "Enter a web address" }, { status: 400 });

  try {
    if (/^(www\.)?github\.com$/i.test(new URL(url).hostname)) {
      for (const path of ["src/index.css", "app/globals.css", "src/app/globals.css", "styles.css", "README.md"]) {
        const raw = githubRawUrl(url, path);
        if (!raw) break;
        const res = await fetchPublic(raw);
        if (res.ok) return Response.json({ css: res.text, name: url, source: "github" });
      }
      return Response.json({ error: "no CSS found in that repo" }, { status: 404 });
    }

    const page = await fetchPublic(url);
    if (!page.ok) return Response.json({ error: `The site answered ${page.status}` }, { status: 502 });
    const links = (page.text.match(/<link\b[^>]*>/gi) ?? []).filter((l) => /rel=["']?stylesheet/i.test(l)).slice(0, 4);
    const sheets = await Promise.all(
      links.map(async (link) => {
        const href = /href=["']([^"']+)["']/i.exec(link)?.[1]?.replace(/&amp;/g, "&");
        try {
          const res = href ? await fetchPublic(new URL(href, page.url).href) : null;
          return res?.ok ? res.text : "";
        } catch {
          return ""; // one missing stylesheet should not lose the rest
        }
      }),
    );
    return Response.json({ css: [page.text, ...sheets].join("\n"), name: url, source: "url" });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "extract failed" }, { status: 502 });
  }
}
