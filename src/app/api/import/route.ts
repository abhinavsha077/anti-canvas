import { isClaudeLink } from "@/lib/import";
import { fetchPublic } from "@/server/fetch-public";
import { guard, readJson } from "@/server/guard";

/** Reads one public page or source file for the Import dialog. */
export async function POST(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const body = await readJson<{ url?: string }>(req, 10_000);
  if (body instanceof Response) return body;
  const typed = typeof body.url === "string" ? body.url.trim() : "";
  let url = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  if (!typed || !URL.canParse(url)) return Response.json({ error: "Enter a web address" }, { status: 400 });
  if (isClaudeLink(url)) return Response.json({ error: "private", claude: true }, { status: 422 });
  url = url.replace(/^https?:\/\/(?:www\.)?github\.com\/([^/]+\/[^/]+)\/blob\//i, "https://raw.githubusercontent.com/$1/");
  try {
    const page = await fetchPublic(url);
    if (!page.ok) return Response.json({ error: `The site answered ${page.status}` }, { status: 502 });
    if (/\u0000/.test(page.text.slice(0, 2000))) return Response.json({ error: "That link is not a page. Download the file and drop it here." }, { status: 415 });
    return Response.json({ url: page.url, text: page.text });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Could not read that page" }, { status: 502 });
  }
}
