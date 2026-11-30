import OpenAI, { toFile } from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';

export function provider() {
  const p = process.env.LLM_PROVIDER?.toLowerCase();
  if (p === 'openai' || p === 'gemini') return p;
  return process.env.OPENAI_API_KEY ? 'openai' : 'gemini';
}

let openaiClient;
function openai() {
  if (!process.env.OPENAI_API_KEY && !process.env.OPENAI_BASE_URL) {
    throw new Error('OPENAI_API_KEY is not set');
  }
  openaiClient ??= new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'not-needed',
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });
  return openaiClient;
}

// Whisper / TTS always talk to the real OpenAI API (not OPENAI_BASE_URL)
let audioClient;
function openaiAudio() {
  const apiKey = process.env.OPENAI_AUDIO_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
  audioClient ??= new OpenAI({ apiKey });
  return audioClient;
}

let geminiClient;
function gemini() {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
  geminiClient ??= new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return geminiClient;
}

// Primary model first, then fallbacks. Used when a model is overloaded (503),
// rate limited (429) or retired (404).
const RETRYABLE = new Set([404, 429, 500, 502, 503, 504]);
function geminiModelList() {
  const primary = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const extra = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-2.5-flash-lite')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([primary, ...extra])];
}

/**
 * Stream a reply token-by-token.
 * messages: [{ role: 'user' | 'assistant', content }]
 */
export async function* streamCompletion({ system, messages, signal }) {
  if (provider() === 'openai') {
    const stream = await openai().chat.completions.create(
      {
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        stream: true,
        messages: [{ role: 'system', content: system }, ...messages],
      },
      { signal }
    );
    for await (const part of stream) {
      const token = part.choices[0]?.delta?.content;
      if (token) yield token;
    }
    return;
  }

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  let lastErr;
  for (const name of geminiModelList()) {
    let started = false;
    try {
      const model = gemini().getGenerativeModel({ model: name, systemInstruction: system });
      const result = await model.generateContentStream({ contents }, { signal });
      for await (const chunk of result.stream) {
        const token = chunk.text();
        if (token) {
          started = true;
          yield token;
        }
      }
      return;
    } catch (err) {
      lastErr = err;
      // Only switch models if nothing has been sent to the user yet
      if (started || signal?.aborted || !RETRYABLE.has(err?.status)) throw err;
      console.warn(`[llm] ${name} failed (${err.status}), trying next model`);
    }
  }
  throw lastErr;
}

/** Non-streaming helper (summaries, titles). */
export async function complete({ system, messages }) {
  let out = '';
  for await (const token of streamCompletion({ system, messages })) out += token;
  return out;
}

/** Speech -> text. Whisper for OpenAI, inline audio for Gemini. */
export async function transcribe(buffer, mimeType = 'audio/webm') {
  const cleanMime = mimeType.split(';')[0] || 'audio/webm';
  const ext = cleanMime.split('/')[1]?.replace('x-', '') || 'webm';

  if (provider() === 'openai') {
    const file = await toFile(buffer, `voice.${ext}`, { type: cleanMime });
    const res = await openaiAudio().audio.transcriptions.create({
      file,
      model: 'whisper-1',
    });
    return res.text;
  }

  const parts = [
    { inlineData: { mimeType: cleanMime, data: buffer.toString('base64') } },
    { text: 'Transcribe this audio exactly. Reply with the transcript only.' },
  ];
  let lastErr;
  for (const name of geminiModelList()) {
    try {
      const model = gemini().getGenerativeModel({ model: name });
      const res = await model.generateContent(parts);
      return res.response.text().trim();
    } catch (err) {
      lastErr = err;
      if (!RETRYABLE.has(err?.status)) throw err;
      console.warn(`[llm] ${name} transcribe failed (${err.status}), trying next model`);
    }
  }
  throw lastErr;
}

/** Text -> speech (OpenAI TTS). Returns null when unsupported so the browser can fall back. */
export async function speak(text) {
  if (provider() !== 'openai') return null;
  const res = await openaiAudio().audio.speech.create({
    model: 'tts-1',
    voice: 'alloy',
    input: text.slice(0, 4000),
  });
  return Buffer.from(await res.arrayBuffer());
}

export function friendlyError(err) {
  const status = err?.status ?? err?.statusCode;
  if (status === 401 || status === 403) return 'The AI provider rejected the API key. Check your .env file.';
  if (status === 429) return 'The AI provider rate limit or quota was reached. Try again in a moment.';
  if (status === 503) return 'The AI model is overloaded right now. Please try again in a few seconds.';
  if (status === 404) return 'The configured AI model was not found. Check GEMINI_MODEL / OPENAI_MODEL in .env.local.';
  if (/API_KEY is not set/.test(err?.message || '')) return err.message;
  return err?.message || 'Something went wrong while generating a reply.';
}