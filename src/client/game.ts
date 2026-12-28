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

interface StraightResult {
  start: Rank;
  cards: Card[];
}

interface StraightOptions {
  allowJoker: boolean;
  anySuit: boolean;
  exactLength?: number;
  minLength?: number;
}

export function findStraight(
  cards: readonly Card[],
  wrap: boolean,
  options: StraightOptions,
): StraightResult | null {
  const minLength = options.exactLength ?? options.minLength ?? 4;
  if (cards.length < minLength) return null;
  if (options.exactLength !== undefined && cards.length !== options.exactLength) return null;
  if (cards.some((card) => card.joker) && !options.allowJoker) return null;
  if (cards.length > 13) return null;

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
    if (!failed && used.size === cards.length) return { start, cards: ordered };
  }
  return null;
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

function buildStraightCandidates(cards: readonly Card[], wrap: boolean, length: number): NewCombo[] {
  const out: NewCombo[] = [];
  for (const indexes of chooseIndexes(cards, length)) {
    const selected = indexes.map((i) => cards[i]);
    const straight = findStraight(selected, wrap, {
      allowJoker: true,
      anySuit: false,
      exactLength: length,
    });
    if (straight) {
      out.push({
        kind: 'straight',
        cardIds: straight.cards.map((c) => c.id),
        start: straight.start,
      });
    }
  }
  return out;
}

export function buildGoDownCombos(
  cards: readonly Card[],
  objective: Objective,
  wrap: boolean,
): NewCombo[] | null {
  if (objective.kind === 'dirtyStraight') {
    const straight = findStraight(cards, wrap, {
      allowJoker: true,
      anySuit: true,
      exactLength: 13,
    });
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
  const straights = buildStraightCandidates(cards, wrap, 4);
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

export function buildMeldCombo(cards: readonly Card[], wrap: boolean): NewCombo | null {
  if (validSet(cards)) return { kind: 'set', cardIds: cards.map((c) => c.id) };
  const straight = findStraight(cards, wrap, { allowJoker: true, anySuit: false });
  return straight
    ? { kind: 'straight', cardIds: straight.cards.map((c) => c.id), start: straight.start }
    : null;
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
