import type { DurableObjectState } from './cf-types.js';
import { SqlLobbyStore } from './storage.js';

export class LobbyDO {
  private readonly store: SqlLobbyStore;

  constructor(state: DurableObjectState) {
    this.store = new SqlLobbyStore(state.storage.sql);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/rooms') {
      return Response.json({ rooms: this.store.list() });
    }
    if (request.method === 'POST' && url.pathname === '/rooms') {
      const body = (await request.json()) as {
        code: string;
        isPublic: boolean;
        players: number;
        joinable?: boolean;
      };
      if (body.isPublic && body.players > 0) {
        this.store.upsert(body.code, body.players, Boolean(body.joinable));
      } else {
        this.store.remove(body.code);
      }
      return Response.json({ ok: true });
    }
    return new Response('Not Found', { status: 404 });
  }
}
