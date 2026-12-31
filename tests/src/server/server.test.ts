import { describe, expect, it } from 'vitest';
import type {
  Action,
  BotLevel,
  BotStrategy,
  GameConfig,
  GameEvent,
  PlayerId,
  PlayerView,
  Rng,
  ServerMessage,
} from '../../../src/shared/index.js';
import { createBot } from '../../../src/bots/index.js';
import { scoreHand } from '../../../src/engine/index.js';
import { RoomService } from '../../../src/server/room-core.js';
import type { RoomSnapshot, RoomStore } from '../../../src/server/storage.js';

function makeRng(seed = 7): Rng {
  let s = seed >>> 0;
  return {
    next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    },
  };
}

class MemoryRoomStore implements RoomStore {
  private readonly data = new Map<string, string>();
  private issued = false;
  load(code: string): RoomSnapshot | null {
    const raw = this.data.get(code);
    return raw ? (JSON.parse(raw) as RoomSnapshot) : null;
  }
  save(code: string, snapshot: RoomSnapshot): void {
    this.data.set(code, JSON.stringify(snapshot));
  }
  isIssued(): boolean {
    return this.issued;
  }
  markIssued(): void {
    this.issued = true;
  }
}

function makeHarness(
  store = new MemoryRoomStore(),
  bots?: { easy: BotStrategy },
  now: () => number = () => 1_000,
) {
  store.markIssued();
  const sent = new Map<PlayerId, ServerMessage[]>();
  const lobbyUpdates: { code: string; isPublic: boolean; players: number; joinable: boolean }[] = [];
  let alarmAt: number | null = null;
  let tokenSeq = 0;

  const service = new RoomService({
    code: 'ROOM1',
    store,
    rng: makeRng(42),
    now,
    makeToken: () => `tok-${++tokenSeq}`,
    bots,
    transport: {
      send(playerId, message) {
        const list = sent.get(playerId) ?? [];
        list.push(message);
        sent.set(playerId, list);
      },
      scheduleAlarm(atMs) {
        alarmAt = atMs;
      },
      clearAlarm() {
        alarmAt = null;
      },
      onLobbyUpdate(code, isPublic, players, joinable) {
        lobbyUpdates.push({ code, isPublic, players, joinable });
      },
    },
  });

  return {
    service,
    store,
    sent,
    lobbyUpdates,
    getAlarm: () => alarmAt,
    lastViewMessage(playerId: PlayerId): Extract<ServerMessage, { type: 'view' }> {
      const msgs = sent.get(playerId) ?? [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].type === 'view') return msgs[i] as Extract<ServerMessage, { type: 'view' }>;
      }
      throw new Error(`No view sent to ${playerId}`);
    },
    lastView(playerId: PlayerId): PlayerView {
      return this.lastViewMessage(playerId).view;
    },
    lastError(playerId: PlayerId) {
      const msgs = sent.get(playerId) ?? [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].type === 'error') return (msgs[i] as Extract<ServerMessage, { type: 'error' }>).code;
      }
      return null;
    },
  };
}

const CONFIG: GameConfig = { preset: 'fast', wrap: false, turnLimitSeconds: 30 };

describe('RoomService', () => {
  it('creates/joins a room, enforces server authority, and isolates private hands', async () => {
    const h = makeHarness();
    const p0 = await h.service.handleMessage(null, {
      type: 'createRoom',
      nickname: 'Ana',
      isPublic: true,
      config: CONFIG,
    });
    expect(p0).toBe('p0');
    expect(h.lobbyUpdates[0]).toEqual({ code: 'ROOM1', isPublic: true, players: 1, joinable: true });

    const p1 = await h.service.handleMessage(null, {
      type: 'joinRoom',
      code: 'ROOM1',
      nickname: 'Ben',
    });
    expect(p1).toBe('p1');

    // Non-host cannot start the game.
    await h.service.handleMessage('p1', { type: 'startGame' });
    expect(h.lastError('p1')).toBe('notHost');

    // Host starts game.
    await h.service.handleMessage('p0', { type: 'startGame' });
    const snap = h.service.getSnapshot()!;
    expect(snap.game).not.toBeNull();
    const v0 = h.lastView('p0');
    const v1 = h.lastView('p1');

    // Private-hand isolation: p0 view contains no p1 card id and no draw-pile card id.
    const serialized0 = JSON.stringify(v0);
    for (const card of snap.game!.players[1].hand) {
      expect(serialized0).not.toContain(`"${card.id}"`);
    }
    for (const card of snap.game!.drawPile) {
      expect(serialized0).not.toContain(`"${card.id}"`);
    }
    // Secret tokens never appear in room or view messages.
    expect(serialized0).not.toContain('tok-');
    expect(v1.you).toBe('p1');

    // Stale version is rejected.
    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'draw', source: 'pile' },
      version: 999,
    });
    expect(h.lastError('p1')).toBe('staleVersion');

    // Out-of-turn action is rejected even with valid version.
    await h.service.handleMessage('p0', {
      type: 'action',
      action: { type: 'draw', source: 'pile' },
      version: snap.game!.version,
    });
    expect(h.lastError('p0')).toBe('notYourTurn');
  });

  it('pauses on active-player disconnect, migrates host, runs bot stub, and allows reconnect reclaim', async () => {
    const seenEvents: (readonly GameEvent[])[] = [];
    const botStub: BotStrategy = {
      choose(view: PlayerView, events: readonly GameEvent[]): Action {
        seenEvents.push(events);
        if (view.turn.phase === 'draw') return { type: 'draw', source: 'pile' };
        return { type: 'discard', cardId: view.hand[0].id };
      },
    };
    const h = makeHarness(new MemoryRoomStore(), { easy: botStub });
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    const p1Joined = (h.sent.get('p1') ?? []).find((m) => m.type === 'joined') as Extract<
      ServerMessage,
      { type: 'joined' }
    >;
    const p1Token = p1Joined.token;

    // Host disconnects -> host migrates to p1.
    await h.service.handleDisconnect('p0');
    expect(h.service.getSnapshot()!.room.hostId).toBe('p1');

    // Active player (p1) disconnects -> game pauses (alarm cleared), onAlarm is a no-op.
    await h.service.handleDisconnect('p1');
    expect(h.getAlarm()).toBeNull();
    const versionBeforeAlarm = h.service.getSnapshot()!.game!.version;
    await h.service.onAlarm();
    expect(h.service.getSnapshot()!.game!.version).toBe(versionBeforeAlarm);

    // Reconnect p0 to take host role back, replace p1 with bot stub -> bot plays p1's turn.
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ana', token: 'tok-1' });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'easy', replaces: 'p1' });
    expect(seenEvents.length).toBeGreaterThan(0);
    expect(h.service.getSnapshot()!.game!.version).toBeGreaterThan(versionBeforeAlarm);

    // p1 reconnects with secret token and takes over from the bot.
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    const p1Seat = h.service.getSnapshot()!.room.seats.find((s) => s.id === 'p1')!;
    expect(p1Seat.connected).toBe(true);
    expect(p1Seat.bot).toBeNull();
  });

  it('survives restart by restoring snapshot from RoomStore (D-025)', async () => {
    const sharedStore = new MemoryRoomStore();
    const h1 = makeHarness(sharedStore);
    await h1.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    await h1.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h1.service.handleMessage('p0', { type: 'startGame' });

    const beforeVersion = h1.service.getSnapshot()!.game!.version;
    await h1.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'draw', source: 'pile' },
      version: beforeVersion,
    });
    const afterVersion = h1.service.getSnapshot()!.game!.version;
    expect(afterVersion).toBe(beforeVersion + 1);

    // Simulate Durable Object restart with a fresh RoomService instance.
    const h2 = makeHarness(sharedStore);
    const restored = h2.service.getSnapshot()!;
    expect(restored.game!.version).toBe(afterVersion);
    expect(restored.events.length).toBe(1);
    expect(restored.events[0]).toEqual({ type: 'drew', playerId: 'p1', source: 'pile' });

    // Alarm timeout works after restart.
    await h2.service.onAlarm();
    expect(h2.service.getSnapshot()!.game!.version).toBe(afterVersion + 1);
  });

  it('rejects a second createRoom on an existing code', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    const errors: ServerMessage[] = [];
    const second = await h.service.handleMessage(
      null,
      { type: 'createRoom', nickname: 'Eve', isPublic: true, config: CONFIG },
      (m) => errors.push(m),
    );
    expect(second).toBeNull();
    expect(errors).toContainEqual({ type: 'error', code: 'invalidAction' });
    expect(h.service.getSnapshot()!.room.seats[0].nickname).toBe('Ana');
  });

  it('frees a lobby seat on leave and reuses the lowest unused player id (D-043)', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Cara' });
    const oldToken = h.service.getSnapshot()!.tokens.p1;

    await h.service.handleMessage('p1', { type: 'leave' });

    const afterLeave = h.service.getSnapshot()!;
    expect(afterLeave.room.seats.map((s) => s.id)).toEqual(['p0', 'p2']);
    expect(afterLeave.room.hostId).toBe('p0');
    expect(afterLeave.tokens.p1).toBeUndefined();
    expect(h.lobbyUpdates[h.lobbyUpdates.length - 1]).toEqual({
      code: 'ROOM1',
      isPublic: true,
      players: 2,
      joinable: true,
    });
    const lastRoomToP0 = (h.sent.get('p0') ?? [])
      .filter((m): m is Extract<ServerMessage, { type: 'room' }> => m.type === 'room')
      .at(-1);
    expect(lastRoomToP0?.room.seats.map((s) => s.id)).toEqual(['p0', 'p2']);

    const rejoined = await h.service.handleMessage(null, {
      type: 'joinRoom',
      code: 'ROOM1',
      nickname: 'Dan',
    });
    expect(rejoined).toBe('p1');
    const snap = h.service.getSnapshot()!;
    expect(snap.room.seats.map((s) => s.id)).toEqual(['p0', 'p2', 'p1']);
    expect(snap.tokens.p1).not.toBe(oldToken);
    const tokenValues = snap.room.seats.map((s) => snap.tokens[s.id]);
    expect(new Set(tokenValues).size).toBe(3);
  });

  it('migrates host when the host leaves the lobby and ignores leave during a game', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Cara' });
    await h.service.handleMessage('p0', { type: 'leave' });
    expect(h.service.getSnapshot()!.room.hostId).toBe('p1');
    expect(h.service.getSnapshot()!.room.seats.map((s) => s.id)).toEqual(['p1', 'p2']);

    await h.service.handleMessage('p1', { type: 'startGame' });
    await h.service.handleMessage('p2', { type: 'leave' });
    expect(h.service.getSnapshot()!.room.seats.map((s) => s.id)).toEqual(['p1', 'p2']);
    expect(h.service.getSnapshot()!.tokens.p2).toBeDefined();
  });

  it('gives bots unique ids after a seat leaves', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'easy' });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Cara' });
    await h.service.handleMessage('p1', { type: 'leave' });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'easy' });
    const ids = h.service.getSnapshot()!.room.seats.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.startsWith('bot-'))).toHaveLength(2);
  });

  it('rejects replacing a connected human player with a bot', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'easy', replaces: 'p1' });
    expect(h.lastError('p0')).toBe('invalidAction');
    expect(h.service.getSnapshot()!.room.seats[1].bot).toBeNull();
  });

  it('sends roomNotFound and roomFull errors on failed joinRoom', async () => {
    const h = makeHarness();
    const notFoundErrors: ServerMessage[] = [];
    await h.service.handleMessage(
      null,
      { type: 'joinRoom', code: 'NOPE', nickname: 'Ana' },
      (m) => notFoundErrors.push(m),
    );
    expect(notFoundErrors).toContainEqual({ type: 'error', code: 'roomNotFound' });

    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Cara' });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Dan' });

    const fullErrors: ServerMessage[] = [];
    await h.service.handleMessage(
      null,
      { type: 'joinRoom', code: 'ROOM1', nickname: 'Eve' },
      (m) => fullErrors.push(m),
    );
    expect(fullErrors).toContainEqual({ type: 'error', code: 'roomFull' });
  });

  it('validates nickname and config on createRoom and joinRoom', async () => {
    const h = makeHarness();
    const errors: ServerMessage[] = [];
    await h.service.handleMessage(
      null,
      { type: 'createRoom', nickname: '   ', isPublic: true, config: CONFIG },
      (m) => errors.push(m),
    );
    await h.service.handleMessage(
      null,
      {
        type: 'createRoom',
        nickname: 'Ana',
        isPublic: true,
        config: { preset: 'invalid' as GameConfig['preset'], wrap: false, turnLimitSeconds: null },
      },
      (m) => errors.push(m),
    );
    expect(errors).toEqual([
      { type: 'error', code: 'invalidAction' },
      { type: 'error', code: 'invalidAction' },
    ]);
    expect(h.service.getSnapshot()).toBeNull();
  });

  it('advances to next round when all connected humans send continue (D-030)', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    const snap = h.service.getSnapshot()!;
    snap.game!.status = 'roundOver';
    h.store.save('ROOM1', snap);

    await h.service.handleMessage('p0', { type: 'continue' });
    expect(h.service.getSnapshot()!.game!.roundIndex).toBe(0);

    await h.service.handleMessage('p1', { type: 'continue' });
    expect(h.service.getSnapshot()!.game!.status).toBe('playing');
    expect(h.service.getSnapshot()!.game!.roundIndex).toBe(1);
  });

  it('marks started/full rooms unjoinable and delists rooms with no connected humans (D-032)', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    const lastAfterStart = h.lobbyUpdates[h.lobbyUpdates.length - 1];
    expect(lastAfterStart).toEqual({ code: 'ROOM1', isPublic: true, players: 2, joinable: false });

    await h.service.handleDisconnect('p0');
    await h.service.handleDisconnect('p1');
    const lastAfterEmpty = h.lobbyUpdates[h.lobbyUpdates.length - 1];
    expect(lastAfterEmpty).toEqual({ code: 'ROOM1', isPublic: true, players: 0, joinable: false });
  });

  it('runs a real bot without stalling on the bot turn', async () => {
    const h = makeHarness(new MemoryRoomStore(), { easy: createBot('easy', makeRng(9)) });
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'easy' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    const snap = h.service.getSnapshot()!;
    expect(snap.game!.version).toBeGreaterThan(0);
    expect(snap.game!.players[snap.game!.turn.seat].id).toBe('p0');
    expect(h.lastView('p0').turn.playerId).toBe('p0');
  });

  it('falls back to a timeout when a bot returns an illegal action', async () => {
    const broken: BotStrategy = {
      choose: () => ({ type: 'discard', cardId: 'not-in-hand' }),
    };
    const h = makeHarness(new MemoryRoomStore(), { easy: broken });
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'easy' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    const snap = h.service.getSnapshot()!;
    expect(snap.game!.version).toBe(1);
    expect(snap.game!.players[snap.game!.turn.seat].id).toBe('p0');
  });

  it('migrates host to a player who joins after the old host left', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleDisconnect('p0');
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    expect(h.service.getSnapshot()!.room.hostId).toBe('p1');
  });

  it('rejects an unknown bot level', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'impossible' as BotLevel });
    expect(h.lastError('p0')).toBe('invalidAction');
    expect(h.service.getSnapshot()!.room.seats).toHaveLength(1);
  });

  it('reuses the turn deadline on reconnect and across actions in the same turn', async () => {
    let now = 1_000;
    const h = makeHarness(new MemoryRoomStore(), undefined, () => now);
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    const p1Token = h.service.getSnapshot()!.tokens.p1;
    await h.service.handleMessage('p0', { type: 'startGame' });
    expect(h.getAlarm()).toBe(31_000);

    now = 1_500;
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    expect(h.getAlarm()).toBe(31_000);
    expect(h.lastViewMessage('p1').turnRemainingMs).toBe(29_500);
    expect(h.lastViewMessage('p1').lastRound).toBeNull();

    const version = h.service.getSnapshot()!.game!.version;
    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'draw', source: 'pile' },
      version,
    });
    now = 1_600;
    expect(h.getAlarm()).toBe(31_000);

    const cardId = h.lastView('p1').hand[0].id;
    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'discard', cardId },
      version: h.service.getSnapshot()!.game!.version,
    });
    expect(h.service.getSnapshot()!.game!.turn.seat).toBe(0);
    expect(h.getAlarm()).toBe(1_600 + 30_000);
  });

  it('resumes with remaining time (at least 15 s) after a disconnect pause (D-052)', async () => {
    let now = 1_000;
    const store = new MemoryRoomStore();
    const h = makeHarness(store, undefined, () => now);
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    const p1Token = h.service.getSnapshot()!.tokens.p1;
    await h.service.handleMessage('p0', { type: 'startGame' });
    expect(h.getAlarm()).toBe(31_000);

    // 4s elapsed -> 26s left when paused
    now = 5_000;
    await h.service.handleDisconnect('p1');
    expect(h.getAlarm()).toBeNull();

    // Restart while paused. Reconnect 4s later -> gets 26s (not 30s)
    now = 9_000;
    const h2 = makeHarness(store, undefined, () => now);
    await h2.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    expect(h2.getAlarm()).toBe(9_000 + 26_000);
    expect(h2.lastViewMessage('p1').turnRemainingMs).toBe(26_000);

    // Reconnecting again while active must not add time.
    now = 14_000;
    await h2.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    expect(h2.getAlarm()).toBe(9_000 + 26_000);
    expect(h2.lastViewMessage('p1').turnRemainingMs).toBe(21_000);

    // Pause with 5s left -> resume gives minimum 15s (not 30s).
    now = 30_000;
    await h2.service.handleDisconnect('p1');
    expect(h2.getAlarm()).toBeNull();

    now = 40_000;
    await h2.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    expect(h2.getAlarm()).toBe(40_000 + 15_000);
    expect(h2.lastViewMessage('p1').turnRemainingMs).toBe(15_000);

    // Pause again at 12s left -> another restart -> still 15s minimum.
    now = 43_000;
    await h2.service.handleDisconnect('p1');
    now = 50_000;
    const h3 = makeHarness(store, undefined, () => now);
    await h3.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    expect(h3.getAlarm()).toBe(50_000 + 15_000);
    expect(h3.lastViewMessage('p1').turnRemainingMs).toBe(15_000);
  });

  it('allows host to remove added bots in lobby while keeping seat ids unique (D-054)', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'easy' });
    await h.service.handleMessage('p0', { type: 'addBot', level: 'hard' });

    const beforeIds = h.service.getSnapshot()!.room.seats.map((s) => s.id);
    expect(beforeIds).toEqual(['p0', 'p1', 'bot-0', 'bot-1']);

    // Non-host rejected.
    await h.service.handleMessage('p1', { type: 'removeBot', playerId: 'bot-0' });
    expect(h.lastError('p1')).toBe('notHost');

    // Human seat and unknown id rejected.
    await h.service.handleMessage('p0', { type: 'removeBot', playerId: 'p1' });
    expect(h.lastError('p0')).toBe('invalidAction');
    await h.service.handleMessage('p0', { type: 'removeBot', playerId: 'missing' });
    expect(h.lastError('p0')).toBe('invalidAction');

    // Host removes bot-0.
    await h.service.handleMessage('p0', { type: 'removeBot', playerId: 'bot-0' });
    expect(h.service.getSnapshot()!.room.seats.map((s) => s.id)).toEqual(['p0', 'p1', 'bot-1']);
    expect(h.lobbyUpdates[h.lobbyUpdates.length - 1]).toEqual({
      code: 'ROOM1',
      isPublic: true,
      players: 3,
      joinable: true,
    });

    // Adding a bot again produces unique ids.
    await h.service.handleMessage('p0', { type: 'addBot', level: 'medium' });
    const afterReAddIds = h.service.getSnapshot()!.room.seats.map((s) => s.id);
    expect(new Set(afterReAddIds).size).toBe(afterReAddIds.length);
    expect(afterReAddIds).toHaveLength(4);

    // Removing a bot then having a human join produces unique ids.
    await h.service.handleMessage('p0', { type: 'removeBot', playerId: 'bot-1' });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Caro' });
    const afterJoinIds = h.service.getSnapshot()!.room.seats.map((s) => s.id);
    expect(new Set(afterJoinIds).size).toBe(afterJoinIds.length);
    expect(afterJoinIds).toHaveLength(4);

    // Rejected after game starts.
    await h.service.handleMessage('p0', { type: 'startGame' });
    const remainingBot = h.service.getSnapshot()!.room.seats.find((s) => s.bot !== null)!;
    await h.service.handleMessage('p0', { type: 'removeBot', playerId: remainingBot.id });
    expect(h.lastError('p0')).toBe('invalidAction');
    expect(h.service.getSnapshot()!.room.seats).toHaveLength(4);
  });

  it('restores the saved turn deadline after a restart', async () => {
    const store = new MemoryRoomStore();
    let now = 1_000;
    const h1 = makeHarness(store, undefined, () => now);
    await h1.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h1.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    const p1Token = h1.service.getSnapshot()!.tokens.p1;
    await h1.service.handleMessage('p0', { type: 'startGame' });
    expect(h1.getAlarm()).toBe(31_000);

    now = 2_000;
    const h2 = makeHarness(store, undefined, () => now);
    await h2.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    expect(h2.getAlarm()).toBe(31_000);
  });

  it('delists a public room when the game ends (D-034)', async () => {
    const h = makeHarness();
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    const snap = h.service.getSnapshot()!;
    snap.game!.roundIndex = 7;
    snap.game!.turn.seat = 1;
    snap.game!.turn.phase = 'play';
    snap.game!.turn.takenCardId = null;
    snap.game!.turn.drawnCardId = null;
    snap.game!.players[1].hand = [snap.game!.players[1].hand[0]];
    const cardId = snap.game!.players[1].hand[0].id;
    h.store.save('ROOM1', snap);

    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'discard', cardId },
      version: snap.game!.version,
    });

    expect(h.service.getSnapshot()!.game!.status).toBe('gameOver');
    expect(h.lobbyUpdates[h.lobbyUpdates.length - 1]).toEqual({
      code: 'ROOM1',
      isPublic: true,
      players: 0,
      joinable: false,
    });
  });

  it('adds turnRemainingMs and lastRound to every view with clamping and null cases (D-038)', async () => {
    let now = 1_000;
    const h = makeHarness(new MemoryRoomStore(), undefined, () => now);
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    expect(h.lastViewMessage('p0').turnRemainingMs).toBe(30_000);
    expect(h.lastViewMessage('p0').lastRound).toBeNull();

    now = 4_000;
    const version = h.service.getSnapshot()!.game!.version;
    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'draw', source: 'pile' },
      version,
    });
    expect(h.lastViewMessage('p1').turnRemainingMs).toBe(27_000);

    const cardId = h.lastView('p1').hand[0].id;
    now = 5_000;
    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'discard', cardId },
      version: h.service.getSnapshot()!.game!.version,
    });
    expect(h.lastViewMessage('p0').turnRemainingMs).toBe(30_000);

    now = 40_000;
    const expired = makeHarness(new MemoryRoomStore(), undefined, () => now);
    await expired.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await expired.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await expired.service.handleMessage('p0', { type: 'startGame' });
    now = 41_000;
    const token = expired.service.getSnapshot()!.tokens.p0;
    await expired.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ana', token });
    expect(expired.lastViewMessage('p0').turnRemainingMs).toBe(29_000);
    now = 70_000;
    await expired.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ana', token });
    expect(expired.lastViewMessage('p0').turnRemainingMs).toBe(0);

    const noLimit = makeHarness(new MemoryRoomStore(), undefined, () => now);
    await noLimit.service.handleMessage(null, {
      type: 'createRoom',
      nickname: 'Ana',
      isPublic: false,
      config: { ...CONFIG, turnLimitSeconds: null },
    });
    await noLimit.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await noLimit.service.handleMessage('p0', { type: 'startGame' });
    expect(noLimit.lastViewMessage('p0').turnRemainingMs).toBeNull();

    for (const msg of h.sent.get('p0') ?? []) {
      if (msg.type !== 'view') continue;
      expect(msg).toHaveProperty('turnRemainingMs');
      expect(msg).toHaveProperty('lastRound');
    }
  });

  it('sets lastRound on round over, clears it on the next round, and reports game winners (D-038)', async () => {
    let now = 1_000;
    const h = makeHarness(new MemoryRoomStore(), undefined, () => now);
    await h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h.service.handleMessage('p0', { type: 'startGame' });

    let snap = h.service.getSnapshot()!;
    snap.game!.turn.seat = 1;
    snap.game!.turn.phase = 'play';
    snap.game!.turn.takenCardId = null;
    snap.game!.turn.drawnCardId = null;
    const lastCard = snap.game!.players[1].hand[0];
    snap.game!.players[1].hand = [lastCard];

    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'discard', cardId: lastCard.id },
      version: snap.game!.version,
    });

    const roundOverView = h.lastViewMessage('p1');
    expect(roundOverView.view.status).toBe('roundOver');
    expect(roundOverView.turnRemainingMs).toBeNull();
    expect(roundOverView.lastRound).toEqual({
      winnerId: 'p1',
      points: { p0: scoreHand(snap.game!.players[0].hand), p1: 0 },
      gameWinnerIds: null,
    });

    await h.service.handleMessage('p0', { type: 'continue' });
    await h.service.handleMessage('p1', { type: 'continue' });
    const nextRoundView = h.lastViewMessage('p0');
    expect(nextRoundView.view.status).toBe('playing');
    expect(nextRoundView.view.roundIndex).toBe(1);
    expect(nextRoundView.lastRound).toBeNull();
    expect(nextRoundView.turnRemainingMs).toBe(30_000);

    snap = h.service.getSnapshot()!;
    snap.game!.roundIndex = 7;
    snap.game!.turn.seat = 1;
    snap.game!.turn.phase = 'play';
    snap.game!.turn.takenCardId = null;
    snap.game!.turn.drawnCardId = null;
    snap.game!.players[0].score = 5;
    snap.game!.players[1].score = 0;
    const gameLastCard = snap.game!.players[1].hand[0];
    snap.game!.players[1].hand = [gameLastCard];

    await h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'discard', cardId: gameLastCard.id },
      version: snap.game!.version,
    });
    const gameOverView = h.lastViewMessage('p1');
    expect(gameOverView.view.status).toBe('gameOver');
    expect(gameOverView.turnRemainingMs).toBeNull();
    expect(gameOverView.lastRound).toEqual({
      winnerId: 'p1',
      points: { p0: scoreHand(snap.game!.players[0].hand), p1: 0 },
      gameWinnerIds: ['p1'],
    });
  });

  it('restores turnRemainingMs and lastRound after a server restart (D-038)', async () => {
    let now = 1_000;
    const store = new MemoryRoomStore();
    const h1 = makeHarness(store, undefined, () => now);
    await h1.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h1.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h1.service.handleMessage('p0', { type: 'startGame' });
    const snapshot = h1.service.getSnapshot()!;
    const p1Token = snapshot.tokens.p1;

    snapshot.game!.turn.seat = 1;
    snapshot.game!.turn.phase = 'play';
    snapshot.game!.turn.takenCardId = null;
    snapshot.game!.turn.drawnCardId = null;
    const lastCard = snapshot.game!.players[1].hand[0];
    snapshot.game!.players[1].hand = [lastCard];
    await h1.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'discard', cardId: lastCard.id },
      version: snapshot.game!.version,
    });
    const expectedLastRound = h1.lastViewMessage('p1').lastRound;
    expect(expectedLastRound).not.toBeNull();

    now = 2_000;
    const h2 = makeHarness(store, undefined, () => now);
    await h2.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    const restored = h2.lastViewMessage('p1');
    expect(restored.view.status).toBe('roundOver');
    expect(restored.lastRound).toEqual(expectedLastRound);
    expect(restored.turnRemainingMs).toBeNull();

    await h2.service.handleMessage('p0', { type: 'continue' });
    await h2.service.handleMessage('p1', { type: 'continue' });
    expect(h2.lastViewMessage('p0').lastRound).toBeNull();
  });

  it('restores the active turn countdown in a view after restart', async () => {
    let now = 1_000;
    const store = new MemoryRoomStore();
    const h1 = makeHarness(store, undefined, () => now);
    await h1.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    await h1.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    await h1.service.handleMessage('p0', { type: 'startGame' });
    const p1Token = h1.service.getSnapshot()!.tokens.p1;

    now = 4_000;
    const h2 = makeHarness(store, undefined, () => now);
    await h2.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    expect(h2.lastViewMessage('p1').turnRemainingMs).toBe(27_000);
  });
});
