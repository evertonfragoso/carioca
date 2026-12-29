import { createBot } from '../bots/index.js';
import type { BotLevel, BotStrategy, ClientMessage, PlayerId, ServerMessage } from '../shared/index.js';
import type { DurableObjectState, Env, ServerWebSocket } from './cf-types.js';
import { RoomService } from './room-core.js';
import { SqlRoomStore } from './storage.js';
import { MAX_CLIENT_MESSAGE_BYTES, parseClientMessage } from './validation.js';

// Structural WebSocketPair global available in Cloudflare Workers runtime.
declare const WebSocketPair: {
  new (): { 0: ServerWebSocket; 1: ServerWebSocket };
};

interface SocketAttachment {
  playerId: PlayerId | null;
  code: string;
}

function makeBots(): Record<BotLevel, BotStrategy> {
  const rng = { next: () => Math.random() };
  return {
    easy: createBot('easy', rng),
    medium: createBot('medium', rng),
    hard: createBot('hard', rng),
  };
}

export class RoomDO {
  private readonly state: DurableObjectState;
  private readonly env: Env;
  private readonly store: SqlRoomStore;
  private readonly bots: Record<BotLevel, BotStrategy>;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
    this.store = new SqlRoomStore(state.storage.sql);
    this.bots = makeBots();
  }

  private getAttachment(ws: ServerWebSocket): SocketAttachment | null {
    const raw = ws.deserializeAttachment?.();
    if (!raw || typeof raw !== 'object') return null;
    const att = raw as Partial<SocketAttachment>;
    if (typeof att.code !== 'string') return null;
    return { playerId: typeof att.playerId === 'string' ? att.playerId : null, code: att.code };
  }

  private sendToPlayer(playerId: PlayerId, message: ServerMessage): void {
    const payload = JSON.stringify(message);
    for (const ws of this.state.getWebSockets?.() ?? []) {
      const att = this.getAttachment(ws);
      if (att?.playerId === playerId) {
        try {
          ws.send(payload);
        } catch {
          // Ignore closed sockets.
        }
      }
    }
  }

  private serviceFor(code: string): RoomService {
    return new RoomService({
      code,
      store: this.store,
      bots: this.bots,
      transport: {
        send: (playerId: PlayerId, message: ServerMessage) => this.sendToPlayer(playerId, message),
        scheduleAlarm: (atMs: number) => this.state.storage.setAlarm(atMs),
        clearAlarm: () => this.state.storage.deleteAlarm(),
        onLobbyUpdate: async (roomCode, isPublic, players, joinable) => {
          const lobbyId = this.env.LOBBY_DO.idFromName('global');
          const lobby = this.env.LOBBY_DO.get(lobbyId);
          await lobby.fetch('https://lobby/rooms', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code: roomCode, isPublic, players, joinable }),
          });
        },
      },
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const code = url.searchParams.get('code') ?? '';
    if (url.pathname === '/issue' && request.method === 'POST') {
      if (!code) return new Response('Missing room code', { status: 400 });
      if (this.store.isIssued()) return new Response('Room code already issued', { status: 409 });
      this.store.markIssued();
      return Response.json({ code });
    }
    if (!code) return new Response('Missing room code', { status: 400 });

    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }

    this.store.setRoomCode(code);

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.state.acceptWebSocket?.(server);
    server.serializeAttachment?.({ playerId: null, code } satisfies SocketAttachment);

    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  async webSocketMessage(ws: ServerWebSocket, message: string | ArrayBuffer): Promise<void> {
    const att = this.getAttachment(ws);
    const code = att?.code ?? this.store.getRoomCode() ?? '';
    if (!code) {
      ws.send(JSON.stringify({ type: 'error', code: 'roomNotFound' } satisfies ServerMessage));
      return;
    }

    const service = this.serviceFor(code);
    const reply = (msg: ServerMessage) => {
      if (msg.type === 'joined') {
        ws.serializeAttachment?.({ playerId: msg.playerId, code } satisfies SocketAttachment);
      }
      try {
        ws.send(JSON.stringify(msg));
      } catch {
        // Ignore closed sockets.
      }
    };

    try {
      if (typeof message !== 'string' && message.byteLength > MAX_CLIENT_MESSAGE_BYTES) {
        reply({ type: 'error', code: 'invalidAction' });
        return;
      }
      const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
      const msg = parseClientMessage(raw);
      if (!msg) {
        reply({ type: 'error', code: 'invalidAction' });
        return;
      }
      const previousId = att?.playerId ?? null;
      const nextId = await service.handleMessage(previousId, msg, reply);
      if (nextId !== previousId) {
        ws.serializeAttachment?.({ playerId: nextId, code } satisfies SocketAttachment);
      }
    } catch {
      reply({ type: 'error', code: 'invalidAction' });
    }
  }

  async webSocketClose(ws: ServerWebSocket, code = 1000, reason = ''): Promise<void> {
    const att = this.getAttachment(ws);
    const otherSocketConnected =
      att?.playerId !== null &&
      att?.playerId !== undefined &&
      (this.state.getWebSockets?.() ?? []).some(
        (other) => other !== ws && this.getAttachment(other)?.playerId === att.playerId,
      );
    if (att?.playerId && att.code && !otherSocketConnected) {
      await this.serviceFor(att.code).handleDisconnect(att.playerId);
    }
    try {
      ws.close(code, reason);
    } catch {
      // Socket is already closed.
    }
  }

  async webSocketError(ws: ServerWebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    const code = this.store.getRoomCode();
    if (!code) return;
    await this.serviceFor(code).onAlarm();
  }
}
