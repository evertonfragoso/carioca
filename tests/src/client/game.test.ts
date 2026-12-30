import { describe, expect, it } from 'vitest';
import {
  addStraightEnds,
  botSeatNumber,
  buildGoDownCombos,
  getObjectiveForRound,
  jokerEndsForStraight,
  jokerPlacementEnds,
  sortHand,
  straightCardKey,
} from '../../../src/client/game.js';
import type { Card, Combination, Rank, Suit } from '../../../src/shared/types.js';

function card(id: string, rank: Rank, suit: Suit): Card {
  return { id, joker: false, rank, suit };
}

function joker(id: string): Card {
  return { id, joker: true };
}

describe('client game helpers', () => {
  it('looks up the objective for the preset and round', () => {
    expect(getObjectiveForRound('fast', 0)).toEqual({ kind: 'combos', sets: 2, straights: 0 });
    expect(getObjectiveForRound('fast', 7)).toEqual({ kind: 'combos', sets: 0, straights: 3 });
    expect(getObjectiveForRound('normal', 8)).toEqual({ kind: 'dirtyStraight' });
    expect(getObjectiveForRound('long', 9)).toEqual({ kind: 'royalStraight' });
    expect(getObjectiveForRound('fast', 99)).toBeNull();
  });

  it('sorts the hand by suit or rank, keeping jokers last', () => {
    const cards = [
      joker('j1'),
      card('s5', 5, 'spades'),
      card('h2', 2, 'hearts'),
      card('s1', 1, 'spades'),
      card('d13', 13, 'diamonds'),
    ];
    expect(sortHand(cards, 'rank').map((c) => c.id)).toEqual(['s1', 'h2', 's5', 'd13', 'j1']);
    expect(sortHand(cards, 'suit').map((c) => c.id)).toEqual(['s1', 's5', 'h2', 'd13', 'j1']);
  });

  it('builds the exact go-down combos for sets and straights', () => {
    const cards = [
      card('s5', 5, 'spades'),
      card('s6', 6, 'spades'),
      card('s7', 7, 'spades'),
      card('s8', 8, 'spades'),
      card('c9', 9, 'clubs'),
      card('d9', 9, 'diamonds'),
      card('h9', 9, 'hearts'),
    ];
    expect(buildGoDownCombos(cards, { kind: 'combos', sets: 1, straights: 1 }, false)).toEqual([
      { kind: 'set', cardIds: ['c9', 'd9', 'h9'] },
      { kind: 'straight', cardIds: ['s5', 's6', 's7', 's8'], start: 5 },
    ]);
  });

  it('requires the exact number of cards for combos objectives', () => {
    const cards = [
      card('s5', 5, 'spades'),
      card('s6', 6, 'spades'),
      card('s7', 7, 'spades'),
      card('s8', 8, 'spades'),
    ];
    expect(
      buildGoDownCombos(cards, { kind: 'combos', sets: 0, straights: 1 }, false),
    ).toEqual([{ kind: 'straight', cardIds: ['s5', 's6', 's7', 's8'], start: 5 }]);
    expect(buildGoDownCombos(cards, { kind: 'combos', sets: 2, straights: 0 }, false)).toBeNull();
  });

  it('builds dirty and royal 13-card straights with the joker in position', () => {
    const dirty: Card[] = [];
    for (let rank = 1; rank <= 13; rank++) {
      if (rank === 7) continue;
      dirty.push(card(`c${rank}`, rank as Rank, rank % 2 === 0 ? 'hearts' : 'clubs'));
    }
    dirty.push(joker('j1'));
    const dirtyCombos = buildGoDownCombos(dirty, { kind: 'dirtyStraight' }, false);
    expect(dirtyCombos).toHaveLength(1);
    expect(dirtyCombos?.[0]).toMatchObject({ kind: 'straight', start: 1 });
    expect(dirtyCombos?.[0]?.cardIds[6]).toBe('j1');

    const royal: Card[] = [];
    for (let rank = 1; rank <= 13; rank++) royal.push(card(`h${rank}`, rank as Rank, 'hearts'));
    expect(buildGoDownCombos(royal, { kind: 'royalStraight' }, false)).toEqual([
      { kind: 'straight', start: 1, cardIds: royal.map((c) => c.id) },
    ]);
    const royalWithJoker = [...royal.slice(0, 12), joker('j1')];
    expect(buildGoDownCombos(royalWithJoker, { kind: 'royalStraight' }, false)).toBeNull();
  });

  it('finds free joker placement ends', () => {
    const base = {
      id: 'c1',
      kind: 'straight' as const,
      suit: 'hearts' as const,
      start: 5 as Rank,
      cards: [
        card('h5', 5, 'hearts'),
        card('h6', 6, 'hearts'),
        joker('j1'),
        card('h8', 8, 'hearts'),
      ],
    };
    const combo = base as Extract<Combination, { kind: 'straight' }>;
    expect(jokerPlacementEnds(combo, false)).toEqual(['low', 'high']);
    expect(jokerPlacementEnds({ ...combo, start: 1 }, false)).toEqual(['high']);
    expect(jokerPlacementEnds({ ...combo, start: 1 }, true)).toEqual(['low', 'high']);
  });

  it('offers the joker end when laying down a straight with two placements', () => {
    const cards = [
      card('s5', 5, 'spades'),
      card('s6', 6, 'spades'),
      card('s7', 7, 'spades'),
      joker('j1'),
    ];
    const key = straightCardKey(cards);
    expect(jokerEndsForStraight(cards, false, false, 4)).toEqual(['low', 'high']);
    expect(
      buildGoDownCombos(cards, { kind: 'combos', sets: 0, straights: 1 }, false, { [key]: 'low' }),
    ).toEqual([{ kind: 'straight', cardIds: ['j1', 's5', 's6', 's7'], start: 4 }]);
    expect(
      buildGoDownCombos(cards, { kind: 'combos', sets: 0, straights: 1 }, false, { [key]: 'high' }),
    ).toEqual([{ kind: 'straight', cardIds: ['s5', 's6', 's7', 'j1'], start: 5 }]);
  });

  it('chooses the joker end per straight when going down', () => {
    const cards = [
      card('h6', 6, 'hearts'),
      card('h7', 7, 'hearts'),
      card('h8', 8, 'hearts'),
      card('h9', 9, 'hearts'),
      card('d2', 2, 'diamonds'),
      joker('j1'),
      card('d4', 4, 'diamonds'),
      card('d5', 5, 'diamonds'),
      card('c7', 7, 'clubs'),
      card('c8', 8, 'clubs'),
      card('c9', 9, 'clubs'),
      joker('j2'),
    ];
    const objective = { kind: 'combos' as const, sets: 0, straights: 3 };
    const clubsKey = straightCardKey([card('c7', 7, 'clubs'), card('c8', 8, 'clubs'), card('c9', 9, 'clubs'), joker('j2')]);
    for (const end of ['low', 'high'] as const) {
      const combos = buildGoDownCombos(cards, objective, false, { [clubsKey]: end });
      expect(combos).toEqual([
        { kind: 'straight', cardIds: ['h6', 'h7', 'h8', 'h9'], start: 6 },
        { kind: 'straight', cardIds: ['d2', 'j1', 'd4', 'd5'], start: 2 },
        end === 'low'
          ? { kind: 'straight', cardIds: ['j2', 'c7', 'c8', 'c9'], start: 6 }
          : { kind: 'straight', cardIds: ['c7', 'c8', 'c9', 'j2'], start: 7 },
      ]);
    }
  });

  it('uses different joker ends for two ambiguous straights', () => {
    const cards = [
      card('s7', 7, 'spades'),
      card('s8', 8, 'spades'),
      card('s9', 9, 'spades'),
      joker('j1'),
      card('h7', 7, 'hearts'),
      card('h8', 8, 'hearts'),
      card('h9', 9, 'hearts'),
      joker('j2'),
    ];
    const spadesKey = straightCardKey([card('s7', 7, 'spades'), card('s8', 8, 'spades'), card('s9', 9, 'spades'), joker('j1')]);
    const heartsKey = straightCardKey([card('h7', 7, 'hearts'), card('h8', 8, 'hearts'), card('h9', 9, 'hearts'), joker('j2')]);
    expect(
      buildGoDownCombos(
        cards,
        { kind: 'combos', sets: 0, straights: 2 },
        false,
        { [spadesKey]: 'low', [heartsKey]: 'high' },
      ),
    ).toEqual([
      { kind: 'straight', cardIds: ['j1', 's7', 's8', 's9'], start: 6 },
      { kind: 'straight', cardIds: ['h7', 'h8', 'h9', 'j2'], start: 7 },
    ]);
  });

  it('finds which ends fit when adding cards to a straight', () => {
    const combo = {
      id: 'c1',
      kind: 'straight' as const,
      suit: 'hearts' as const,
      start: 5 as Rank,
      cards: [
        card('h5', 5, 'hearts'),
        card('h6', 6, 'hearts'),
        card('h7', 7, 'hearts'),
        card('h8', 8, 'hearts'),
      ],
    };
    expect(addStraightEnds(combo, [card('h4', 4, 'hearts')], false)).toEqual(['low']);
    expect(addStraightEnds(combo, [card('h9', 9, 'hearts')], false)).toEqual(['high']);
    expect(addStraightEnds(combo, [joker('j1')], false)).toEqual(['low', 'high']);
    expect(addStraightEnds(combo, [card('s9', 9, 'spades')], false)).toEqual([]);
  });

  it('numbers duplicate bots at the same level', () => {
    const seats = [
      { id: 'p0', bot: null },
      { id: 'bot-0', bot: 'easy' },
      { id: 'bot-1', bot: 'easy' },
      { id: 'bot-2', bot: 'hard' },
    ];
    expect(botSeatNumber(seats, 'bot-0')).toBe(1);
    expect(botSeatNumber(seats, 'bot-1')).toBe(2);
    expect(botSeatNumber(seats, 'bot-2')).toBeUndefined();
    expect(botSeatNumber(seats, 'p0')).toBeUndefined();
  });
});
