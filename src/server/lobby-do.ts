import type { DurableObjectState, ServerWebSocket } from './cf-types.js';
import { SqlLobbyStore } from './storage.js';

declare const WebSocketPair: {
  new (): { 0: ServerWebSocket; 1: ServerWebSocket };
};

interface LobbyUpdate {
  code: string;
  isPublic: boolean;
  players: number;
  joinable: boolean;
}

const MAX_LOBBY_UPDATE_BYTES = 512;

function isLobbyUpdate(value: unknown): value is LobbyUpdate {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  const keys = Object.keys(body);
  if (keys.some((key) => !['code', 'isPublic', 'players', 'joinable'].includes(key))) return false;
  return (
    typeof body.code === 'string' &&
    /^[A-Za-z0-9_-]{1,16}$/.test(body.code) &&
    typeof body.isPublic === 'boolean' &&
    typeof body.joinable === 'boolean' &&
    typeof body.players === 'number' &&
    Number.isInteger(body.players) &&
    body.players >= 0 &&
    body.players <= 4
  );
}

export class LobbyDO {
  private readonly state: DurableObjectState;
  private readonly store: SqlLobbyStore;

  constructor(state: DurableObjectState) {
    this.state = state;
    this.store = new SqlLobbyStore(state.storage.sql);
  }

  private broadcast(): void {
    const payload = JSON.stringify({ rooms: this.store.list() });
    for (const ws of this.state.getWebSockets?.() ?? []) {
      try {
        ws.send(payload);
      } catch {
        // Ignore closed sockets.
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/rooms/live') {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.state.acceptWebSocket?.(server);
      server.send(JSON.stringify({ rooms: this.store.list() }));
      return new Response(null, { status: 101, webSocket: client } as ResponseInit);
    }
    if (request.method === 'GET' && url.pathname === '/rooms') {
      return Response.json({ rooms: this.store.list() });
    }
    if (request.method === 'POST' && url.pathname === '/rooms') {
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > MAX_LOBBY_UPDATE_BYTES) {
        return new Response('Invalid lobby update', { status: 400 });
      }
      let body: unknown;
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        return new Response('Invalid lobby update', { status: 400 });
      }
      if (!isLobbyUpdate(body)) {
        return new Response('Invalid lobby update', { status: 400 });
      }
      const before = JSON.stringify(this.store.list());
      if (body.isPublic && body.players > 0) {
        this.store.upsert(body.code, body.players, body.joinable);
      } else {
        this.store.remove(body.code);
      }
      if (JSON.stringify(this.store.list()) !== before) {
        this.broadcast();
      }
      return Response.json({ ok: true });
    }
    return new Response('Not Found', { status: 404 });
  }

    async webSocketMessage(_ws: ServerWebSocket, _message: string | ArrayBuffer): Promise<void> {
    // Live room list is server-push only; ignore client messages.
  }

  async webSocketClose(ws: ServerWebSocket, code = 1000, reason = ''): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // Socket is already closed.
    }
  }

  async webSocketError(ws: ServerWebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
