import { canvasHub } from "@/server/canvas-hub";
import { guard } from "@/server/guard";

export async function GET(req: Request) {
  const refused = guard(req);
  if (refused) return refused;
  const params = new URL(req.url).searchParams;
  const project = params.get("project") ?? canvasHub.projectId;
  const client = params.get("client") ?? "";
  const encoder = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          stop();
        }
      };
      const unsubscribe = canvasHub.subscribe(project, client, (event) => send(`data: ${JSON.stringify(event)}\n\n`));
      // Keeps idle connections open and finds dead ones.
      const beat = setInterval(() => send(": beat\n\n"), 25_000);
      stop = () => {
        clearInterval(beat);
        unsubscribe();
      };
      req.signal.addEventListener("abort", stop);
    },
    cancel: () => stop(),
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
