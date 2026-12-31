import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientMessage, ServerMessage } from '../../../src/shared/index.js';
import type {
  DurableObjectState,
  DurableObjectStorage,
  Env,
  ServerWebSocket,
  SqlStorage,
} from '../../../src/server/cf-types.js';
import { RoomDO } from '../../../src/server/room-do.js';
import { SqlRoomStore } from '../../../src/server/storage.js';
import { MAX_CLIENT_MESSAGE_BYTES } from '../../../src/server/validation.js';

class MemorySqlStorage implements SqlStorage {
  private readonly rooms = new Map<string, string>();
  private readonly meta = new Map<string, string>();

  exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]): { toArray(): T[] } {
    const q = query.replace(/\s+/g, ' ').trim();
    const empty = { toArray: () => [] as T[] };
    if (q.startsWith('CREATE TABLE')) return empty;
    if (q.startsWith('SELECT data FROM rooms WHERE code = ?')) {
      const data = this.rooms.get(String(bindings[0]));
      return { toArray: () => (data === undefined ? [] : ([{ data }] as T[])) };
    }
    if (q.startsWith('INSERT INTO rooms')) {
      this.rooms.set(String(bindings[0]), String(bindings[1]));
      return empty;
    }
    if (q.startsWith('INSERT INTO meta')) {
      this.meta.set(String(bindings[0]), String(bindings[1]));
      return empty;
    }
    if (q.startsWith('SELECT value FROM meta WHERE key =')) {
      const match = /key = '([^']+)'/.exec(q);
      const key = match ? match[1] : String(bindings[0]);
      const value = this.meta.get(key);
      return { toArray: () => (value === undefined ? [] : ([{ value }] as T[])) };
    }
    throw new Error(`Unsupported SQL in test: ${q}`);
  }
}

class FakeSocket implements ServerWebSocket {
  sent: string[] = [];
  closed = false;
  private attachment: unknown = null;

  serializeAttachment(value: unknown): void {
    this.attachment = value === undefined ? null : structuredClone(value);
  }

  deserializeAttachment(): unknown {
    return this.attachment === null ? null : structuredClone(this.attachment);
  }

  send(message: string): void {
    if (this.closed) throw new Error('socket closed');
    this.sent.push(message);
  }

  close(): void {
    this.closed = true;
  }

  messages(): ServerMessage[] {
    return this.sent.map((m) => JSON.parse(m) as ServerMessage);
  }
}

let pendingServers: FakeSocket[] = [];

class FakeWebSocketPair {
  0: FakeSocket;
  1: FakeSocket;

  constructor() {
    this[0] = new FakeSocket();
    this[1] = new FakeSocket();
    pendingServers.push(this[1]);
  }
}

class FakeResponse {
  status: number;
  body: unknown;
  webSocket: unknown;

  constructor(body: unknown = null, init: { status?: number; webSocket?: unknown } = {}) {
    this.status = init.status ?? 200;
    this.body = body;
    this.webSocket = init.webSocket;
  }

  static json(data: unknown, init: { status?: number } = {}): FakeResponse {
    return new FakeResponse(JSON.stringify(data), init);
  }
}

class FakeDurableObjectState implements DurableObjectState {
  readonly storage: DurableObjectStorage;
  alarmAt: number | null = null;
  private readonly sockets: FakeSocket[] = [];

  constructor(sql: SqlStorage) {
    this.storage = {
      sql,
      setAlarm: async (atMs: number | Date) => {
        this.alarmAt = typeof atMs === 'number' ? atMs : atMs.getTime();
      },
      deleteAlarm: async () => {
        this.alarmAt = null;
      },
    };
  }

  acceptWebSocket(ws: ServerWebSocket): void {
    this.sockets.push(ws as FakeSocket);
  }

  getWebSockets(): ServerWebSocket[] {
    return this.sockets.filter((ws) => !ws.closed);
  }
}

interface LobbyCall {
  code: string;
  isPublic: boolean;
  players: number;
  joinable: boolean;
}

class FakeLobby {
  calls: LobbyCall[] = [];
  private paused = false;
  private gates: (() => void)[] = [];

  pause(): void {
    this.paused = true;
  }

  release(): void {
    this.paused = false;
    for (const gate of this.gates.splice(0)) gate();
  }

  async fetch(_input: Request | string, init?: RequestInit): Promise<FakeResponse> {
    const body = JSON.parse(String(init?.body ?? '{}')) as LobbyCall;
    this.calls.push(body);
    if (this.paused) {
      await new Promise<void>((resolve) => this.gates.push(resolve));
    }
    return new FakeResponse('{"ok":true}');
  }
}

function makeRoom(code = 'ROOM1') {
  const sql = new MemorySqlStorage();
  const store = new SqlRoomStore(sql);
  const state = new FakeDurableObjectState(sql);
  const lobby = new FakeLobby();
  const env = {
    ROOM_DO: { idFromName: (name: string) => name, get: () => ({ fetch: async () => new FakeResponse() }) },
    LOBBY_DO: {
      idFromName: () => 'global',
      get: () => ({ fetch: (input: Request | string, init?: RequestInit) => lobby.fetch(input, init) }),
    },
  } as unknown as Env;
  const room = new RoomDO(state, env);
  return { room, store, lobby, state };
}

async function connect(room: RoomDO, code = 'ROOM1'): Promise<FakeSocket> {
  const before = pendingServers.length;
  const res = await room.fetch(
    new Request(`https://room/rooms/${code}/ws?code=${code}`, { headers: { upgrade: 'websocket' } }),
  );
  expect(res.status).toBe(101);
  expect(pendingServers.length).toBe(before + 1);
  return pendingServers[pendingServers.length - 1];
}

function send(room: RoomDO, ws: FakeSocket, msg: ClientMessage): Promise<void> {
  return room.webSocketMessage(ws, JSON.stringify(msg));
}

function lastView(ws: FakeSocket): Extract<ServerMessage, { type: 'view' }> {
  const views = ws.messages().filter(
    (m): m is Extract<ServerMessage, { type: 'view' }> => m.type === 'view',
  );
  const view = views.at(-1);
  if (!view) throw new Error('No view sent');
  return view;
}

async function waitFor(predicate: () => boolean, label: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await Promise.resolve();
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const originalResponse = globalThis.Response;
const originalWebSocketPair = (globalThis as unknown as { WebSocketPair?: unknown }).WebSocketPair;

beforeAll(() => {
  (globalThis as { Response: unknown }).Response = FakeResponse;
  (globalThis as unknown as { WebSocketPair: unknown }).WebSocketPair = FakeWebSocketPair;
});

afterAll(() => {
  (globalThis as { Response: unknown }).Response = originalResponse;
  (globalThis as unknown as { WebSocketPair?: unknown }).WebSocketPair = originalWebSocketPair;
});

beforeEach(() => {
  pendingServers = [];
});

const CONFIG = { preset: 'fast', wrap: false, turnLimitSeconds: null } as const;

async function createRoom(
  room: RoomDO,
  code = 'ROOM1',
  config: { preset: 'fast'; wrap: boolean; turnLimitSeconds: number | null } = CONFIG,
): Promise<FakeSocket> {
  const issue = await room.fetch(new Request(`https://room/issue?code=${code}`, { method: 'POST' }));
  expect(issue.status).toBe(200);
  const ws = await connect(room, code);
  await send(room, ws, { type: 'createRoom', nickname: 'Ana', isPublic: false, config });
  return ws;
}

describe('RoomDO sockets and concurrent messages', () => {
  it('does not disconnect a player when an older socket closes', async () => {
    const { room, store } = makeRoom();
    const ws1 = await createRoom(room);
    const token = store.load('ROOM1')!.tokens.p0;

    const ws2 = await connect(room);
    await send(room, ws2, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ana', token });
    await room.webSocketClose(ws1);

    const snap = store.load('ROOM1')!;
    expect(snap.room.seats.find((s) => s.id === 'p0')!.connected).toBe(true);
  });

  it('keeps a reconnect saved when a delayed disconnect lobby update finishes last', async () => {
    const { room, store, lobby } = makeRoom();
    const ws0 = await createRoom(room);
    const ws1 = await connect(room);
    await send(room, ws1, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await send(room, ws0, { type: 'startGame' });

    const snap = store.load('ROOM1')!;
    snap.game!.status = 'roundOver';
    snap.readyForNextRound = ['p0'];
    store.save('ROOM1', snap);
    const p1Token = snap.tokens.p1;

    const callsBefore = lobby.calls.length;
    lobby.pause();
    const closeP = room.webSocketClose(ws1);
    await waitFor(() => lobby.calls.length > callsBefore, 'disconnect lobby update');

    const ws1b = await connect(room);
    const joinP = send(room, ws1b, {
      type: 'joinRoom',
      code: 'ROOM1',
      nickname: 'Ben',
      token: p1Token,
    });
    await waitFor(() => lobby.calls.length > callsBefore + 1, 'rejoin lobby update');
    lobby.release();
    await Promise.all([closeP, joinP]);

    const after = store.load('ROOM1')!;
    expect(after.room.seats.find((s) => s.id === 'p1')!.connected).toBe(true);
    expect(after.game!.roundIndex).toBe(1);
  });

  it('disconnects a joined seat when the socket closes during the lobby update', async () => {
    const { room, store, lobby } = makeRoom();
    await createRoom(room);

    const callsBefore = lobby.calls.length;
    lobby.pause();
    const ws1 = await connect(room);
    const joinP = send(room, ws1, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await waitFor(() => lobby.calls.length > callsBefore, 'join lobby update');

    const closeP = room.webSocketClose(ws1);
    lobby.release();
    await Promise.all([joinP, closeP]);

    const snap = store.load('ROOM1')!;
    expect(snap.room.seats.find((s) => s.id === 'p1')!.connected).toBe(false);
  });

  it('clears the socket player on leave so a later close does not disconnect a reused id', async () => {
    const { room, store } = makeRoom();
    await createRoom(room);
    const ws1 = await connect(room);
    await send(room, ws1, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await send(room, ws1, { type: 'leave' });
    expect(store.load('ROOM1')!.room.seats.map((s) => s.id)).toEqual(['p0']);

    const ws2 = await connect(room);
    await send(room, ws2, { type: 'joinRoom', code: 'ROOM1', nickname: 'Cara' });
    expect(store.load('ROOM1')!.room.seats.find((s) => s.id === 'p1')!.nickname).toBe('Cara');
    await room.webSocketClose(ws1);
    expect(store.load('ROOM1')!.room.seats.find((s) => s.id === 'p1')!.connected).toBe(true);
  });

  it('rejects a second join from an already connected socket', async () => {
    const { room, store } = makeRoom();
    const ws0 = await createRoom(room);

    await send(room, ws0, { type: 'joinRoom', code: 'ROOM1', nickname: 'Eve' });
    expect(ws0.messages()).toContainEqual({ type: 'error', code: 'invalidAction' });
    expect(store.load('ROOM1')!.room.seats).toHaveLength(1);

    await room.webSocketClose(ws0);
    expect(store.load('ROOM1')!.room.seats[0].connected).toBe(false);
  });

  it('requires a server-issued room code before createRoom', async () => {
    const { room, store } = makeRoom();
    const ws = await connect(room);
    await send(room, ws, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    expect(ws.messages()).toContainEqual({ type: 'error', code: 'invalidAction' });
    expect(store.load('ROOM1')).toBeNull();

    const issue = await room.fetch(new Request('https://room/issue?code=ROOM1', { method: 'POST' }));
    expect(issue.status).toBe(200);
    const ws2 = await connect(room);
    await send(room, ws2, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    expect(store.load('ROOM1')!.room.code).toBe('ROOM1');

    const secondIssue = await room.fetch(new Request('https://room/issue?code=ROOM1', { method: 'POST' }));
    expect(secondIssue.status).toBe(409);
  });

  it('keeps one turn deadline across reconnect and fires through alarm()', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(1_000);
      const { room, store, state } = makeRoom();
      const ws0 = await createRoom(room, 'ROOM1', { preset: 'fast', wrap: false, turnLimitSeconds: 30 });
      const ws1 = await connect(room);
      await send(room, ws1, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
      await send(room, ws0, { type: 'startGame' });
      const before = store.load('ROOM1')!;
      const p1Token = before.tokens.p1;
      expect(state.alarmAt).toBe(31_000);

      vi.setSystemTime(1_500);
      const ws1b = await connect(room);
      await send(room, ws1b, {
        type: 'joinRoom',
        code: 'ROOM1',
        nickname: 'Ben',
        token: p1Token,
      });
      expect(state.alarmAt).toBe(31_000);

      vi.setSystemTime(31_000);
      await room.alarm();
      const after = store.load('ROOM1')!;
      expect(after.game!.version).toBe(before.game!.version + 1);
      expect(after.game!.turn.seat).toBe(0);
      expect(state.alarmAt).toBe(61_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects malformed JSON shapes, unknown fields, and bad tokens at the socket boundary', async () => {
    const { room, store } = makeRoom();
    await createRoom(room);
    const ws = await connect(room);
    const before = ws.messages().length;
    const invalidPayloads = [
      '{',
      'null',
      '[]',
      '{}',
      JSON.stringify({ type: 'unknown' }),
      JSON.stringify({ type: 'joinRoom', code: 123, nickname: 'Eve' }),
      JSON.stringify({ type: 'joinRoom', code: 'ROOM1', nickname: 'Eve', extra: true }),
      JSON.stringify({ type: 'joinRoom', code: 'ROOM1', nickname: 'Eve', token: 123 }),
      JSON.stringify({
        type: 'joinRoom',
        code: 'ROOM1',
        nickname: 'Eve',
        token: 'x'.repeat(129),
      }),
      JSON.stringify({ type: 'startGame', extra: true }),
    ];

    for (const raw of invalidPayloads) await room.webSocketMessage(ws, raw);

    const errors = ws.messages().slice(before);
    expect(errors).toHaveLength(invalidPayloads.length);
    expect(errors.every((m) => m.type === 'error' && m.code === 'invalidAction')).toBe(true);
    expect(store.load('ROOM1')!.room.seats).toHaveLength(1);
  });

  it('rejects malformed actions before they reach the engine', async () => {
    const { room, store } = makeRoom();
    const ws = await createRoom(room);
    const before = ws.messages().length;
    const malformedActions = [
      { type: 'action', action: null, version: 0 },
      { type: 'action', action: { type: 'draw', source: 'deck' }, version: 0 },
      { type: 'action', action: { type: 'draw', source: 'pile', extra: true }, version: 0 },
      { type: 'action', action: { type: 'discard', cardId: 123 }, version: 0 },
      { type: 'action', action: { type: 'meld', combo: { kind: 'set', cardIds: 'bad' } }, version: 0 },
      {
        type: 'action',
        action: { type: 'meld', combo: { kind: 'set', cardIds: ['a', 'b', 'c'] } },
        version: 0,
      },
      {
        type: 'action',
        action: {
          type: 'goDown',
          combos: Array.from({ length: 5 }, () => ({ kind: 'set', cardIds: [] })),
        },
        version: 0,
      },
      { type: 'action', action: { type: 'draw', source: 'pile' }, version: '0' },
    ];

    for (const payload of malformedActions) {
      await room.webSocketMessage(ws, JSON.stringify(payload));
    }

    const errors = ws.messages().slice(before);
    expect(errors).toHaveLength(malformedActions.length);
    expect(errors.every((m) => m.type === 'error' && m.code === 'invalidAction')).toBe(true);
    expect(store.load('ROOM1')!.game).toBeNull();
  });

  it('rejects oversized text and binary messages without changing state', async () => {
    const { room, store } = makeRoom();
    await createRoom(room);
    const ws = await connect(room);
    const before = ws.messages().length;
    const oversized = JSON.stringify({
      type: 'joinRoom',
      code: 'ROOM1',
      nickname: 'E'.repeat(MAX_CLIENT_MESSAGE_BYTES),
    });

    await room.webSocketMessage(ws, oversized);
    const bytes = new TextEncoder().encode(oversized);
    await room.webSocketMessage(ws, bytes.buffer as ArrayBuffer);

    const errors = ws.messages().slice(before);
    expect(errors).toHaveLength(2);
    expect(errors.every((m) => m.type === 'error' && m.code === 'invalidAction')).toBe(true);
    expect(store.load('ROOM1')!.room.seats).toHaveLength(1);
  });

  it('resumes with remaining time (at least 15 s) after an active-player disconnect pause (D-052)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(1_000);
      const { room, store, state } = makeRoom();
      const ws0 = await createRoom(room, 'ROOM1', { preset: 'fast', wrap: false, turnLimitSeconds: 30 });
      const ws1 = await connect(room);
      await send(room, ws1, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
      await send(room, ws0, { type: 'startGame' });
      const p1Token = store.load('ROOM1')!.tokens.p1;
      expect(state.alarmAt).toBe(31_000);

      vi.setSystemTime(5_000);
      await room.webSocketClose(ws1);
      expect(state.alarmAt).toBeNull();
      expect(lastView(ws0).turnRemainingMs).toBeNull();

      vi.setSystemTime(9_000);
      const ws1b = await connect(room);
      await send(room, ws1b, {
        type: 'joinRoom',
        code: 'ROOM1',
        nickname: 'Ben',
        token: p1Token,
      });
      expect(state.alarmAt).toBe(35_000);
      expect(lastView(ws0).turnRemainingMs).toBe(26_000);
    } finally {
      vi.useRealTimers();
    }
  });
});
