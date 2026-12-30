import type {
  Card,
  CardId,
  Combination,
  NewCombo,
  Objective,
  Preset,
  Rank,
  Suit,
} from '../shared/types.js';

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

const FAST_ROUNDS: readonly Objective[] = [
  { kind: 'combos', sets: 2, straights: 0 },
  { kind: 'combos', sets: 1, straights: 1 },
  { kind: 'combos', sets: 0, straights: 2 },
  { kind: 'combos', sets: 3, straights: 0 },
  { kind: 'combos', sets: 2, straights: 1 },
  { kind: 'combos', sets: 1, straights: 2 },
  { kind: 'combos', sets: 4, straights: 0 },
  { kind: 'combos', sets: 0, straights: 3 },
];

const NORMAL_ROUNDS: readonly Objective[] = [...FAST_ROUNDS, { kind: 'dirtyStraight' }];
const LONG_ROUNDS: readonly Objective[] = [...NORMAL_ROUNDS, { kind: 'royalStraight' }];

export function getObjectiveForRound(preset: Preset, roundIndex: number): Objective | null {
  const rounds = preset === 'fast' ? FAST_ROUNDS : preset === 'normal' ? NORMAL_ROUNDS : LONG_ROUNDS;
  return rounds[roundIndex] ?? null;
}

export function rankAt(start: Rank, index: number): Rank {
  return ((((start - 1 + index) % 13) + 13) % 13 + 1) as Rank;
}

function validStraightStart(start: Rank, wrap: boolean, length: number): boolean {
  if (wrap) return true;
  for (let i = 1; i < length - 1; i++) {
    if (rankAt(start, i) === 1) return false;
  }
  return true;
}

export type JokerEnd = 'low' | 'high';
export type JokerEndChoices = Readonly<Record<string, JokerEnd>>;

export function straightCardKey(cards: readonly Card[]): string {
  return cards
    .map((card) => card.id)
    .sort()
    .join(',');
}

interface StraightResult {
  start: Rank;
  cards: Card[];
}

function jokerEndOf(result: StraightResult): JokerEnd | null {
  const index = result.cards.findIndex((card) => card.joker);
  if (index === -1) return null;
  if (index === 0) return 'low';
  if (index === result.cards.length - 1) return 'high';
  return null;
}

function filterByJokerChoice(
  results: StraightResult[],
  cards: readonly Card[],
  jokerEnds: JokerEndChoices,
): StraightResult[] {
  const choice = jokerEnds[straightCardKey(cards)];
  if (!choice) return results;
  return results.filter((result) => jokerEndOf(result) === choice);
}

interface StraightOptions {
  allowJoker: boolean;
  anySuit: boolean;
  exactLength?: number;
  minLength?: number;
  jokerEnd?: 'low' | 'high';
}

export function findStraightOptions(
  cards: readonly Card[],
  wrap: boolean,
  options: StraightOptions,
): StraightResult[] {
  const minLength = options.exactLength ?? options.minLength ?? 4;
  if (cards.length < minLength) return [];
  if (options.exactLength !== undefined && cards.length !== options.exactLength) return [];
  if (cards.some((card) => card.joker) && !options.allowJoker) return [];
  if (cards.length > 13) return [];

  const results: StraightResult[] = [];
  for (let s = 1; s <= 13; s++) {
    const start = s as Rank;
    if (!validStraightStart(start, wrap, cards.length)) continue;

    const natural = cards.filter((card): card is Extract<Card, { joker: false }> => !card.joker);
    const suits = new Set(natural.map((card) => card.suit));
    if (!options.anySuit && suits.size > 1) continue;
    const suit = options.anySuit ? null : natural[0]?.suit ?? null;
    if (!options.anySuit && suit === null) continue;

    const used = new Set<CardId>();
    const ordered: Card[] = [];
    let failed = false;
    for (let i = 0; i < cards.length; i++) {
      const expected = rankAt(start, i);
      const match = natural.find(
        (card) =>
          !used.has(card.id) &&
          card.rank === expected &&
          (options.anySuit || card.suit === suit),
      );
      if (match) {
        used.add(match.id);
        ordered.push(match);
        continue;
      }
      const joker = cards.find((card) => card.joker && !used.has(card.id));
      if (joker && options.allowJoker) {
        used.add(joker.id);
        ordered.push(joker);
        continue;
      }
      failed = true;
      break;
    }
    if (failed || used.size !== cards.length) continue;
    if (options.jokerEnd && cards.some((card) => card.joker)) {
      const jokerIndex = ordered.findIndex((card) => card.joker);
      if (
        jokerIndex === -1 ||
        (options.jokerEnd === 'low' && jokerIndex !== 0) ||
        (options.jokerEnd === 'high' && jokerIndex !== ordered.length - 1)
      ) {
        continue;
      }
    }
    results.push({ start, cards: ordered });
  }
  return results;
}

export function findStraight(
  cards: readonly Card[],
  wrap: boolean,
  options: StraightOptions,
): StraightResult | null {
  return findStraightOptions(cards, wrap, options)[0] ?? null;
}

export function jokerEndsForStraight(
  cards: readonly Card[],
  wrap: boolean,
  anySuit: boolean,
  exactLength?: number,
): ('low' | 'high')[] {
  if (!cards.some((card) => card.joker)) return [];
  const ends = new Set<'low' | 'high'>();
  for (const result of findStraightOptions(cards, wrap, { allowJoker: true, anySuit, exactLength })) {
    const jokerIndex = result.cards.findIndex((card) => card.joker);
    if (jokerIndex === 0) ends.add('low');
    if (jokerIndex === result.cards.length - 1) ends.add('high');
  }
  return Array.from(ends);
}

export function addStraightEnds(
  combo: Extract<Combination, { kind: 'straight' }>,
  cards: readonly Card[],
  wrap: boolean,
): ('low' | 'high')[] {
  if (cards.length === 0) return [];
  const anySuit = combo.suit === null;
  const ends: ('low' | 'high')[] = [];
  for (const end of ['low', 'high'] as const) {
    const combined =
      end === 'low' ? [...cards, ...combo.cards] : [...combo.cards, ...cards];
    const start = end === 'low' ? rankAt(combo.start, -cards.length) : combo.start;
    if (!validStraightAgainst(combined, start, wrap, anySuit)) continue;
    ends.push(end);
  }
  return ends;
}

function validStraightAgainst(
  cards: readonly Card[],
  start: Rank,
  wrap: boolean,
  anySuit: boolean,
): boolean {
  if (cards.length < 4) return false;
  if (!wrap) {
    for (let i = 1; i < cards.length - 1; i++) {
      if (rankAt(start, i) === 1) return false;
    }
  }
  let jokers = 0;
  let suit: Suit | null = null;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (card.joker) {
      jokers++;
      if (jokers > 1) return false;
      continue;
    }
    if (card.rank !== rankAt(start, i)) return false;
    if (!anySuit) {
      if (suit === null) suit = card.suit;
      else if (card.suit !== suit) return false;
    }
  }
  return anySuit || suit !== null;
}

export function botSeatNumber(
  seats: readonly { id: string; bot: string | null }[],
  seatId: string,
): number | undefined {
  const seat = seats.find((item) => item.id === seatId);
  if (!seat?.bot) return undefined;
  const sameLevel = seats.filter((item) => item.bot === seat.bot);
  if (sameLevel.length < 2) return undefined;
  return sameLevel.findIndex((item) => item.id === seatId) + 1;
}

function validSet(cards: readonly Card[], minLength = 3): boolean {
  if (cards.length < minLength) return false;
  let rank: Rank | null = null;
  let jokers = 0;
  for (const card of cards) {
    if (card.joker) {
      jokers++;
      if (jokers > 1) return false;
      continue;
    }
    if (rank === null) rank = card.rank;
    else if (card.rank !== rank) return false;
  }
  return rank !== null;
}

function chooseIndexes(items: readonly Card[], count: number, start = 0): number[][] {
  if (count === 0) return [[]];
  const out: number[][] = [];
  for (let i = start; i <= items.length - count; i++) {
    for (const rest of chooseIndexes(items, count - 1, i + 1)) {
      out.push([i, ...rest]);
    }
  }
  return out;
}

function buildSetCandidates(cards: readonly Card[]): NewCombo[] {
  const out: NewCombo[] = [];
  for (const indexes of chooseIndexes(cards, 3)) {
    const selected = indexes.map((i) => cards[i]);
    if (validSet(selected)) out.push({ kind: 'set', cardIds: selected.map((c) => c.id) });
  }
  return out;
}

function buildStraightCandidates(
  cards: readonly Card[],
  wrap: boolean,
  length: number,
  jokerEnds: JokerEndChoices,
): NewCombo[] {
  const out: NewCombo[] = [];
  const seen = new Set<string>();
  for (const indexes of chooseIndexes(cards, length)) {
    const selected = indexes.map((i) => cards[i]);
    const results = filterByJokerChoice(
      findStraightOptions(selected, wrap, {
        allowJoker: true,
        anySuit: false,
        exactLength: length,
      }),
      selected,
      jokerEnds,
    );
    for (const straight of results) {
      const cardIds = straight.cards.map((c) => c.id);
      const key = `${straight.start}:${cardIds.join(',')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: 'straight', cardIds, start: straight.start });
    }
  }
  return out;
}

export function buildGoDownCombos(
  cards: readonly Card[],
  objective: Objective,
  wrap: boolean,
  jokerEnds: JokerEndChoices = {},
): NewCombo[] | null {
  if (objective.kind === 'dirtyStraight') {
    const straights = filterByJokerChoice(
      findStraightOptions(cards, wrap, {
        allowJoker: true,
        anySuit: true,
        exactLength: 13,
      }),
      cards,
      jokerEnds,
    );
    const straight = straights[0];
    return straight
      ? [{ kind: 'straight', cardIds: straight.cards.map((c) => c.id), start: straight.start }]
      : null;
  }
  if (objective.kind === 'royalStraight') {
    const straight = findStraight(cards, wrap, {
      allowJoker: false,
      anySuit: false,
      exactLength: 13,
    });
    return straight
      ? [{ kind: 'straight', cardIds: straight.cards.map((c) => c.id), start: straight.start }]
      : null;
  }

  const neededCards = objective.sets * 3 + objective.straights * 4;
  if (cards.length !== neededCards) return null;

  const sets = buildSetCandidates(cards);
  const straights = buildStraightCandidates(cards, wrap, 4, jokerEnds);
  const chosen: NewCombo[] = [];
  const used = new Set<CardId>();

  const search = (setsLeft: number, straightsLeft: number): boolean => {
    if (setsLeft === 0 && straightsLeft === 0) return true;
    if (setsLeft > 0) {
      for (const combo of sets) {
        if (combo.cardIds.some((id) => used.has(id))) continue;
        for (const id of combo.cardIds) used.add(id);
        chosen.push(combo);
        if (search(setsLeft - 1, straightsLeft)) return true;
        chosen.pop();
        for (const id of combo.cardIds) used.delete(id);
      }
      return false;
    }
    for (const combo of straights) {
      if (combo.cardIds.some((id) => used.has(id))) continue;
      for (const id of combo.cardIds) used.add(id);
      chosen.push(combo);
      if (search(0, straightsLeft - 1)) return true;
      chosen.pop();
      for (const id of combo.cardIds) used.delete(id);
    }
    return false;
  };

  return search(objective.sets, objective.straights) ? chosen : null;
}

export function jokerPlacementEnds(
  combo: Extract<Combination, { kind: 'straight' }>,
  wrap: boolean,
): ('low' | 'high')[] {
  const canLow =
    wrap ||
    !combo.cards.some(
      (_, i) => i < combo.cards.length - 1 && rankAt(rankAt(combo.start, -1), i + 1) === 1,
    );
  const canHigh =
    wrap ||
    !combo.cards.some((_, i) => i < combo.cards.length - 1 && rankAt(combo.start, i + 1) === 1);
  const ends: ('low' | 'high')[] = [];
  if (canLow) ends.push('low');
  if (canHigh) ends.push('high');
  return ends;
}

export function sortHand(cards: readonly Card[], mode: 'suit' | 'rank'): Card[] {
  const suitIndex = (card: Card) =>
    card.joker ? SUITS.length : SUITS.indexOf(card.suit);
  const rankIndex = (card: Card) => (card.joker ? 14 : card.rank);
  return cards.slice().sort((a, b) => {
    if (mode === 'suit') {
      return suitIndex(a) - suitIndex(b) || rankIndex(a) - rankIndex(b);
    }
    return rankIndex(a) - rankIndex(b) || suitIndex(a) - suitIndex(b);
  });
}
