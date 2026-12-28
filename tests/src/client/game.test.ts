import { describe, expect, it } from 'vitest';
import {
  buildGoDownCombos,
  buildMeldCombo,
  getObjectiveForRound,
  jokerPlacementEnds,
  sortHand,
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

  it('builds a meld set or straight from arbitrary selection order', () => {
    const set = [card('s4', 4, 'spades'), card('d4', 4, 'diamonds'), joker('j1')];
    expect(buildMeldCombo(set, false)).toEqual({
      kind: 'set',
      cardIds: ['s4', 'd4', 'j1'],
    });

    const straight = [
      card('h8', 8, 'hearts'),
      card('h6', 6, 'hearts'),
      card('h5', 5, 'hearts'),
      joker('j1'),
    ];
    expect(buildMeldCombo(straight, false)).toEqual({
      kind: 'straight',
      start: 5,
      cardIds: ['h5', 'h6', 'j1', 'h8'],
    });
    expect(buildMeldCombo([card('h5', 5, 'hearts'), card('s6', 6, 'spades')], false)).toBeNull();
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
});
