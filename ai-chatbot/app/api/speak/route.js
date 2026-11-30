import { auth } from '@clerk/nextjs/server';
import { speak, friendlyError } from '@/lib/llm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const { userId } = await auth();
  if (!userId) return new Response('Unauthorized', { status: 401 });

  const { text } = await req.json().catch(() => ({}));
  if (!text || typeof text !== 'string') {
    return Response.json({ error: 'No text.' }, { status: 400 });
  }

  try {
    const audio = await speak(text);
    // 501 => client falls back to the browser's built-in speech synthesis
    if (!audio) return Response.json({ error: 'TTS not available for this provider.' }, { status: 501 });
    return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[speak]', err);
    return Response.json({ error: friendlyError(err) }, { status: 500 });
  }
}
