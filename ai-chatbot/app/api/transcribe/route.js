import { auth } from '@clerk/nextjs/server';
import { transcribe, friendlyError } from '@/lib/llm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 25 * 1024 * 1024; // Whisper limit

export async function POST(req) {
  const { userId } = await auth();
  if (!userId) return new Response('Unauthorized', { status: 401 });

  const form = await req.formData();
  const file = form.get('audio');
  if (!file || typeof file === 'string' || !file.size) {
    return Response.json({ error: 'No audio received.' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: 'Recording is too long.' }, { status: 413 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const text = await transcribe(buffer, file.type || 'audio/webm');
    return Response.json({ text: text.trim() });
  } catch (err) {
    console.error('[transcribe]', err);
    return Response.json({ error: friendlyError(err) }, { status: 500 });
  }
}
