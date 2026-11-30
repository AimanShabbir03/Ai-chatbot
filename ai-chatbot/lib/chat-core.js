import mongoose from 'mongoose';
import { connectDB } from './db.js';
import { Conversation, Message } from './models.js';
import { streamCompletion, complete, friendlyError } from './llm.js';

// ---- Memory settings ----
// Unsummarised messages are sent verbatim. Once WINDOW + SUMMARIZE_AFTER of them
// pile up, the oldest ones are folded into a rolling summary stored on the
// conversation and injected into the system prompt.
const WINDOW = 14;
const SUMMARIZE_AFTER = 10;
const MAX_CHARS = 8000;

const SYSTEM = `You are Lumen, a helpful and concise AI assistant. Use Markdown when it improves clarity.
Use the conversation history and any memory summary to stay consistent, and do not ask for information the user already gave you.`;

const sortById = { createdAt: 1, _id: 1 };

function toHistory(docs) {
  // Alternate roles, start with a user turn (required by some providers)
  const out = [];
  for (const m of docs) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else out.push({ role: m.role, content: m.content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

async function maybeSummarize(conv) {
  const all = await Message.find({ conversationId: conv._id }).sort(sortById).lean();
  const cutoff = all.length - WINDOW;
  if (cutoff - conv.summarizedCount < SUMMARIZE_AFTER) return;

  const transcript = all
    .slice(conv.summarizedCount, cutoff)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n');

  const summary = await complete({
    system: 'You maintain a compact running memory of a conversation between a user and an AI assistant.',
    messages: [
      {
        role: 'user',
        content: `Existing summary:\n${conv.summary || '(none)'}\n\nNew messages:\n${transcript}\n\nWrite the updated summary in at most 200 words. Keep names, user facts, preferences, decisions and open tasks.`,
      },
    ],
  });

  conv.summary = summary.trim();
  conv.summarizedCount = cutoff;
  await conv.save();
}

async function generateTitle(conv, firstMessage, reply) {
  const raw = await complete({
    system: 'You write short chat titles.',
    messages: [
      {
        role: 'user',
        content: `Write a title of 2-5 words for this conversation. No quotes, no punctuation at the end.\n\nUser: ${firstMessage.slice(0, 500)}\nAssistant: ${reply.slice(0, 500)}`,
      },
    ],
  });
  const title = raw.trim().replace(/^["']|["']$/g, '').slice(0, 60);
  if (title) {
    conv.title = title;
    await conv.save();
  }
  return title;
}

/**
 * One chat turn as an async generator of events:
 *  meta -> ack -> token* -> done [-> title]   (or error)
 * Used by both the WebSocket server and the HTTP streaming fallback.
 */
export async function* runChat({ userId, conversationId, content, signal }) {
  const t0 = Date.now();
  const log = (m) => console.log(`[chat] ${m} +${Date.now() - t0}ms`);

  content = String(content ?? '').trim();
  if (!content) throw new Error('Message is empty.');
  if (content.length > MAX_CHARS) throw new Error('Message is too long.');

  await connectDB();
  log('db connected');

  let conv;
  let isNew = false;
  if (conversationId) {
    if (!mongoose.isValidObjectId(conversationId)) throw new Error('Invalid conversation.');
    conv = await Conversation.findOne({ _id: conversationId, userId });
    if (!conv) throw new Error('Conversation not found.');
  } else {
    conv = await Conversation.create({ userId, title: content.slice(0, 48) });
    isNew = true;
  }
  yield { type: 'meta', conversationId: String(conv._id), title: conv.title, isNew };
  log('conversation ready');

  // Save the user message and load earlier history in parallel (saves one DB round trip)
  const userMsgId = new mongoose.Types.ObjectId();
  const [userMsg, prior] = await Promise.all([
    Message.create({ _id: userMsgId, conversationId: conv._id, userId, role: 'user', content }),
    Message.find({ conversationId: conv._id, _id: { $ne: userMsgId } })
      .sort(sortById)
      .skip(conv.summarizedCount)
      .lean(),
  ]);
  yield { type: 'ack', id: String(userMsg._id) };
  log('message saved, history loaded');

  // Context: rolling summary + everything not yet summarised + the new message
  const history = toHistory([...prior, { role: 'user', content }]);
  const system = conv.summary
    ? `${SYSTEM}\n\nMemory - summary of the earlier part of this conversation:\n${conv.summary}`
    : SYSTEM;

  let full = '';
  let stopped = false;
  log('calling model');
  try {
    for await (const token of streamCompletion({ system, messages: history, signal })) {
      if (!full) log('first token');
      full += token;
      yield { type: 'token', token };
      if (signal?.aborted) {
        stopped = true;
        break;
      }
    }
  } catch (err) {
    if (signal?.aborted || err?.name === 'AbortError') {
      stopped = true;
    } else {
      console.error('[chat] model error:', err);
      if (full) await Message.create({ conversationId: conv._id, userId, role: 'assistant', content: full });
      yield { type: 'error', message: friendlyError(err) };
      return;
    }
  }
  log('stream finished');

  let saved = null;
  if (full) {
    saved = await Message.create({ conversationId: conv._id, userId, role: 'assistant', content: full });
    await Conversation.updateOne({ _id: conv._id }, { lastMessageAt: new Date() });
  } else if (!stopped) {
    yield { type: 'error', message: 'The model returned an empty response.' };
    return;
  }
  yield { type: 'done', id: saved ? String(saved._id) : null, stopped };

  // Post-processing after the reply is already delivered
  try {
    await maybeSummarize(conv);
  } catch (err) {
    console.error('[memory] summarise failed:', err.message);
  }
  if (isNew && full) {
    try {
      const title = await generateTitle(conv, content, full);
      if (title) yield { type: 'title', title };
    } catch (err) {
      console.error('[title] failed:', err.message);
    }
  }
}