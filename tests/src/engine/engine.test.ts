import { describe, expect, it } from 'vitest';
import type { Action, Card, Combination, GameConfig, GameState, Rank, Rng, Suit } from '../../../src/shared/index.js';
import {
  GameEngine,
  cardPoints,
  createDeck,
  getRounds,
  scoreHand,
  validateSet,
  validateStraight,
} from '../../../src/engine/index.js';

function makeRng(seed = 42): Rng {
  let s = seed >>> 0;
  return {
    next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    },
  };
}

function c(id: string, rank: Rank, suit: Suit): Card {
  return { id, joker: false, rank, suit };
}

function j(id: string): Card {
  return { id, joker: true };
}

function allCardIds(state: GameState): string[] {
  const ids: string[] = [];
  for (const p of state.players) for (const card of p.hand) ids.push(card.id);
  for (const card of state.drawPile) ids.push(card.id);
  for (const card of state.discardPile) ids.push(card.id);
  for (const combo of state.table) for (const card of combo.cards) ids.push(card.id);
  return ids;
}

function assertConserved(state: GameState): void {
  const ids = allCardIds(state);
  expect(ids.length).toBe(108);
  expect(new Set(ids).size).toBe(108);
}

const DEFAULT_CONFIG: GameConfig = { preset: 'long', wrap: false, turnLimitSeconds: null };

describe('deck and scoring', () => {
  it('creates a 108-card deck with unique ids', () => {
    const deck = createDeck();
    expect(deck.length).toBe(108);
    expect(new Set(deck.map((x) => x.id)).size).toBe(108);
    expect(deck.filter((x) => x.joker).length).toBe(4);
  });

  it('scores cards per RULES 5.5', () => {
    expect(cardPoints(c('a', 2, 'hearts'))).toBe(5);
    expect(cardPoints(c('b', 9, 'spades'))).toBe(5);
    expect(cardPoints(c('c', 10, 'clubs'))).toBe(10);
    expect(cardPoints(c('d', 11, 'clubs'))).toBe(10);
    expect(cardPoints(c('e', 12, 'clubs'))).toBe(10);
    expect(cardPoints(c('f', 13, 'clubs'))).toBe(10);
    expect(cardPoints(c('g', 1, 'diamonds'))).toBe(20);
    expect(cardPoints(j('j0'))).toBe(50);
    expect(scoreHand([c('a', 2, 'hearts'), c('g', 1, 'diamonds'), j('j0')])).toBe(75);
  });

  it('defines fast (8), normal (9), and long (10) round presets', () => {
    expect(getRounds('fast').length).toBe(8);
    expect(getRounds('normal').length).toBe(9);
    expect(getRounds('long').length).toBe(10);
    expect(getRounds('normal')[8]).toEqual({ kind: 'dirtyStraight' });
    expect(getRounds('long')[9]).toEqual({ kind: 'royalStraight' });
  });
});

describe('combinations', () => {
  it('validates sets', () => {
    expect(validateSet([c('1', 7, 'hearts'), c('2', 7, 'hearts'), c('3', 7, 'clubs')])).toEqual({
      valid: true,
      rank: 7,
    });
    expect(validateSet([c('1', 7, 'hearts'), c('2', 7, 'spades'), j('j0')])).toEqual({
      valid: true,
      rank: 7,
    });
    expect(validateSet([c('1', 7, 'hearts'), c('2', 7, 'spades')]).valid).toBe(false);
    expect(validateSet([c('1', 7, 'hearts'), j('j0'), j('j1')]).valid).toBe(false);
    expect(validateSet([c('1', 7, 'hearts'), c('2', 8, 'hearts'), c('3', 7, 'clubs')]).valid).toBe(false);
    expect(validateSet([j('j0'), j('j1'), j('j2')]).valid).toBe(false);
  });

  it('validates straights with ace low, ace high, A-2-...-K-A, and wrap option', () => {
    const low = [c('1', 1, 'spades'), c('2', 2, 'spades'), c('3', 3, 'spades'), c('4', 4, 'spades')];
    expect(validateStraight(low, 1, { wrap: false })).toEqual({ valid: true, suit: 'spades' });

    const high = [c('1', 11, 'hearts'), c('2', 12, 'hearts'), c('3', 13, 'hearts'), c('4', 1, 'hearts')];
    expect(validateStraight(high, 11, { wrap: false })).toEqual({ valid: true, suit: 'hearts' });

    const full14: Card[] = [];
    for (let r = 1; r <= 13; r++) full14.push(c(`c${r}`, r as Rank, 'clubs'));
    full14.push(c('c14', 1, 'clubs'));
    expect(validateStraight(full14, 1, { wrap: false }).valid).toBe(true);

    const wrap4 = [c('1', 13, 'spades'), c('2', 1, 'spades'), c('3', 2, 'spades'), c('4', 3, 'spades')];
    expect(validateStraight(wrap4, 13, { wrap: false }).valid).toBe(false);
    expect(validateStraight(wrap4, 13, { wrap: true }).valid).toBe(true);

    const twoJokers = [c('1', 2, 'spades'), j('j0'), j('j1'), c('4', 5, 'spades')];
    expect(validateStraight(twoJokers, 2, { wrap: false }).valid).toBe(false);

    const royalWithJoker = Array.from({ length: 13 }, (_, i) =>
      i === 5 ? j('j0') : c(`r${i}`, (i + 1) as Rank, 'hearts'),
    );
    expect(
      validateStraight(royalWithJoker, 1, { wrap: false, allowJoker: false, exactLength: 13 }).valid,
    ).toBe(false);
    expect(
      validateStraight(royalWithJoker, 1, { wrap: false, allowJoker: true, anySuit: true, exactLength: 13 }).valid,
    ).toBe(true);
  });
});

describe('GameEngine', () => {
  it('deals 12 cards per player, turns 1 discard, starts at seat 1, and conserves 108 cards', () => {
    const engine = new GameEngine(makeRng(1));
    const state = engine.create(DEFAULT_CONFIG, ['p0', 'p1', 'p2']);
    expect(state.starter).toBe(1);
    expect(state.turn.seat).toBe(1);
    expect(state.turn.phase).toBe('draw');
    expect(state.players.map((p) => p.hand.length)).toEqual([12, 12, 12]);
    expect(state.discardPile.length).toBe(1);
    expect(state.drawPile.length).toBe(71);
    assertConserved(state);
  });

  it('does not mutate input state and hides private info in view()', () => {
    const engine = new GameEngine(makeRng(2));
    const state = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    const snapshot = JSON.stringify(state);

    const res = engine.apply(state, 'p1', { type: 'draw', source: 'pile' });
    expect(res.ok).toBe(true);
    expect(JSON.stringify(state)).toBe(snapshot);
    if (!res.ok) return;

    assertConserved(res.state);
    const v0 = engine.view(res.state, 'p0');
    expect(v0.hand.length).toBe(12);
    expect(v0.players.find((p) => p.id === 'p1')?.handCount).toBe(13);
    expect(v0.drawCount).toBe(res.state.drawPile.length);
    // Ensure draw events never leak drawn card data.
    expect(res.events).toEqual([{ type: 'drew', playerId: 'p1', source: 'pile' }]);
  });

  it('enforces draw -> discard turn flow and cannot discard taken card unless last card', () => {
    const engine = new GameEngine(makeRng(3));
    let state = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);

    // Cannot discard in draw phase.
    expect(engine.apply(state, 'p1', { type: 'discard', cardId: state.players[1].hand[0].id })).toEqual({
      ok: false,
      error: 'wrongPhase',
    });

    // Cannot act out of turn.
    expect(engine.apply(state, 'p0', { type: 'draw', source: 'pile' })).toEqual({
      ok: false,
      error: 'notYourTurn',
    });

    const topId = state.discardPile[state.discardPile.length - 1].id;
    const drew = engine.apply(state, 'p1', { type: 'draw', source: 'discard' });
    expect(drew.ok).toBe(true);
    if (!drew.ok) return;
    state = drew.state;

    expect(engine.apply(state, 'p1', { type: 'discard', cardId: topId })).toEqual({
      ok: false,
      error: 'cannotDiscardTakenCard',
    });

    // Discarding another card advances the turn.
    const otherId = state.players[1].hand.find((x) => x.id !== topId)!.id;
    const disc = engine.apply(state, 'p1', { type: 'discard', cardId: otherId });
    expect(disc.ok).toBe(true);
    if (!disc.ok) return;
    expect(disc.state.turn.seat).toBe(0);
    expect(disc.state.turn.phase).toBe('draw');
    assertConserved(disc.state);

    // D-020: taken card can be discarded if it is the only card left in hand.
    const oneLeft: GameState = {
      ...state,
      players: state.players.map((p, i) => (i === 1 ? { ...p, hand: [c('only', 5, 'clubs')] } : p)),
      turn: { ...state.turn, phase: 'play', takenCardId: 'only' },
    };
    const winDisc = engine.apply(oneLeft, 'p1', { type: 'discard', cardId: 'only' });
    expect(winDisc.ok).toBe(true);
    if (!winDisc.ok) return;
    expect(winDisc.state.status).toBe('roundOver');
    expect(winDisc.events.some((e) => e.type === 'roundOver' && e.winnerId === 'p1')).toBe(true);
  });

  it('reshuffles discard pile preserving top card, and redeals when no cards left', () => {
    const engine = new GameEngine(makeRng(4));
    const base = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    const top = base.discardPile[base.discardPile.length - 1];
    const emptyDraw: GameState = {
      ...base,
      drawPile: [],
      discardPile: [...base.drawPile, top],
    };
    const res = engine.apply(emptyDraw, 'p1', { type: 'draw', source: 'pile' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.events.some((e) => e.type === 'reshuffled')).toBe(true);
    expect(res.state.discardPile).toEqual([top]);
    assertConserved(res.state);

    const noCardsLeft: GameState = {
      ...base,
      drawPile: [],
      discardPile: [top],
    };
    const redeal = engine.apply(noCardsLeft, 'p1', { type: 'draw', source: 'pile' });
    expect(redeal.ok).toBe(true);
    if (!redeal.ok) return;
    expect(redeal.events).toEqual([{ type: 'redealt' }]);
    expect(redeal.state.roundIndex).toBe(base.roundIndex);
    expect(redeal.state.starter).toBe(base.starter);
    assertConserved(redeal.state);
  });

  it('allows goDown with exact 3-card sets and blocks addCards on same turn', () => {
    const engine = new GameEngine(makeRng(5));
    const base = engine.create({ preset: 'fast', wrap: false, turnLimitSeconds: null }, ['p0', 'p1']);
    const hand = [
      c('s1', 4, 'hearts'),
      c('s2', 4, 'spades'),
      c('s3', 4, 'clubs'),
      c('t1', 4, 'diamonds'),
      c('t2', 4, 'hearts'),
      c('t3', 4, 'spades'),
      c('x1', 9, 'clubs'),
    ];
    const state: GameState = {
      ...base,
      turn: { seat: 1, number: 0, phase: 'play', takenCardId: null, drawnCardId: null },
      players: base.players.map((p, i) => (i === 1 ? { ...p, hand } : p)),
    };

    const down = engine.apply(state, 'p1', {
      type: 'goDown',
      combos: [
        { kind: 'set', cardIds: ['s1', 's2', 's3'] },
        { kind: 'set', cardIds: ['t1', 't2', 't3'] },
      ],
    });
    expect(down.ok).toBe(true);
    if (!down.ok) return;
    expect(down.state.players[1].wentDownOnTurn).toBe(0);

    // Same turn cannot add cards yet.
    const tooSoon = engine.apply(down.state, 'p1', {
      type: 'addCards',
      comboId: down.state.table[0].id,
      cardIds: ['x1'],
      end: 'high',
    });
    expect(tooSoon).toEqual({ ok: false, error: 'tooSoonAfterGoingDown' });
  });

  it('replaces joker in straight and blocks discarded joker when no end is free', () => {
    const engine = new GameEngine(makeRng(6));
    const base = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    const fullCards: Card[] = Array.from({ length: 14 }, (_, i) => {
      if (i === 5) return j('jk');
      const rank = (((i) % 13) + 1) as Rank;
      return c(`h${i}`, rank, 'hearts');
    });
    const state: GameState = {
      ...base,
      turn: { seat: 1, number: 3, phase: 'play', takenCardId: null, drawnCardId: null },
      table: [{ id: 'r0-c0', kind: 'straight', suit: 'hearts', start: 1, cards: fullCards }],
      players: base.players.map((p, i) =>
        i === 1 ? { ...p, wentDownOnTurn: 1, hand: [c('rep', 6, 'hearts'), c('keep', 2, 'clubs')] } : p,
      ),
    };
    const res = engine.apply(state, 'p1', {
      type: 'replaceJoker',
      comboId: 'r0-c0',
      cardId: 'rep',
      end: 'high',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Joker cannot fit on either end of A..K..A with wrap off, so it is discarded & blocked.
    expect(res.state.discardPile[res.state.discardPile.length - 1].id).toBe('jk');
    expect(res.state.blockedCardIds).toContain('jk');

    // Next player cannot pick up the blocked joker.
    const nextTurn: GameState = {
      ...res.state,
      turn: { seat: 0, number: 4, phase: 'draw', takenCardId: null, drawnCardId: null },
    };
    expect(engine.apply(nextTurn, 'p0', { type: 'draw', source: 'discard' })).toEqual({
      ok: false,
      error: 'cardBlocked',
    });
  });

  it('wins 13-card dirty straight round immediately on goDown', () => {
    const engine = new GameEngine(makeRng(7));
    const base = engine.create({ preset: 'normal', wrap: false, turnLimitSeconds: null }, ['p0', 'p1']);
    const straight13: Card[] = Array.from({ length: 13 }, (_, i) =>
      i === 4 ? j('j0') : c(`d${i}`, (i + 1) as Rank, i % 2 === 0 ? 'hearts' : 'clubs'),
    );
    const state: GameState = {
      ...base,
      roundIndex: 8,
      turn: { seat: 1, number: 2, phase: 'play', takenCardId: null, drawnCardId: null },
      players: base.players.map((p, i) => (i === 1 ? { ...p, hand: straight13 } : p)),
    };
    const res = engine.apply(state, 'p1', {
      type: 'goDown',
      combos: [{ kind: 'straight', start: 1, cardIds: straight13.map((x) => x.id) }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.status).toBe('gameOver');
    expect(res.events.some((e) => e.type === 'roundOver' && e.winnerId === 'p1')).toBe(true);
    expect(res.events.some((e) => e.type === 'gameOver')).toBe(true);
  });

  it('handles timeout in draw phase (D-018) and after taking discard (D-019)', () => {
    const engine = new GameEngine(makeRng(8));
    const base = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    const expectedDrawn = base.drawPile[base.drawPile.length - 1];

    const tDraw = engine.timeout(base);
    expect(tDraw.ok).toBe(true);
    if (!tDraw.ok) return;
    expect(tDraw.state.discardPile[tDraw.state.discardPile.length - 1].id).toBe(expectedDrawn.id);
    expect(tDraw.state.turn.seat).toBe(0);
    assertConserved(tDraw.state);

    const tookDiscard: GameState = {
      ...base,
      turn: { seat: 1, number: 0, phase: 'play', takenCardId: 'taken', drawnCardId: null },
      players: base.players.map((p, i) =>
        i === 1 ? { ...p, hand: [c('taken', 3, 'clubs'), j('j0'), c('safe', 8, 'hearts')] } : p,
      ),
    };
    const tPlay = engine.timeout(tookDiscard);
    expect(tPlay.ok).toBe(true);
    if (!tPlay.ok) return;
    // Must discard 'safe' (not 'taken' and not joker 'j0').
    expect(tPlay.state.discardPile[tPlay.state.discardPile.length - 1].id).toBe('safe');
  });

  it('honors D-018 in play phase after manual pile draw and falls back when played', () => {
    const engine = new GameEngine(makeRng(9));
    const base = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    const drawn = base.drawPile[base.drawPile.length - 1];
    const drew = engine.apply(base, 'p1', { type: 'draw', source: 'pile' });
    expect(drew.ok).toBe(true);
    if (!drew.ok) return;
    expect(drew.state.turn.drawnCardId).toBe(drawn.id);
    // Timeout discards the pile-drawn card itself.
    const tSame = engine.timeout(drew.state);
    expect(tSame.ok).toBe(true);
    if (!tSame.ok) return;
    expect(tSame.state.discardPile[tSame.state.discardPile.length - 1].id).toBe(drawn.id);
    // If drawn card was already played (no longer in hand), discard random non-joker.
    const played: GameState = {
      ...drew.state,
      turn: { ...drew.state.turn, drawnCardId: 'gone' },
      players: drew.state.players.map((p, i) =>
        i === 1 ? { ...p, hand: [j('j0'), c('safe', 5, 'spades')] } : p,
      ),
    };
    const tFallback = engine.timeout(played);
    expect(tFallback.ok).toBe(true);
    if (!tFallback.ok) return;
    expect(tFallback.state.discardPile[tFallback.state.discardPile.length - 1].id).toBe('safe');
  });

  it('allows opening joker pickup on first draw only, blocks player-discarded jokers, and clears blockedCardIds on reshuffle', () => {
    const engine = new GameEngine(makeRng(10));
    const base = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    const openingJoker: GameState = {
      ...base,
      turn: { ...base.turn, number: 0, phase: 'draw' },
      discardPile: [j('j-open')],
      blockedCardIds: [],
    };
    const tookOpening = engine.apply(openingJoker, 'p1', { type: 'draw', source: 'discard' });
    expect(tookOpening.ok).toBe(true);
    const playerDiscardedJoker: GameState = {
      ...base,
      turn: { ...base.turn, number: 1, phase: 'draw' },
      discardPile: [...base.discardPile, j('j-top')],
      blockedCardIds: ['old-jk'],
    };
    expect(engine.apply(playerDiscardedJoker, 'p1', { type: 'draw', source: 'discard' })).toEqual({
      ok: false,
      error: 'cardBlocked',
    });
    const emptyDraw: GameState = {
      ...playerDiscardedJoker,
      drawPile: [],
    };
    const reshuffled = engine.apply(emptyDraw, 'p1', { type: 'draw', source: 'pile' });
    expect(reshuffled.ok).toBe(true);
    if (!reshuffled.ok) return;
    expect(reshuffled.state.blockedCardIds).toEqual([]);
  });

  it('discards joker on timeout after taking discard when only [takenCard, joker] remain', () => {
    const engine = new GameEngine(makeRng(11));
    const base = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    const state: GameState = {
      ...base,
      turn: { seat: 1, number: 0, phase: 'play', takenCardId: 'taken', drawnCardId: null },
      players: base.players.map((p, i) =>
        i === 1 ? { ...p, hand: [c('taken', 3, 'clubs'), j('j0')] } : p,
      ),
    };
    const res = engine.timeout(state);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.discardPile[res.state.discardPile.length - 1].id).toBe('j0');
  });

  it('rejects malformed runtime actions with invalidAction', () => {
    const engine = new GameEngine(makeRng(12));
    const state = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    expect(
      engine.apply(state, 'p1', { type: 'draw', source: 'bogus' as 'pile' }),
    ).toEqual({ ok: false, error: 'invalidAction' });
    expect(
      engine.apply(state, 'p1', { type: 'nope' } as unknown as Parameters<GameEngine['apply']>[2]),
    ).toEqual({ ok: false, error: 'invalidAction' });

    const playState: GameState = {
      ...state,
      turn: { seat: 1, number: 2, phase: 'play', takenCardId: null, drawnCardId: null },
      players: state.players.map((p, i) => (i === 1 ? { ...p, wentDownOnTurn: 0 } : p)),
    };
    expect(
      engine.apply(playState, 'p1', {
        type: 'meld',
        combo: { kind: 'set', cardIds: ['a', 'b', 'c'] },
      } as unknown as Action),
    ).toEqual({ ok: false, error: 'invalidAction' });
    expect(
      engine.apply(playState, 'p1', {
        type: 'addCards',
        comboId: 'r0-c0',
        cardIds: ['a'],
        end: 'middle' as 'low',
      }),
    ).toEqual({ ok: false, error: 'invalidAction' });
    expect(
      engine.apply(playState, 'p1', {
        type: 'replaceJoker',
        comboId: 'r0-c0',
        cardId: 'a',
        end: 'middle' as 'low',
      }),
    ).toEqual({ ok: false, error: 'invalidAction' });
  });

  it('rotates starter on nextRound and ends round on multi-card addCards', () => {
    const engine = new GameEngine(makeRng(13));
    const base = engine.create({ preset: 'fast', wrap: false, turnLimitSeconds: null }, ['p0', 'p1']);
    const table: Combination = {
      id: 'r0-c0',
      kind: 'set',
      rank: 9,
      cards: [c('t1', 9, 'hearts'), c('t2', 9, 'spades'), c('t3', 9, 'diamonds')],
    };
    const state: GameState = {
      ...base,
      turn: { seat: 1, number: 2, phase: 'play', takenCardId: null, drawnCardId: null },
      table: [table],
      players: base.players.map((p, i) =>
        i === 1
          ? {
              ...p,
              wentDownOnTurn: 0,
              hand: [c('a', 9, 'hearts'), c('b', 9, 'spades'), c('d', 9, 'clubs')],
            }
          : p,
      ),
    };
    const added = engine.apply(state, 'p1', {
      type: 'addCards',
      comboId: 'r0-c0',
      cardIds: ['a', 'b', 'd'],
      end: 'high',
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.state.status).toBe('roundOver');
    const next = engine.nextRound(added.state);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.state.roundIndex).toBe(1);
    expect(next.state.starter).toBe(0);
    assertConserved(next.state);
  });

  it('returns invalidAction instead of throwing on malformed actions', () => {
    const engine = new GameEngine(makeRng(14));
    const base = engine.create({ preset: 'normal', wrap: false, turnLimitSeconds: null }, ['p0', 'p1']);
    const state: GameState = {
      ...base,
      roundIndex: 8, // dirty straight
      turn: { seat: 1, number: 2, phase: 'play', takenCardId: null, drawnCardId: null },
    };
    const bad = [null, undefined, { type: 'goDown' }, { type: 'goDown', combos: [null] }];
    for (const action of bad) {
      expect(engine.apply(state, 'p1', action as unknown as Action)).toEqual({
        ok: false,
        error: 'invalidAction',
      });
    }
  });

  function downState(engine: GameEngine, combo: Combination, hand: Card[]): GameState {
    const base = engine.create(DEFAULT_CONFIG, ['p0', 'p1']);
    return {
      ...base,
      turn: { seat: 1, number: 3, phase: 'play', takenCardId: null, drawnCardId: null },
      table: [combo],
      players: base.players.map((p, i) => (i === 1 ? { ...p, wentDownOnTurn: 1, hand } : p)),
    };
  }

  function straight(start: Rank, cards: Card[]): Combination {
    return { id: 'r0-c0', kind: 'straight', suit: 'hearts', start, cards };
  }

  function play(engine: GameEngine, state: GameState, action: Action): Combination {
    const res = engine.apply(state, 'p1', action);
    if (!res.ok) throw new Error(res.error);
    expect(res.state.players[1].hand.map((x) => x.id)).toEqual(['keep']);
    return res.state.table[0];
  }

  const keep = c('keep', 2, 'clubs');
  const ids = (combo: Combination) => combo.cards.map((x) => x.id);
  const run = () => [c('h4', 4, 'hearts'), c('h5', 5, 'hearts'), c('h6', 6, 'hearts'), c('h7', 7, 'hearts')];

  it('adds cards to both ends of a straight and to a set', () => {
    const engine = new GameEngine(makeRng(15));
    const base = { type: 'addCards', comboId: 'r0-c0' } as const;

    const low = play(
      engine,
      downState(engine, straight(4, run()), [c('h2', 2, 'hearts'), c('h3', 3, 'hearts'), keep]),
      { ...base, cardIds: ['h2', 'h3'], end: 'low' },
    );
    expect(ids(low)).toEqual(['h2', 'h3', 'h4', 'h5', 'h6', 'h7']);
    expect(low).toMatchObject({ start: 2 });

    const high = play(
      engine,
      downState(engine, straight(4, run()), [c('h8', 8, 'hearts'), keep]),
      { ...base, cardIds: ['h8'], end: 'high' },
    );
    expect(ids(high)).toEqual(['h4', 'h5', 'h6', 'h7', 'h8']);
    expect(high).toMatchObject({ start: 4 });

    const nines: Combination = {
      id: 'r0-c0',
      kind: 'set',
      rank: 9,
      cards: [c('a', 9, 'hearts'), c('b', 9, 'spades'), c('d', 9, 'clubs')],
    };
    const set = play(engine, downState(engine, nines, [c('e', 9, 'diamonds'), keep]), {
      ...base,
      cardIds: ['e'],
      end: 'low',
    });
    expect(ids(set)).toEqual(['a', 'b', 'd', 'e']);
  });

  it('moves a replaced joker to the requested end, or the other one if blocked', () => {
    const engine = new GameEngine(makeRng(16));
    const base = { type: 'replaceJoker', comboId: 'r0-c0', cardId: 'rep' } as const;
    const withJoker = (first: Rank) =>
      Array.from({ length: 4 }, (_, i) =>
        i === 1 ? j('jk') : c(`h${i}`, (first + i) as Rank, 'hearts'),
      );
    const replace = (start: Rank, end: 'low' | 'high') =>
      play(
        engine,
        downState(engine, straight(start, withJoker(start)), [c('rep', (start + 1) as Rank, 'hearts'), keep]),
        { ...base, end },
      );

    const low = replace(4, 'low');
    expect(ids(low)).toEqual(['jk', 'h0', 'rep', 'h2', 'h3']);
    expect(low).toMatchObject({ start: 3 });

    const high = replace(4, 'high');
    expect(ids(high)).toEqual(['h0', 'rep', 'h2', 'h3', 'jk']);
    expect(high).toMatchObject({ start: 4 });

    // A-2-3-4 has nothing below the ace with wrap off, so the joker goes high.
    const fallback = replace(1, 'low');
    expect(ids(fallback)).toEqual(['h0', 'rep', 'h2', 'h3', 'jk']);
    expect(fallback).toMatchObject({ start: 1 });
  });
});
