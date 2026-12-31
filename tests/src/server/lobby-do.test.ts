import { describe, expect, it } from 'vitest';
import type { DurableObjectState, Env, SqlStorage } from '../../../src/server/cf-types.js';
import { LobbyDO } from '../../../src/server/lobby-do.js';
import worker from '../../../src/server/worker.js';

class MemoryLobbySql implements SqlStorage {
  private readonly rooms = new Map<string, { players: number; joinable: number }>();

  exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]): { toArray(): T[] } {
    const q = query.replace(/\s+/g, ' ').trim();
    const empty = { toArray: () => [] as T[] };
    if (q.startsWith('CREATE TABLE')) return empty;
    if (q.startsWith('INSERT INTO lobby_rooms')) {
      const [code, players, joinable] = bindings;
      this.rooms.set(String(code), { players: Number(players), joinable: Number(joinable) });
      return empty;
    }
    if (q.startsWith('DELETE FROM lobby_rooms')) {
      this.rooms.delete(String(bindings[0]));
      return empty;
    }
    if (q.startsWith('SELECT code, players, joinable FROM lobby_rooms')) {
      const rows = [...this.rooms.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([code, value]) => ({ code, players: value.players, joinable: value.joinable }));
      return { toArray: () => rows as T[] };
    }
    throw new Error(`Unsupported SQL in test: ${q}`);
  }
}

function makeLobby(): LobbyDO {
  const sql = new MemoryLobbySql();
  const state = {
    storage: {
      sql,
      setAlarm: async () => {},
      deleteAlarm: async () => {},
    },
  } as unknown as DurableObjectState;
  return new LobbyDO(state);
}

async function post(lobby: LobbyDO, body: string): Promise<Response> {
  return lobby.fetch(
    new Request('https://lobby/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    }),
  );
}

describe('LobbyDO', () => {
  it('upserts, lists, and removes public rooms from valid updates', async () => {
    const lobby = makeLobby();
    const publicUpdate = { code: 'ABC123', isPublic: true, players: 2, joinable: true };
    expect((await post(lobby, JSON.stringify(publicUpdate))).status).toBe(200);
    expect((await post(lobby, JSON.stringify({ ...publicUpdate, code: 'XYZ789', players: 1 }))).status).toBe(200);
    expect((await post(lobby, JSON.stringify({ ...publicUpdate, code: 'GONE01', players: 0 }))).status).toBe(200);

    const listed = await lobby.fetch(new Request('https://lobby/rooms'));
    expect(await listed.json()).toEqual({
      rooms: [
        { code: 'ABC123', players: 2, joinable: true },
        { code: 'XYZ789', players: 1, joinable: true },
      ],
    });

    expect(
      (await post(lobby, JSON.stringify({ code: 'ABC123', isPublic: false, players: 2, joinable: false })))
        .status,
    ).toBe(200);
    const afterRemove = await lobby.fetch(new Request('https://lobby/rooms'));
    expect(await afterRemove.json()).toEqual({
      rooms: [{ code: 'XYZ789', players: 1, joinable: true }],
    });
  });

  it('rejects malformed and oversized POST updates without mutating the list', async () => {
    const lobby = makeLobby();
    const valid = { code: 'ABC123', isPublic: true, players: 2, joinable: true };
    const invalidBodies = [
      '{',
      'null',
      '[]',
      '{}',
      JSON.stringify({ ...valid, extra: true }),
      JSON.stringify({ ...valid, code: 'bad code!' }),
      JSON.stringify({ ...valid, code: 'A'.repeat(17) }),
      JSON.stringify({ ...valid, isPublic: 'true' }),
      JSON.stringify({ ...valid, joinable: 'yes' }),
      JSON.stringify({ ...valid, players: -1 }),
      JSON.stringify({ ...valid, players: 5 }),
      JSON.stringify({ ...valid, players: 1.5 }),
      JSON.stringify({ ...valid, players: '2' }),
      JSON.stringify({ ...valid, pad: 'x'.repeat(600) }),
    ];

    for (const body of invalidBodies) {
      const response = await post(lobby, body);
      expect(response.status).toBe(400);
    }

    const listed = await lobby.fetch(new Request('https://lobby/rooms'));
    expect(await listed.json()).toEqual({ rooms: [] });
  });
});

describe('worker public routes and LobbyDO isolation', () => {
  it('does not forward public requests to the LobbyDO update endpoint', async () => {
    const lobbyCalls: string[] = [];
    const roomCalls: string[] = [];
    const env = {
      ROOM_DO: {
        idFromName: (name: string) => name,
        get: (id: unknown) => ({
          fetch: async (input: Request | string, init?: RequestInit) => {
            const url = typeof input === 'string' ? input : input.url;
            roomCalls.push(`${String(id)} ${init?.method ?? 'GET'} ${url}`);
            return Response.json({ code: 'ABC123' }, { status: 201 });
          },
        }),
      },
      LOBBY_DO: {
        idFromName: () => 'global',
        get: () => ({
          fetch: async (input: Request | string) => {
            const url = typeof input === 'string' ? input : input.url;
            lobbyCalls.push(url);
            return Response.json({ rooms: [] });
          },
        }),
      },
      ROOM_RATE_LIMIT: {
        limit: async () => ({ success: true }),
      },
    } as unknown as Env;

    const created = await worker.fetch(new Request('https://example/rooms', { method: 'POST' }), env);
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { code: string };
    expect(createdBody.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    expect(roomCalls).toHaveLength(1);
    expect(roomCalls[0]).toContain(' POST ');
    expect(roomCalls[0]).toContain(`/issue?code=${createdBody.code}`);
    expect(lobbyCalls).toEqual([]);

    const listed = await worker.fetch(new Request('https://example/rooms'), env);
    expect(listed.status).toBe(200);
    expect(lobbyCalls).toEqual(['https://lobby/rooms']);

    const unknown = await worker.fetch(
      new Request('https://example/lobby/rooms', {
        method: 'POST',
        body: JSON.stringify({ code: 'ABC123', isPublic: true, players: 2, joinable: true }),
      }),
      env,
    );
    expect(unknown.status).toBe(404);
    expect(lobbyCalls).toEqual(['https://lobby/rooms']);
  });

  it('forwards /rooms/live to the LobbyDO', async () => {
    const lobbyCalls: string[] = [];
    const env = {
      ROOM_DO: {
        idFromName: (name: string) => name,
        get: () => ({ fetch: async () => new Response('unexpected', { status: 500 }) }),
      },
      LOBBY_DO: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async (input: Request | string) => {
            const url = typeof input === 'string' ? input : input.url;
            lobbyCalls.push(url);
            return new Response(null, { status: 200 });
          },
        }),
      },
      ROOM_RATE_LIMIT: { limit: async () => ({ success: false }) },
    } as unknown as Env;

    const res = await worker.fetch(
      new Request('https://example/rooms/live', { headers: { Upgrade: 'websocket' } }),
      env,
    );
    expect(res.status).toBe(200);
    expect(lobbyCalls).toEqual(['https://example/rooms/live']);
  });
});

describe('LobbyDO live room list (D-055)', () => {
  it('returns 426 for non-WebSocket requests to /rooms/live', async () => {
    const lobby = makeLobby();
    const res = await lobby.fetch(new Request('https://lobby/rooms/live'));
    expect(res.status).toBe(426);
  });

  it('broadcasts room list updates to connected sockets and handles hibernation events', async () => {
    const sql = new MemoryLobbySql();
    const sent: string[] = [];
    const closed: { code?: number; reason?: string }[] = [];
    const ws = {
      send: (message: string) => sent.push(message),
      close: (code?: number, reason?: string) => closed.push({ code, reason }),
    };
    const sockets = [ws];
    const state = {
      storage: {
        sql,
        setAlarm: async () => {},
        deleteAlarm: async () => {},
      },
      acceptWebSocket: () => {},
      getWebSockets: () => sockets,
    } as unknown as DurableObjectState;

    const lobby = new LobbyDO(state);

    // Client messages are ignored.
    await lobby.webSocketMessage?.(ws, 'ping');
    expect(sent).toEqual([]);

    // Valid room update broadcasts the new RoomList.
    await post(lobby, JSON.stringify({ code: 'LIVE01', isPublic: true, players: 1, joinable: true }));
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0])).toEqual({
      rooms: [{ code: 'LIVE01', players: 1, joinable: true }],
    });

    // Identical update does not re-broadcast.
    await post(lobby, JSON.stringify({ code: 'LIVE01', isPublic: true, players: 1, joinable: true }));
    expect(sent).toHaveLength(1);

    // Removing the room broadcasts the empty list.
    await post(lobby, JSON.stringify({ code: 'LIVE01', isPublic: true, players: 0, joinable: false }));
    expect(sent).toHaveLength(2);
    expect(JSON.parse(sent[1])).toEqual({ rooms: [] });

    await lobby.webSocketClose?.(ws, 1000, 'bye');
    expect(closed).toEqual([{ code: 1000, reason: 'bye' }]);
  });
});
