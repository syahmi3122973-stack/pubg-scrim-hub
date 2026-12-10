import { DurableObject } from 'cloudflare:workers';

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
const MAX_PAYLOAD_BYTES = 262_144; // 256 KiB safety ceiling per WS message

function isAllowedOrigin(origin) {
  if (!origin) return true; // OBS Browser Source CEF or native clients without Origin
  if (origin === 'https://scrim.rykhor.my' || origin === 'https://www.scrim.rykhor.my') return true;
  if (/^https:\/\/[a-z0-9.-]+\.scrim\.rykhor\.my$/i.test(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+-syahmi3122973-stack[a-z0-9-]*\.vercel\.app$/i.test(origin)) return true;
  if (/^https:\/\/pubg-[a-z0-9-]+\.vercel\.app$/i.test(origin)) return true;
  return false;
}

function corsHeadersFor(req) {
  const origin = req.headers.get('Origin') || '';
  const allowOrigin = origin && isAllowedOrigin(origin) ? origin : 'https://scrim.rykhor.my';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

/**
 * Hibernatable WebSocket room relay for ScrimHub live overlay & standings sync.
 * Zero data egress fees and 0 compute billing while sockets wait in hibernation.
 */
export class OverlayRoomRelay extends DurableObject {
  async fetch(request) {
    const upgradeHeader = request.headers.get('Upgrade') || '';
    if (upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ connectedAt: Date.now() });

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(ws, message) {
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (!raw || raw.length > MAX_PAYLOAD_BYTES) return;

    if (raw === '{"type":"PING"}' || raw === 'ping') {
      try {
        ws.send('{"type":"PONG"}');
      } catch {
        // Ignore closed socket
      }
      return;
    }

    const peers = this.ctx.getWebSockets();
    for (const peer of peers) {
      if (peer === ws) continue;
      try {
        peer.send(raw);
      } catch {
        try {
          peer.close(1011, 'Peer send error');
        } catch {
          // Ignore close error
        }
      }
    }
  }

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code, reason || 'Normal closure');
    } catch {
      // Already closed
    }
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, 'Socket error');
    } catch {
      // Already closed
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeadersFor(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const origin = request.headers.get('Origin');
    if (!isAllowedOrigin(origin)) {
      return new Response('Origin not allowed', { status: 403, headers: cors });
    }

    if (url.pathname === '/health' || url.pathname === '/') {
      return Response.json(
        { ok: true, service: 'scrimhub-realtime', transport: 'cloudflare-durable-objects' },
        { headers: cors }
      );
    }

    if (url.pathname === '/ws') {
      const roomId = String(url.searchParams.get('room') || '').trim();
      if (!ROOM_ID_RE.test(roomId)) {
        return new Response('Invalid room ID', { status: 400, headers: cors });
      }
      const id = env.OVERLAY_ROOMS.idFromName(roomId);
      const stub = env.OVERLAY_ROOMS.get(id);
      return stub.fetch(request);
    }

    return new Response('Not found', { status: 404, headers: cors });
  },
};
