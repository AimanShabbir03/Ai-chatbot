# Lumen - AI Chatbot (Next.js + Clerk + MongoDB + OpenAI/Gemini)

Streaming AI chat with authentication, persistent history, voice in/out, WebSockets and conversation memory.

## Features

| Requirement | Where it lives |
|---|---|
| **Authentication (Clerk)** | `middleware.js`, `app/sign-in`, `app/sign-up`, `ws-server.js` (verifies the Clerk JWT during the WebSocket upgrade) |
| **Streaming responses + Suspense** | `app/chat/[[...id]]/page.jsx` streams the page shell, wraps history in `<Suspense>`; tokens stream over WebSocket (HTTP fallback in `app/api/chat/route.js`) |
| **Message history in MongoDB** | `lib/models.js`, `components/ChatLoader.jsx` (RSC reads history), `lib/chat-core.js` (writes) |
| **Voice input/output** | `components/Composer.jsx` (MediaRecorder) -> `app/api/transcribe` (Whisper or Gemini); `app/api/speak` (OpenAI TTS, browser speech fallback) |
| **React Server Components** | `ChatLoader.jsx`, `ConversationList.jsx`, all `app/**/page.jsx` |
| **Optimistic UI** | `ChatWindow.jsx` (messages appear before the server confirms; "Sending / Not sent" states), `SidebarList.jsx` (instant delete) |
| **WebSockets** | `ws-server.js` + `lib/chat-client.js` |
| **Multi-turn memory (challenge)** | `lib/chat-core.js`: full recent history + rolling LLM-written summary stored on the conversation |

## Setup

```bash
npm install
cp .env.example .env.local     # fill in the keys
docker compose up -d           # local MongoDB (or use MongoDB Atlas)
npm run dev                    # Next.js on :3000 and WebSocket server on :3001
```

Open http://localhost:3000.

### Keys you need
1. **Clerk**: create an application at https://dashboard.clerk.com and copy the publishable + secret key.
2. **MongoDB**: `MONGODB_URI` (local Docker or Atlas).
3. **LLM**: set `LLM_PROVIDER=openai` with `OPENAI_API_KEY`, or `LLM_PROVIDER=gemini` with `GEMINI_API_KEY`.
   - Open-source models: set `OPENAI_BASE_URL` to any OpenAI-compatible server (Ollama: `http://localhost:11434/v1`) and `OPENAI_MODEL` to the model name.

## How it works

```
Browser ──WebSocket (Clerk JWT)──> ws-server.js ──> lib/chat-core.js ──> OpenAI / Gemini
   │                                                       │
   └── HTTP /api/chat (fallback) ──────────────────────────┤
                                                           └──> MongoDB (conversations, messages)
```

1. The browser opens a WebSocket to `ws-server.js`, passing its Clerk session token. The server verifies it before accepting the socket.
2. A message goes through `runChat()`: save the user message, build context (summary + recent messages), stream the model reply as `token` events, save the reply.
3. If the WebSocket is unreachable (e.g. the app is on Vercel), the client automatically uses the NDJSON streaming endpoint `/api/chat`, which runs the same `runChat()`.
4. Memory: once more than 24 messages are unsummarised, the oldest are folded into `conversation.summary`, which is injected into the system prompt on every turn. Tune `WINDOW` / `SUMMARIZE_AFTER` in `lib/chat-core.js`.

## Voice notes
- Microphone access needs `localhost` or HTTPS.
- Speech-to-text uses Whisper (`whisper-1`) with OpenAI, or Gemini audio understanding with `LLM_PROVIDER=gemini`. Gemini does not officially list WebM, so if transcription fails on Chrome, use the OpenAI provider for audio.
- "Voice mode" auto-sends your transcript and reads replies aloud. With Gemini (no TTS endpoint) the browser's built-in speech synthesis is used.

## Deployment
- `npm run build && npm start` runs both processes.
- WebSockets need a long-running server (Render, Railway, Fly.io, a VPS). On Vercel only the Next.js app can run, so deploy `ws-server.js` separately and set `NEXT_PUBLIC_WS_URL=wss://your-ws-host`, or skip it and rely on the HTTP streaming fallback.

## Known limits
- The WebSocket authenticates once at connect time (Clerk tokens are short-lived); a closed socket simply reconnects with a fresh token on the next message.
- "Retry" on a failed reply re-sends the prompt; if the user message had already been saved it will appear twice in history.
