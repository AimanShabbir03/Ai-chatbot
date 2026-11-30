import { createServer } from 'node:http';
import { config } from 'dotenv';
import { WebSocketServer } from 'ws';
import { verifyToken } from '@clerk/backend';

config({ path: '.env.local' });
config();

const { runChat } = await import('./lib/chat-core.js');
const { friendlyError } = await import('./lib/llm.js');

const PORT = Number(process.env.WS_PORT || 3001);

async function authenticate(token) {
  if (!token) return null;
  const res = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
  const payload = res?.data ?? res; // handles both @clerk/backend 1.x and 2.x return shapes
  return payload?.sub ?? null;
}

const server = createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('chat websocket server ok');
});

const wss = new WebSocketServer({ noServer: true });

// Authenticate during the HTTP upgrade, before the socket is accepted
server.on('upgrade', async (req, socket, head) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const userId = await authenticate(url.searchParams.get('token'));
    if (!userId) throw new Error('unauthorized');
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.userId = userId;
      wss.emit('connection', ws);
    });
  } catch {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.destroy();
  }
});

const send = (ws, payload) => {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
};

wss.on('connection', (ws) => {
  const running = new Map(); // requestId -> AbortController

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'stop') {
      running.get(msg.requestId)?.abort();
      return;
    }
    if (msg.type !== 'chat' || !msg.requestId) return;

    const controller = new AbortController();
    running.set(msg.requestId, controller);
    try {
      for await (const event of runChat({
        userId: ws.userId,
        conversationId: msg.conversationId || null,
        content: msg.content,
        signal: controller.signal,
      })) {
        send(ws, { ...event, requestId: msg.requestId });
      }
    } catch (err) {
      send(ws, { type: 'error', message: friendlyError(err), requestId: msg.requestId });
    } finally {
      running.delete(msg.requestId);
    }
  });

  ws.on('close', () => running.forEach((c) => c.abort()));
  ws.on('error', () => {});
});

server.listen(PORT, () => console.log(`[ws] listening on ws://localhost:${PORT}`));
