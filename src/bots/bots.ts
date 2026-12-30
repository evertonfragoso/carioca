import { cardPoints, getObjective, rankAt } from '../engine/index.js';
import type {
  Action,
  BotLevel,
  BotStrategy,
  Card,
  CardId,
  GameEvent,
  Objective,
  PlayerId,
  PlayerView,
  Rank,
  Rng,
  Suit,
} from '../shared/index.js';
import {
  addEndsForCard,
  canReplaceJoker,
  findGoDownCombos,
  generateTableActions,
  isDown,
  legalDiscardCards,
  legalDrawActions,
  setCandidates,
  straight4Candidates,
  wentDownThisTurn,
} from './moves.js';

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

function pick<T>(rng: Rng, items: readonly T[]): T {
  const i = Math.min(items.length - 1, Math.floor(rng.next() * items.length));
  return items[i];
}

function withHand(view: PlayerView, hand: Card[]): PlayerView {
  return { ...view, hand };
}

function validStart(start: Rank, wrap: boolean, length: number): boolean {
  if (wrap) return true;
  for (let i = 1; i < length - 1; i++) {
    if (rankAt(start, i) === 1) return false;
  }
  return true;
}

interface KeepContext {
  down: boolean;
  reservedSetIds: Set<CardId>;
  reservedStraightIds: Set<CardId>;
  pairRanks: Set<Rank>;
  remainingSets: number;
  remainingStraights: number;
}

function buildKeepContext(
  hand: readonly Card[],
  view: PlayerView,
  objective: Objective,
): KeepContext {
  const context: KeepContext = {
    down: isDown(view),
    reservedSetIds: new Set(),
    reservedStraightIds: new Set(),
    pairRanks: new Set(),
    remainingSets: 0,
    remainingStraights: 0,
  };
  if (context.down || objective.kind !== 'combos') return context;

  let reservedSets = 0;
  for (const cards of setCandidates(hand)) {
    if (reservedSets >= objective.sets) break;
    if (cards.some((card) => context.reservedSetIds.has(card.id))) continue;
    for (const card of cards) context.reservedSetIds.add(card.id);
    reservedSets++;
  }
  let reservedStraights = 0;
  for (const candidate of straight4Candidates(hand, view.config.wrap)) {
    if (reservedStraights >= objective.straights) break;
    if (candidate.cards.some((card) => context.reservedStraightIds.has(card.id))) continue;
    for (const card of candidate.cards) context.reservedStraightIds.add(card.id);
    reservedStraights++;
  }

  context.remainingSets = Math.max(0, objective.sets - reservedSets);
  context.remainingStraights = Math.max(0, objective.straights - reservedStraights);
  if (context.remainingSets > 0) {
    const counts = new Map<Rank, number>();
    for (const card of hand) {
      if (!card.joker) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
    }
    for (const [rank, count] of counts) {
      if (context.pairRanks.size >= context.remainingSets) break;
      if (count === 2) context.pairRanks.add(rank);
    }
  }
  return context;
}

function comboKeepValue(
  card: Card,
  hand: readonly Card[],
  context: KeepContext,
  wrap: boolean,
): number {
  let score = 0;
  if (context.reservedSetIds.has(card.id)) {
    score += card.joker ? 25 : 30;
  } else if (context.remainingSets > 0 && !card.joker) {
    const count = hand.filter((c) => !c.joker && c.rank === card.rank).length;
    if (count === 2 && context.pairRanks.has(card.rank)) score += 12;
  }
  if (context.reservedStraightIds.has(card.id)) {
    score += card.joker ? 25 : 40;
  } else if (context.remainingStraights > 0 && !card.joker) {
    let best = 0;
    const hasJoker = hand.some((c) => c.joker);
    for (let s = 1; s <= 13; s++) {
      const start = s as Rank;
      if (!validStart(start, wrap, 4)) continue;
      const ranks = [0, 1, 2, 3].map((i) => rankAt(start, i));
      if (!ranks.includes(card.rank)) continue;
      let present = 0;
      for (const rank of ranks) {
        if (hand.some((c) => !c.joker && c.suit === card.suit && c.rank === rank)) present++;
      }
      const value =
        present >= 4 ? 0 : present === 3 ? (hasJoker ? 35 : 25) : present === 2 ? 8 : 0;
      if (value > best) best = value;
    }
    score += best;
  }
  if (card.joker) score = Math.max(score, 25);
  return score;
}

function bestRoyalSuit(hand: readonly Card[]): Suit {
  let best = SUITS[0];
  let bestCount = -1;
  for (const suit of SUITS) {
    const ranks = new Set<Rank>();
    for (const card of hand) {
      if (!card.joker && card.suit === suit) ranks.add(card.rank);
    }
    if (ranks.size > bestCount) {
      bestCount = ranks.size;
      best = suit;
    }
  }
  return best;
}

function keepValue(
  card: Card,
  hand: readonly Card[],
  view: PlayerView,
  objective: Objective,
  context: KeepContext,
): number {
  if (context.down) {
    let value = 0;
    for (const combo of view.table) {
      if (addEndsForCard(combo, card, view.config.wrap).length > 0) value += 50;
      if (canReplaceJoker(combo, card)) value += 40;
    }
    return value;
  }
  if (objective.kind === 'dirtyStraight') {
    if (card.joker) {
      return hand.filter((c) => c.joker).length === 1 ? 30 : 5;
    }
    const sameRank = hand.filter((c) => !c.joker && c.rank === card.rank).length;
    return 20 / sameRank;
  }
  if (objective.kind === 'royalStraight') {
    if (card.joker) return 0;
    if (card.suit !== bestRoyalSuit(hand)) return 0;
    const same = hand.filter(
      (c) => !c.joker && c.suit === card.suit && c.rank === card.rank,
    ).length;
    return 20 / same;
  }
  return comboKeepValue(card, hand, context, view.config.wrap);
}

function compareKeep(
  a: { card: Card; keep: number },
  b: { card: Card; keep: number },
): number {
  if (a.keep !== b.keep) return a.keep - b.keep;
  return cardPoints(b.card) - cardPoints(a.card);
}

function shouldTakeDiscard(view: PlayerView): boolean {
  const top = view.discardTop;
  if (!top) return false;
  if (top.joker && view.turn.number !== 0) return false;
  const objective = getObjective(view.config.preset, view.roundIndex);
  const augmented = withHand(view, [...view.hand, top]);
  if (!isDown(view) && findGoDownCombos(augmented)) return true;
  if (isDown(view)) {
    const actions = generateTableActions(augmented);
    if (actions.some((a) => actionUsesCard(a, top.id))) return true;
  }
  const context = buildKeepContext(augmented.hand, augmented, objective);
  const topKeep = keepValue(top, augmented.hand, augmented, objective, context);
  let minKeep = Infinity;
  for (const card of view.hand) {
    const keep = keepValue(card, augmented.hand, augmented, objective, context);
    if (keep < minKeep) minKeep = keep;
  }
  return topKeep > minKeep;
}

function actionUsesCard(action: Action, cardId: string): boolean {
  if (action.type === 'addCards') return action.cardIds.includes(cardId);
  if (action.type === 'replaceJoker') return action.cardId === cardId;
  return false;
}

function chooseDiscardByKeep(
  view: PlayerView,
  randomAmongWorst: boolean,
  rng: Rng,
): Card {
  const cards = legalDiscardCards(view);
  const objective = getObjective(view.config.preset, view.roundIndex);
  const context = buildKeepContext(view.hand, view, objective);
  const scored = cards.map((card) => ({
    card,
    keep: keepValue(card, view.hand, view, objective, context),
  }));
  scored.sort(compareKeep);
  if (randomAmongWorst) {
    const worst = scored[0].keep;
    return pick(
      rng,
      scored.filter((s) => s.keep === worst).map((s) => s.card),
    );
  }
  return scored[0].card;
}

function actionCardCount(action: Action): number {
  if (action.type === 'addCards') return action.cardIds.length;
  if (action.type === 'replaceJoker') return 1;
  return 0;
}

function chooseTableAction(actions: Action[]): Action {
  return actions.slice().sort((a, b) => actionCardCount(b) - actionCardCount(a))[0];
}

interface PublicHistory {
  discardStack: Card[];
  pickups: Map<PlayerId, Card[]>;
  discards: Map<PlayerId, Card[]>;
  comboOwners: Map<string, PlayerId>;
}

function analyzeEvents(events: readonly GameEvent[]): PublicHistory {
  const history: PublicHistory = {
    discardStack: [],
    pickups: new Map(),
    discards: new Map(),
    comboOwners: new Map(),
  };
  const addTo = <T>(map: Map<PlayerId, T[]>, playerId: PlayerId, value: T) => {
    const list = map.get(playerId) ?? [];
    list.push(value);
    map.set(playerId, list);
  };
  for (const event of events) {
    if (event.type === 'discarded') {
      history.discardStack.push(event.card);
      addTo(history.discards, event.playerId, event.card);
    } else if (event.type === 'drew' && event.source === 'discard') {
      const card = history.discardStack.pop();
      if (card) addTo(history.pickups, event.playerId, card);
    } else if (event.type === 'tableChanged') {
      for (const id of event.comboIds) {
        if (!history.comboOwners.has(id)) history.comboOwners.set(id, event.playerId);
      }
    } else if (event.type === 'reshuffled') {
      history.discardStack =
        history.discardStack.length > 0
          ? [history.discardStack[history.discardStack.length - 1]]
          : [];
    } else if (event.type === 'redealt') {
      history.discardStack = [];
      history.pickups.clear();
      history.discards.clear();
      history.comboOwners.clear();
    }
  }
  return history;
}

function cyclicDistance(a: Rank, b: Rank, wrap: boolean): number {
  const diff = Math.abs(a - b);
  return wrap ? Math.min(diff, 13 - diff) : diff;
}

function cardDanger(
  card: Card,
  view: PlayerView,
  history: PublicHistory,
): number {
  if (card.joker) return 0;
  const youIndex = view.players.findIndex((p) => p.id === view.you);
  const nextId = view.players[(youIndex + 1) % view.players.length]?.id;
  let danger = 0;
  for (const player of view.players) {
    if (player.id === view.you) continue;
    const weight = player.id === nextId ? 2 : 1;
    for (const combo of view.table) {
      if (history.comboOwners.get(combo.id) !== player.id) continue;
      if (addEndsForCard(combo, card, view.config.wrap).length > 0) danger += 4 * weight;
      if (canReplaceJoker(combo, card)) danger += 4 * weight;
    }
    for (const picked of history.pickups.get(player.id) ?? []) {
      if (picked.joker) continue;
      if (picked.rank === card.rank) danger += 2 * weight;
      if (
        picked.suit === card.suit &&
        cyclicDistance(picked.rank, card.rank, view.config.wrap) <= 3
      ) {
        danger += weight;
      }
    }
    if (
      (history.discards.get(player.id) ?? []).some(
        (d) => !d.joker && d.rank === card.rank,
      )
    ) {
      danger -= weight;
    }
  }
  return Math.max(0, danger);
}

function chooseDiscardHard(view: PlayerView, events: readonly GameEvent[]): Card {
  const cards = legalDiscardCards(view);
  const objective = getObjective(view.config.preset, view.roundIndex);
  const history = analyzeEvents(events);
  const context = buildKeepContext(view.hand, view, objective);
  const scored = cards.map((card) => ({
    card,
    keep: keepValue(card, view.hand, view, objective, context),
    danger: cardDanger(card, view, history),
  }));
  scored.sort((a, b) => a.keep - b.keep || a.danger - b.danger || compareKeep(a, b));
  return scored[0].card;
}

export class EasyBot implements BotStrategy {
  constructor(private readonly rng: Rng) {}

  choose(view: PlayerView, events: readonly GameEvent[]): Action {
    if (view.turn.phase === 'draw') return pick(this.rng, legalDrawActions(view));
    const selfDown = isDown(view);
    if (!selfDown) {
      const combos = findGoDownCombos(view);
      if (combos) return { type: 'goDown', combos };
    }
    if (selfDown && !wentDownThisTurn(view, events)) {
      const actions = generateTableActions(view);
      if (actions.length > 0) return pick(this.rng, actions);
    }
    const card = chooseDiscardByKeep(view, true, this.rng);
    return { type: 'discard', cardId: card.id };
  }
}

export class MediumBot implements BotStrategy {
  constructor(protected readonly rng: Rng) {}

  protected draw(view: PlayerView): Action {
    return shouldTakeDiscard(view)
      ? { type: 'draw', source: 'discard' }
      : { type: 'draw', source: 'pile' };
  }

  protected discard(view: PlayerView, _events: readonly GameEvent[]): Card {
    return chooseDiscardByKeep(view, false, this.rng);
  }

  choose(view: PlayerView, events: readonly GameEvent[]): Action {
    if (view.turn.phase === 'draw') return this.draw(view);
    const selfDown = isDown(view);
    if (!selfDown) {
      const combos = findGoDownCombos(view);
      if (combos) return { type: 'goDown', combos };
    }
    if (selfDown && !wentDownThisTurn(view, events)) {
      const actions = generateTableActions(view);
      if (actions.length > 0) return chooseTableAction(actions);
    }
    return { type: 'discard', cardId: this.discard(view, events).id };
  }
}

export class HardBot extends MediumBot {
  protected override discard(view: PlayerView, events: readonly GameEvent[]): Card {
    return chooseDiscardHard(view, events);
  }
}

export function createBot(level: BotLevel, rng: Rng): BotStrategy {
  if (level === 'easy') return new EasyBot(rng);
  if (level === 'medium') return new MediumBot(rng);
  return new HardBot(rng);
}
