import { TWENTYONE_COMPONENTS } from "@/lib/twentyone/catalog";
import { guard } from "@/server/guard";

export async function GET(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const q = (new URL(req.url).searchParams.get("q") ?? "").toLowerCase().trim();
  const components = TWENTYONE_COMPONENTS.filter((c) => `${c.name} ${c.category} ${c.description}`.toLowerCase().includes(q));
  return Response.json({ count: components.length, components });
}
