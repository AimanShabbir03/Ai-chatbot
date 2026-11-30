'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import MessageBubble from './MessageBubble';
import Composer from './Composer';
import { sendChat } from '@/lib/chat-client';
import { speak, stopSpeaking } from '@/lib/voice';

const SUGGESTIONS = [
  'Explain React Server Components with a small example',
  'Help me prepare for a frontend interview',
  'Write a polite email asking for a deadline extension',
  'Give me a 20-minute home workout',
];

export default function ChatWindow({ initialMessages, initialConversationId, title }) {
  const { getToken } = useAuth();
  const pathname = usePathname();

  const [messages, setMessages] = useState(initialMessages);
  const [streaming, setStreaming] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);

  const cidRef = useRef(initialConversationId);
  const abortRef = useRef(null);
  const streamingRef = useRef(false);
  const voiceRef = useRef(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    voiceRef.current = voiceMode;
    if (!voiceMode) stopSpeaking();
  }, [voiceMode]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  // "New chat" clicked while this window still shows a conversation that was
  // created in-place (URL rewritten with history.replaceState): start fresh.
  useEffect(() => {
    if (pathname === '/chat' && cidRef.current) {
      abortRef.current?.abort();
      stopSpeaking();
      cidRef.current = null;
      setMessages([]);
    }
  }, [pathname]);

  useEffect(() => () => stopSpeaking(), []);

  const send = useCallback(
    async (text) => {
      const content = text.trim();
      if (!content || streamingRef.current) return;

      stopSpeaking();
      const uid = crypto.randomUUID();
      const userId = `u-${uid}`;
      const botId = `a-${uid}`;
      const patch = (id, fn) =>
        setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...fn(m) } : m)));

      // Optimistic UI: both bubbles appear instantly, before the server answers
      setMessages((list) => [
        ...list,
        { id: userId, role: 'user', content, status: 'sending' },
        { id: botId, role: 'assistant', content: '', status: 'streaming' },
      ]);
      streamingRef.current = true;
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      let full = '';
      let failed = false;

      const fail = (message) => {
        failed = true;
        patch(botId, () => ({ status: 'error', error: message }));
        patch(userId, (m) => (m.status === 'sending' ? { status: 'failed' } : {}));
      };

      try {
        await sendChat({
          getToken,
          conversationId: cidRef.current,
          content,
          signal: controller.signal,
          onEvent: (event) => {
            switch (event.type) {
              case 'meta':
                if (event.isNew) {
                  cidRef.current = event.conversationId;
                  window.history.replaceState(null, '', `/chat/${event.conversationId}`);
                }
                window.dispatchEvent(new Event('chat:updated'));
                break;
              case 'ack':
                patch(userId, () => ({ status: 'sent' }));
                break;
              case 'token':
                full += event.token;
                patch(botId, () => ({ content: full }));
                break;
              case 'title':
                window.dispatchEvent(new Event('chat:updated'));
                break;
              case 'done':
                patch(botId, () => ({ status: 'done', stopped: !!event.stopped }));
                break;
              case 'error':
                fail(event.message);
                break;
            }
          },
        });
      } catch (err) {
        fail(err.message || 'Something went wrong.');
      } finally {
        streamingRef.current = false;
        setStreaming(false);
        abortRef.current = null;
      }

      if (!failed && full && voiceRef.current) speak(full);
    },
    [getToken]
  );

  const stop = () => abortRef.current?.abort();

  const retry = (botId) => {
    const index = messages.findIndex((m) => m.id === botId);
    const userMsg = messages[index - 1];
    if (!userMsg) return;
    setMessages((list) => list.filter((m) => m.id !== botId && m.id !== userMsg.id));
    send(userMsg.content);
  };

  return (
    <section className="chat">
      <header className="chat-head">
        <h1>{title}</h1>
        <button
          className="chip"
          data-on={voiceMode}
          onClick={() => setVoiceMode((v) => !v)}
          aria-pressed={voiceMode}
          title="Speak replies aloud and send voice notes automatically"
        >
          Voice mode: {voiceMode ? 'on' : 'off'}
        </button>
      </header>

      <div className="scroll">
        <div className="thread">
          {messages.length === 0 ? (
            <div className="empty">
              <h2>What are we working on?</h2>
              <p>Type, or tap the microphone and speak. Replies stream in as they are written.</p>
              <div className="suggestions">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => <MessageBubble key={m.id} message={m} onRetry={retry} />)
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <Composer onSend={send} onStop={stop} streaming={streaming} voiceMode={voiceMode} />
    </section>
  );
}
