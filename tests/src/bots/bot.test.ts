import { describe, expect, it } from 'vitest';
import type {
  BotLevel,
  Card,
  Combination,
  GameConfig,
  GameEvent,
  GameState,
  PlayerView,
  Preset,
  Rank,
  Rng,
  Suit,
} from '../../../src/shared/index.js';
import { GameEngine } from '../../../src/engine/index.js';
import { createBot, EasyBot, HardBot, MediumBot } from '../../../src/bots/index.js';

function makeRng(seed: number): Rng {
  let s = seed >>> 0;
  return {
    next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    },
  };
}

function simulateGame(
  level: BotLevel,
  playerCount: number,
  preset: Preset,
  seed: number,
  maxActions = 100000,
  wrap = false,
): { state: GameState; actions: number } {
  const engine = new GameEngine(makeRng(seed));
  const ids = Array.from({ length: playerCount }, (_, i) => `p${i}`);
  const config: GameConfig = { preset, wrap, turnLimitSeconds: null };
  let state = engine.create(config, ids);
  const bots = ids.map((_, i) => createBot(level, makeRng(seed + i * 31 + 7)));
  let events: GameEvent[] = [];
  let actions = 0;
  while (state.status !== 'gameOver') {
    if (state.status === 'roundOver') {
      const next = engine.nextRound(state);
      expect(next.ok).toBe(true);
      if (!next.ok) break;
      state = next.state;
      events = [];
      continue;
    }
    const seat = state.turn.seat;
    const playerId = state.players[seat].id;
    const view = engine.view(state, playerId);
    const action = bots[seat].choose(view, events);
    const result = engine.apply(state, playerId, action);
    if (!result.ok) {
      throw new Error(
        `Illegal ${level} action ${JSON.stringify(action)} at seed ${seed}: ${result.error}`,
      );
    }
    state = result.state;
    events.push(...result.events);
    actions++;
    if (actions > maxActions) {
      throw new Error(`${level} game did not finish in ${maxActions} actions (${preset}, seed ${seed})`);
    }
  }
  return { state, actions };
}

function c(id: string, rank: Rank, suit: Suit): Card {
  return { id, joker: false, rank, suit };
}

function j(id: string): Card {
  return { id, joker: true };
}

function baseView(overrides: Partial<PlayerView> = {}): PlayerView {
  const players = overrides.players ?? [
    { id: 'p0', handCount: 12, wentDown: false, score: 0 },
    { id: 'p1', handCount: 12, wentDown: false, score: 0 },
  ];
  const you = overrides.you ?? 'p0';
  return {
    you,
    hand: [],
    players,
    status: 'playing',
    config: { preset: 'fast', wrap: false, turnLimitSeconds: null },
    roundIndex: 0,
    turn: { playerId: you, number: 2, phase: 'play', takenCardId: null },
    discardTop: null,
    drawCount: 50,
    table: [],
    version: 10,
    ...overrides,
  };
}

describe('bot behaviour', () => {
  it('easy goes down as soon as the objective is in hand', () => {
    const hand = [
      c('s1', 7, 'hearts'),
      c('s2', 7, 'spades'),
      c('s3', 7, 'clubs'),
      c('t1', 9, 'hearts'),
      c('t2', 9, 'spades'),
      c('t3', 9, 'clubs'),
      c('junk', 2, 'diamonds'),
    ];
    const view = baseView({ hand });
    const action = new EasyBot(makeRng(1)).choose(view, []);
    expect(action.type).toBe('goDown');
  });

  it('easy chooses randomly among legal draws and skips blocked jokers', () => {
    const view = baseView({
      turn: { playerId: 'p0', number: 2, phase: 'draw', takenCardId: null },
      discardTop: c('top', 5, 'clubs'),
    });
    const pileOnly = { next: () => 0.1 };
    const discardOnly = { next: () => 0.9 };
    expect(new EasyBot(pileOnly).choose(view, [])).toEqual({ type: 'draw', source: 'pile' });
    expect(new EasyBot(discardOnly).choose(view, [])).toEqual({
      type: 'draw',
      source: 'discard',
    });

    const blocked = { ...view, discardTop: j('joker-top') };
    expect(new EasyBot(discardOnly).choose(blocked, [])).toEqual({
      type: 'draw',
      source: 'pile',
    });
    const opening = {
      ...blocked,
      turn: { playerId: 'p0', number: 0, phase: 'draw' as const, takenCardId: null },
    };
    expect(new EasyBot(discardOnly).choose(opening, [])).toEqual({
      type: 'draw',
      source: 'discard',
    });
  });

  it('medium keeps cards that help the current combo objective', () => {
    const hand = [
      c('a', 7, 'hearts'),
      c('b', 7, 'spades'),
      c('x1', 2, 'clubs'),
      c('x2', 4, 'diamonds'),
      c('x3', 9, 'hearts'),
    ];
    const view = baseView({ hand });
    const action = new MediumBot(makeRng(1)).choose(view, []);
    expect(action.type).toBe('discard');
    if (action.type === 'discard') expect(['a', 'b']).not.toContain(action.cardId);
  });

  it('medium keeps cards that help a 13-card straight objective', () => {
    const hand: Card[] = [
      ...Array.from({ length: 12 }, (_, i) => c(`r${i + 1}`, (i + 1) as Rank, 'spades')),
      c('dup', 4, 'hearts'),
    ];
    const view = baseView({
      hand,
      config: { preset: 'normal', wrap: false, turnLimitSeconds: null },
      roundIndex: 8,
    });
    const action = new MediumBot(makeRng(1)).choose(view, []);
    expect(action.type).toBe('discard');
    if (action.type === 'discard') expect(['r4', 'dup']).toContain(action.cardId);
  });

  it('medium takes a useful discard and never discards the taken card', () => {
    const hand = [
      c('a', 7, 'hearts'),
      c('b', 7, 'spades'),
      c('x1', 2, 'clubs'),
      c('x2', 4, 'diamonds'),
      c('x3', 9, 'hearts'),
    ];
    const drawView = baseView({
      hand,
      turn: { playerId: 'p0', number: 2, phase: 'draw', takenCardId: null },
      discardTop: c('top', 7, 'clubs'),
    });
    const bot = new MediumBot(makeRng(1));
    expect(bot.choose(drawView, [])).toEqual({ type: 'draw', source: 'discard' });

    const takenView = baseView({
      hand: [c('taken', 3, 'clubs'), c('other', 8, 'hearts')],
      turn: { playerId: 'p0', number: 2, phase: 'play', takenCardId: 'taken' },
    });
    expect(bot.choose(takenView, [])).toEqual({ type: 'discard', cardId: 'other' });
  });

  it('hard tracks discards to avoid feeding the next player', () => {
    const hand = [
      c('h1', 1, 'hearts'),
      c('h2', 2, 'hearts'),
      c('h3', 3, 'hearts'),
      c('h4', 4, 'hearts'),
      c('s7', 7, 'spades'),
      c('two', 2, 'clubs'),
    ];
    const view = baseView({
      hand,
      players: [
        { id: 'p0', handCount: hand.length, wentDown: false, score: 0 },
        { id: 'p1', handCount: 12, wentDown: false, score: 0 },
      ],
      config: { preset: 'long', wrap: false, turnLimitSeconds: null },
      roundIndex: 9,
    });
    const events: GameEvent[] = [
      { type: 'discarded', playerId: 'p0', card: c('old7', 7, 'diamonds') },
      { type: 'drew', playerId: 'p1', source: 'discard' },
    ];
    expect(new MediumBot(makeRng(1)).choose(view, events)).toEqual({
      type: 'discard',
      cardId: 's7',
    });
    expect(new HardBot(makeRng(1)).choose(view, events)).toEqual({
      type: 'discard',
      cardId: 'two',
    });
  });

  it('hard also avoids feeding a combo already on the next player table', () => {
    const hand = [
      c('h1', 1, 'hearts'),
      c('h2', 2, 'hearts'),
      c('h3', 3, 'hearts'),
      c('h4', 4, 'hearts'),
      c('s7', 7, 'spades'),
      c('two', 2, 'clubs'),
    ];
    const nextSet: Combination = {
      id: 'r0-c0',
      kind: 'set',
      rank: 7,
      cards: [c('n1', 7, 'clubs'), c('n2', 7, 'hearts'), c('n3', 7, 'diamonds')],
    };
    const view = baseView({
      hand,
      players: [
        { id: 'p0', handCount: hand.length, wentDown: false, score: 0 },
        { id: 'p1', handCount: 12, wentDown: true, score: 0 },
      ],
      config: { preset: 'long', wrap: false, turnLimitSeconds: null },
      roundIndex: 9,
      table: [nextSet],
    });
    const events: GameEvent[] = [
      { type: 'tableChanged', playerId: 'p1', comboIds: [nextSet.id] },
    ];
    expect(new HardBot(makeRng(1)).choose(view, events)).toEqual({
      type: 'discard',
      cardId: 'two',
    });
  });
});

describe('seeded full games', () => {
  const presets: Preset[] = ['fast', 'normal', 'long'];
  const levels: BotLevel[] = ['easy', 'medium', 'hard'];
  for (const level of levels) {
    for (const preset of presets) {
      for (const players of [2, 3, 4]) {
        it(`${level} completes ${preset} with ${players} players`, () => {
          for (const seed of [12345, 2026]) {
            const { state, actions } = simulateGame(level, players, preset, seed);
            expect(state.status).toBe('gameOver');
            expect(actions).toBeGreaterThan(0);
          }
        });
      }
    }
  }

  it('completes long games with wrap enabled for every level', () => {
    for (const level of levels) {
      const { state } = simulateGame(level, 4, 'long', 777, 100000, true);
      expect(state.status).toBe('gameOver');
    }
  });

  it('finishes 30 seeded fast games with 2 and 4 players for every level', () => {
    for (const level of levels) {
      for (const players of [2, 4]) {
        for (let seed = 1; seed <= 30; seed++) {
          const { state } = simulateGame(level, players, 'fast', seed, 50000);
          expect(state.status).toBe('gameOver');
        }
      }
    }
  }, 30000);
});
