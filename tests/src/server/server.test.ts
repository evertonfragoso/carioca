import { describe, expect, it } from 'vitest';
import type {
  Action,
  BotStrategy,
  GameConfig,
  GameEvent,
  PlayerId,
  PlayerView,
  Rng,
  ServerMessage,
} from '../../../src/shared/index.js';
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
  load(code: string): RoomSnapshot | null {
    const raw = this.data.get(code);
    return raw ? (JSON.parse(raw) as RoomSnapshot) : null;
  }
  save(code: string, snapshot: RoomSnapshot): void {
    this.data.set(code, JSON.stringify(snapshot));
  }
}

function makeHarness(store = new MemoryRoomStore(), bots?: { easy: BotStrategy }) {
  const sent = new Map<PlayerId, ServerMessage[]>();
  const lobbyUpdates: { code: string; isPublic: boolean; players: number }[] = [];
  let alarmAt: number | null = null;
  let tokenSeq = 0;

  const service = new RoomService({
    code: 'ROOM1',
    store,
    rng: makeRng(42),
    now: () => 1_000,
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
      onLobbyUpdate(code, isPublic, players) {
        lobbyUpdates.push({ code, isPublic, players });
      },
    },
  });

  return {
    service,
    store,
    sent,
    lobbyUpdates,
    getAlarm: () => alarmAt,
    lastView(playerId: PlayerId): PlayerView {
      const msgs = sent.get(playerId) ?? [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].type === 'view') return (msgs[i] as Extract<ServerMessage, { type: 'view' }>).view;
      }
      throw new Error(`No view sent to ${playerId}`);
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
  it('creates/joins a room, enforces server authority, and isolates private hands', () => {
    const h = makeHarness();
    const p0 = h.service.handleMessage(null, {
      type: 'createRoom',
      nickname: 'Ana',
      isPublic: true,
      config: CONFIG,
    });
    expect(p0).toBe('p0');
    expect(h.lobbyUpdates[0]).toEqual({ code: 'ROOM1', isPublic: true, players: 1 });

    const p1 = h.service.handleMessage(null, {
      type: 'joinRoom',
      code: 'ROOM1',
      nickname: 'Ben',
    });
    expect(p1).toBe('p1');

    // Non-host cannot start the game.
    h.service.handleMessage('p1', { type: 'startGame' });
    expect(h.lastError('p1')).toBe('notHost');

    // Host starts game.
    h.service.handleMessage('p0', { type: 'startGame' });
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
    h.service.handleMessage('p1', {
      type: 'action',
      action: { type: 'draw', source: 'pile' },
      version: 999,
    });
    expect(h.lastError('p1')).toBe('staleVersion');

    // Out-of-turn action is rejected even with valid version.
    h.service.handleMessage('p0', {
      type: 'action',
      action: { type: 'draw', source: 'pile' },
      version: snap.game!.version,
    });
    expect(h.lastError('p0')).toBe('notYourTurn');
  });

  it('pauses on active-player disconnect, migrates host, runs bot stub, and allows reconnect reclaim', () => {
    const seenEvents: (readonly GameEvent[])[] = [];
    const botStub: BotStrategy = {
      choose(view: PlayerView, events: readonly GameEvent[]): Action {
        seenEvents.push(events);
        if (view.turn.phase === 'draw') return { type: 'draw', source: 'pile' };
        return { type: 'discard', cardId: view.hand[0].id };
      },
    };
    const h = makeHarness(new MemoryRoomStore(), { easy: botStub });
    h.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: false, config: CONFIG });
    h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    h.service.handleMessage('p0', { type: 'startGame' });

    const p1Joined = (h.sent.get('p1') ?? []).find((m) => m.type === 'joined') as Extract<
      ServerMessage,
      { type: 'joined' }
    >;
    const p1Token = p1Joined.token;

    // Host disconnects -> host migrates to p1.
    h.service.handleDisconnect('p0');
    expect(h.service.getSnapshot()!.room.hostId).toBe('p1');

    // Active player (p1) disconnects -> game pauses (alarm cleared), onAlarm is a no-op.
    h.service.handleDisconnect('p1');
    expect(h.getAlarm()).toBeNull();
    const versionBeforeAlarm = h.service.getSnapshot()!.game!.version;
    h.service.onAlarm();
    expect(h.service.getSnapshot()!.game!.version).toBe(versionBeforeAlarm);

    // Reconnect p0 to take host role back, replace p1 with bot stub -> bot plays p1's turn.
    h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ana', token: 'tok-1' });
    h.service.handleMessage('p0', { type: 'addBot', level: 'easy', replaces: 'p1' });
    expect(seenEvents.length).toBeGreaterThan(0);
    expect(h.service.getSnapshot()!.game!.version).toBeGreaterThan(versionBeforeAlarm);

    // p1 reconnects with secret token and takes over from the bot.
    h.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben', token: p1Token });
    const p1Seat = h.service.getSnapshot()!.room.seats.find((s) => s.id === 'p1')!;
    expect(p1Seat.connected).toBe(true);
    expect(p1Seat.bot).toBeNull();
  });

  it('survives restart by restoring snapshot from RoomStore (D-025)', () => {
    const sharedStore = new MemoryRoomStore();
    const h1 = makeHarness(sharedStore);
    h1.service.handleMessage(null, { type: 'createRoom', nickname: 'Ana', isPublic: true, config: CONFIG });
    h1.service.handleMessage(null, { type: 'joinRoom', code: 'ROOM1', nickname: 'Ben' });
    h1.service.handleMessage('p0', { type: 'startGame' });

    const beforeVersion = h1.service.getSnapshot()!.game!.version;
    h1.service.handleMessage('p1', {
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
    h2.service.onAlarm();
    expect(h2.service.getSnapshot()!.game!.version).toBe(afterVersion + 1);
  });
});
