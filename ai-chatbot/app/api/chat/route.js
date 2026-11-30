import { auth } from '@clerk/nextjs/server';
import { runChat } from '@/lib/chat-core';
import { friendlyError } from '@/lib/llm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// HTTP streaming fallback (NDJSON) used when the WebSocket server is unreachable,
// e.g. when the Next.js app is deployed on a serverless platform.
export async function POST(req) {
  const { userId } = await auth();
  if (!userId) return new Response('Unauthorized', { status: 401 });

  const body = await req.json().catch(() => ({}));
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const write = (event) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        } catch {
          /* client went away */
        }
      };
      try {
        for await (const event of runChat({
          userId,
          conversationId: body.conversationId || null,
          content: body.content,
          signal: req.signal,
        })) {
          write(event);
        }
      } catch (err) {
        write({ type: 'error', message: friendlyError(err) });
      }
      try {
        controller.close();
      } catch {}
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
