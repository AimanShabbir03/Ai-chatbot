// Browser-side transport: WebSocket first, HTTP streaming (NDJSON) as fallback.

let socket = null;
let connecting = null;
const handlers = new Map(); // requestId -> (event) => void

function wsUrl(token) {
  const base =
    process.env.NEXT_PUBLIC_WS_URL ||
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:3001`;
  return `${base}?token=${encodeURIComponent(token)}`;
}

function connect(getToken) {
  if (socket && socket.readyState === WebSocket.OPEN) return Promise.resolve(socket);
  if (connecting) return connecting;

  connecting = (async () => {
    const token = await getToken();
    if (!token) throw new Error('Not signed in');

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl(token));
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WebSocket timeout'));
      }, 3000);

      ws.onopen = () => {
        clearTimeout(timer);
        socket = ws;
        resolve(ws);
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error('WebSocket error'));
      };
      ws.onmessage = (e) => {
        try {
          const event = JSON.parse(e.data);
          handlers.get(event.requestId)?.(event);
        } catch {}
      };
      ws.onclose = () => {
        if (socket === ws) socket = null;
        // Fail any request still waiting on this socket
        handlers.forEach((h) => h({ type: 'error', message: 'Connection lost. Please retry.' }));
      };
    });
  })().finally(() => {
    connecting = null;
  });

  return connecting;
}

function viaSocket(ws, { conversationId, content, signal, onEvent }) {
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    handlers.set(requestId, (event) => {
      onEvent(event);
      if (event.type === 'done' || event.type === 'error') {
        handlers.delete(requestId);
        resolve();
      }
    });
    signal?.addEventListener('abort', () => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'stop', requestId }));
    });
    ws.send(JSON.stringify({ type: 'chat', requestId, conversationId, content }));
  });
}

async function viaHttp({ conversationId, content, signal, onEvent }) {
  let res;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId, content }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') return onEvent({ type: 'done', stopped: true });
    throw err;
  }
  if (!res.ok || !res.body) throw new Error(`Request failed (${res.status})`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line) onEvent(JSON.parse(line));
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') return onEvent({ type: 'done', stopped: true });
    throw err;
  }
}

/** Sends one message and streams events to onEvent. */
export async function sendChat({ getToken, ...opts }) {
  let ws;
  try {
    ws = await connect(getToken);
  } catch {
    return viaHttp(opts); // WebSocket unavailable -> HTTP streaming
  }
  return viaSocket(ws, opts);
}
