import type { DurableObjectState } from './cf-types.js';
import { SqlLobbyStore } from './storage.js';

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
      if (body.isPublic && body.players > 0) {
        this.store.upsert(body.code, body.players, body.joinable);
      } else {
        this.store.remove(body.code);
      }
      return Response.json({ ok: true });
    }
    return new Response('Not Found', { status: 404 });
  }
}
