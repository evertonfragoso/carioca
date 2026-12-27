import type { ClientMessage, PlayerId, ServerMessage } from '../shared/index.js';
import type { DurableObjectState, Env, ServerWebSocket } from './cf-types.js';
import { RoomService } from './room-core.js';
import { SqlRoomStore } from './storage.js';

// Structural WebSocketPair global available in Cloudflare Workers runtime.
declare const WebSocketPair: {
  new (): { 0: ServerWebSocket; 1: ServerWebSocket };
};

export class RoomDO {
  private readonly state: DurableObjectState;
  private readonly env: Env;
  private readonly store: SqlRoomStore;
  private readonly sockets = new Map<PlayerId, ServerWebSocket>();

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
    this.store = new SqlRoomStore(state.storage.sql);
  }

  private serviceFor(code: string): RoomService {
    return new RoomService({
      code,
      store: this.store,
      transport: {
        send: (playerId: PlayerId, message: ServerMessage) => {
          const ws = this.sockets.get(playerId);
          if (ws) ws.send(JSON.stringify(message));
        },
        scheduleAlarm: (atMs: number) => this.state.storage.setAlarm(atMs),
        clearAlarm: () => this.state.storage.deleteAlarm(),
        onLobbyUpdate: (roomCode, isPublic, players) => {
          const lobbyId = this.env.LOBBY_DO.idFromName('global');
          const lobby = this.env.LOBBY_DO.get(lobbyId);
          void lobby.fetch('https://lobby/rooms', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code: roomCode, isPublic, players }),
          });
        },
      },
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const code = url.searchParams.get('code') ?? '';
    if (!code) return new Response('Missing room code', { status: 400 });

    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.state.acceptWebSocket?.(server);

    const service = this.serviceFor(code);
    let connectionPlayerId: PlayerId | null = null;

    const wsTarget = server as unknown as {
      addEventListener?: (type: string, listener: (ev: { data?: unknown }) => void) => void;
    };
    wsTarget.addEventListener?.('message', (ev) => {
      try {
        const raw = typeof ev.data === 'string' ? ev.data : '';
        const msg = JSON.parse(raw) as ClientMessage;
        const nextId = service.handleMessage(connectionPlayerId, msg);
        if (nextId && nextId !== connectionPlayerId) {
          connectionPlayerId = nextId;
          this.sockets.set(nextId, server);
        }
      } catch {
        server.send(JSON.stringify({ type: 'error', code: 'invalidAction' } satisfies ServerMessage));
      }
    });
    wsTarget.addEventListener?.('close', () => {
      if (connectionPlayerId) {
        this.sockets.delete(connectionPlayerId);
        service.handleDisconnect(connectionPlayerId);
      }
    });

    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  async alarm(): Promise<void> {
    const snap = this.store.load('');
    if (snap) {
      this.serviceFor(snap.room.code).onAlarm();
    }
  }
}
