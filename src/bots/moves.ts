import { getObjective, rankAt, validateSet, validateStraight } from '../engine/index.js';
import type {
  Action,
  Card,
  CardId,
  Combination,
  GameEvent,
  NewCombo,
  PlayerView,
  Rank,
  Suit,
} from '../shared/index.js';

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export function isDown(view: PlayerView): boolean {
  return view.players.find((p) => p.id === view.you)?.wentDown ?? false;
}

/** Legal draw actions from the view. A player-discarded joker cannot be picked up. */
export function legalDrawActions(view: PlayerView): Action[] {
  const actions: Action[] = [{ type: 'draw', source: 'pile' }];
  const top = view.discardTop;
  if (top && (!top.joker || view.turn.number === 0)) {
    actions.push({ type: 'draw', source: 'discard' });
  }
  return actions;
}

/** Cards that may legally be discarded on this turn. */
export function legalDiscardCards(view: PlayerView): Card[] {
  const taken = view.turn.takenCardId;
  return view.hand.filter((card) => view.hand.length === 1 || card.id !== taken);
}

/**
 * The engine blocks table plays on the turn the player went down.
 * Public events show that goDown as a tableChanged after this turn's draw.
 */
export function wentDownThisTurn(view: PlayerView, events: readonly GameEvent[]): boolean {
  let lastDraw = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event.type === 'drew' && event.playerId === view.you) {
      lastDraw = i;
      break;
    }
  }
  if (lastDraw === -1) return false;
  // A table change before this turn's draw means the player was already down.
  const downBefore =
    events.slice(0, lastDraw).some(
      (event) => event.type === 'tableChanged' && event.playerId === view.you,
    );
  if (downBefore) return false;
  return events
    .slice(lastDraw + 1)
    .some((event) => event.type === 'tableChanged' && event.playerId === view.you);
}

function choose<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i <= items.length - k; i++) {
    for (const rest of choose(items.slice(i + 1), k - 1)) {
      out.push([items[i], ...rest]);
    }
  }
  return out;
}

function cardKey(cards: readonly Card[]): string {
  return cards.map((c) => c.id).sort().join(',');
}

/** All legal 3-card sets (natural or with one joker) from the hand. */
export function setCandidates(hand: readonly Card[]): Card[][] {
  const byRank = new Map<Rank, Card[]>();
  for (const card of hand) {
    if (card.joker) continue;
    const group = byRank.get(card.rank) ?? [];
    group.push(card);
    byRank.set(card.rank, group);
  }
  const jokers = hand.filter((c) => c.joker);
  const out: Card[][] = [];
  const seen = new Set<string>();
  const add = (cards: Card[]) => {
    if (!validateSet(cards).valid) return;
    const key = cardKey(cards);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(cards);
  };
  for (const group of byRank.values()) {
    for (const cards of choose(group, 3)) add(cards);
    for (const joker of jokers) {
      for (const cards of choose(group, 2)) add([...cards, joker]);
    }
  }
  return out;
}

interface StraightCandidate {
  cards: Card[];
  start: Rank;
}

function validStraightStart(start: Rank, wrap: boolean, length: number): boolean {
  if (wrap) return true;
  for (let i = 1; i < length - 1; i++) {
    if (rankAt(start, i) === 1) return false;
  }
  return true;
}

function products(options: readonly Card[][]): Card[][] {
  let out: Card[][] = [[]];
  for (const opts of options) {
    const next: Card[][] = [];
    for (const prefix of out) {
      for (const card of opts) next.push([...prefix, card]);
    }
    out = next;
  }
  return out;
}

/** All legal 4-card same-suit straights from the hand. */
export function straight4Candidates(hand: readonly Card[], wrap: boolean): StraightCandidate[] {
  const jokers = hand.filter((c) => c.joker);
  const out: StraightCandidate[] = [];
  const seen = new Set<string>();
  for (const suit of SUITS) {
    for (let s = 1; s <= 13; s++) {
      const start = s as Rank;
      if (!validStraightStart(start, wrap, 4)) continue;
      const positions = [0, 1, 2, 3].map((i) => rankAt(start, i));
      const natural = positions.map((rank) =>
        hand.filter((c) => !c.joker && c.suit === suit && c.rank === rank),
      );
      const missingPositions = natural
        .map((opts, i) => (opts.length === 0 ? i : -1))
        .filter((i) => i >= 0);
      if (missingPositions.length > 1) continue;
      if (missingPositions.length === 1 && jokers.length === 0) continue;
      const jokerChoices = missingPositions.length === 1 ? jokers : [null];
      for (const joker of jokerChoices) {
        const options = natural.map((opts, i) =>
          i === missingPositions[0] && joker ? [joker] : opts,
        );
        for (const cards of products(options)) {
          if (!validateStraight(cards, start, { wrap, anySuit: false }).valid) continue;
          const key = `${start}:${cards.map((c) => c.id).join(',')}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ cards, start });
        }
      }
    }
  }
  return out;
}

function findDirtyStraight(hand: readonly Card[], wrap: boolean): StraightCandidate[] {
  const byRank = new Map<Rank, Card>();
  for (const card of hand) {
    if (!card.joker && !byRank.has(card.rank)) byRank.set(card.rank, card);
  }
  const joker = hand.find((c) => c.joker);
  for (let s = 1; s <= 13; s++) {
    const start = s as Rank;
    if (!validStraightStart(start, wrap, 13)) continue;
    const full: Card[] = [];
    let missing = 0;
    for (let i = 0; i < 13; i++) {
      const card = byRank.get(rankAt(start, i));
      if (card) full.push(card);
      else missing++;
    }
    if (missing === 0 && full.length === 13) return [{ cards: full, start }];
    if (missing === 1 && joker && full.length === 12) {
      const ordered = Array.from({ length: 13 }, (_, i) => byRank.get(rankAt(start, i)) ?? joker);
      if (validateStraight(ordered, start, { wrap, anySuit: true, exactLength: 13 }).valid) {
        return [{ cards: ordered, start }];
      }
    }
  }
  return [];
}

function findRoyalStraight(hand: readonly Card[]): StraightCandidate[] {
  for (const suit of SUITS) {
    const byRank = new Map<Rank, Card>();
    for (const card of hand) {
      if (!card.joker && card.suit === suit && !byRank.has(card.rank)) {
        byRank.set(card.rank, card);
      }
    }
    if (byRank.size !== 13) continue;
    const ordered: Card[] = [];
    for (let r = 1; r <= 13; r++) ordered.push(byRank.get(r as Rank)!);
    if (
      validateStraight(ordered, 1, {
        wrap: false,
        allowJoker: false,
        anySuit: false,
        exactLength: 13,
      }).valid
    ) {
      return [{ cards: ordered, start: 1 }];
    }
  }
  return [];
}

export function findGoDownCombos(view: PlayerView): NewCombo[] | null {
  const objective = getObjective(view.config.preset, view.roundIndex);
  const hand = view.hand;
  if (objective.kind === 'dirtyStraight') {
    const found = findDirtyStraight(hand, view.config.wrap)[0];
    if (!found) return null;
    return [{ kind: 'straight', start: found.start, cardIds: found.cards.map((c) => c.id) }];
  }
  if (objective.kind === 'royalStraight') {
    const found = findRoyalStraight(hand)[0];
    if (!found) return null;
    return [{ kind: 'straight', start: found.start, cardIds: found.cards.map((c) => c.id) }];
  }
  const neededCards = objective.sets * 3 + objective.straights * 4;
  if (hand.length < neededCards) return null;
  const sets = setCandidates(hand);
  const straights = straight4Candidates(hand, view.config.wrap);
  const chosen: NewCombo[] = [];
  const used = new Set<CardId>();
  const search = (setsLeft: number, straightsLeft: number): boolean => {
    if (setsLeft === 0 && straightsLeft === 0) return true;
    if (setsLeft > 0) {
      for (const cards of sets) {
        if (cards.some((c) => used.has(c.id))) continue;
        for (const c of cards) used.add(c.id);
        chosen.push({ kind: 'set', cardIds: cards.map((c) => c.id) });
        if (search(setsLeft - 1, straightsLeft)) return true;
        chosen.pop();
        for (const c of cards) used.delete(c.id);
      }
      return false;
    }
    for (const cand of straights) {
      if (cand.cards.some((c) => used.has(c.id))) continue;
      for (const c of cand.cards) used.add(c.id);
      chosen.push({
        kind: 'straight',
        cardIds: cand.cards.map((c) => c.id),
        start: cand.start,
      });
      if (search(0, straightsLeft - 1)) return true;
      chosen.pop();
      for (const c of cand.cards) used.delete(c.id);
    }
    return false;
  };
  return search(objective.sets, objective.straights) ? chosen : null;
}

export function addEndsForCard(
  combo: Combination,
  card: Card,
  wrap: boolean,
): ('low' | 'high')[] {
  if (combo.kind === 'set') {
    return validateSet([...combo.cards, card]).valid ? ['low'] : [];
  }
  const opts = { wrap, anySuit: combo.suit === null };
  const ends: ('low' | 'high')[] = [];
  if (validateStraight([card, ...combo.cards], rankAt(combo.start, -1), opts).valid) {
    ends.push('low');
  }
  if (validateStraight([...combo.cards, card], combo.start, opts).valid) {
    ends.push('high');
  }
  return ends;
}

export function canReplaceJoker(combo: Combination, card: Card): boolean {
  if (combo.kind !== 'straight' || card.joker) return false;
  const jokerIndex = combo.cards.findIndex((c) => c.joker);
  if (jokerIndex === -1) return false;
  if (card.rank !== rankAt(combo.start, jokerIndex)) return false;
  return combo.suit === null || card.suit === combo.suit;
}

/** Legal meld, addCards and replaceJoker actions from the view and hand. */
export function generateTableActions(view: PlayerView): Action[] {
  const hand = view.hand;
  const actions: Action[] = [];
  const seen = new Set<string>();
  const add = (action: Action) => {
    const key = JSON.stringify(action);
    if (seen.has(key)) return;
    seen.add(key);
    actions.push(action);
  };

  for (const cards of setCandidates(hand)) {
    add({
      type: 'meld',
      combo: { kind: 'set', cardIds: cards.map((c) => c.id) },
    });
  }
  for (const cand of straight4Candidates(hand, view.config.wrap)) {
    add({
      type: 'meld',
      combo: {
        kind: 'straight',
        cardIds: cand.cards.map((c) => c.id),
        start: cand.start,
      },
    });
  }

  for (const combo of view.table) {
    for (const card of hand) {
      for (const end of addEndsForCard(combo, card, view.config.wrap)) {
        add({
          type: 'addCards',
          comboId: combo.id,
          cardIds: [card.id],
          end,
        });
      }
      if (canReplaceJoker(combo, card)) {
        add({
          type: 'replaceJoker',
          comboId: combo.id,
          cardId: card.id,
          end: 'low',
        });
      }
    }
  }
  return actions;
}
