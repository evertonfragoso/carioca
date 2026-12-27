import type {
  Action,
  Card,
  CardId,
  Combination,
  ErrorCode,
  GameConfig,
  GameEvent,
  GameState,
  NewCombo,
  PlayerId,
  PlayerState,
  PlayerView,
  Rank,
  Result,
  Rng,
} from '../shared/index.js';
import { rankAt, validateSet, validateStraight } from './combinations.js';
import { createDeck, scoreHand, shuffle } from './deck.js';
import { getObjective, getRounds } from './rounds.js';

const DEAL_COUNT = 12;

function err(error: ErrorCode): Result {
  return { ok: false, error };
}

function cloneCards(cards: readonly Card[]): Card[] {
  return cards.map((c) => ({ ...c }));
}

function cloneCombo(combo: Combination): Combination {
  return { ...combo, cards: cloneCards(combo.cards) };
}

function cloneState(state: GameState): GameState {
  return {
    config: { ...state.config },
    status: state.status,
    roundIndex: state.roundIndex,
    players: state.players.map((p) => ({
      ...p,
      hand: cloneCards(p.hand),
    })),
    starter: state.starter,
    turn: { ...state.turn },
    drawPile: cloneCards(state.drawPile),
    discardPile: cloneCards(state.discardPile),
    blockedCardIds: state.blockedCardIds.slice(),
    table: state.table.map(cloneCombo),
    version: state.version,
  };
}

function takeCardsFromHand(
  hand: Card[],
  cardIds: readonly CardId[],
): { cards: Card[]; remaining: Card[] } | null {
  const seen = new Set<CardId>();
  const byId = new Map<CardId, Card>();
  for (const c of hand) byId.set(c.id, c);

  const cards: Card[] = [];
  for (const id of cardIds) {
    if (seen.has(id)) return null;
    seen.add(id);
    const card = byId.get(id);
    if (!card) return null;
    cards.push(card);
  }
  const remaining = hand.filter((c) => !seen.has(c.id));
  return { cards, remaining };
}

function comboId(state: GameState): string {
  return `r${state.roundIndex}-c${state.table.length}`;
}

function isValidRank(rank: unknown): rank is Rank {
  return typeof rank === 'number' && Number.isInteger(rank) && rank >= 1 && rank <= 13;
}

function isValidEnd(end: unknown): end is 'low' | 'high' {
  return end === 'low' || end === 'high';
}

export class GameEngine {
  constructor(private readonly rng: Rng) {}

  create(config: GameConfig, playerIds: PlayerId[]): GameState {
    if (playerIds.length < 2 || playerIds.length > 4) {
      throw new RangeError('Carioca requires 2 to 4 players');
    }
    const starter = 1 % playerIds.length; // seat 1 (left of host) starts round 1
    const players: PlayerState[] = playerIds.map((id) => ({
      id,
      hand: [],
      wentDownOnTurn: null,
      score: 0,
    }));
    const base: GameState = {
      config: { ...config },
      status: 'playing',
      roundIndex: 0,
      players,
      starter,
      turn: { seat: starter, number: 0, phase: 'draw', takenCardId: null, drawnCardId: null },
      drawPile: [],
      discardPile: [],
      blockedCardIds: [],
      table: [],
      version: 0,
    };
    return this.dealRound(base);
  }

  private dealRound(state: GameState): GameState {
    const next = cloneState(state);
    const deck = shuffle(createDeck(), this.rng);
    for (const p of next.players) {
      p.hand = deck.splice(0, DEAL_COUNT);
      p.wentDownOnTurn = null;
    }
    const firstDiscard = deck.pop()!;
    next.discardPile = [firstDiscard];
    next.drawPile = deck;
    next.blockedCardIds = [];
    next.table = [];
    next.status = 'playing';
    next.turn = { seat: next.starter, number: 0, phase: 'draw', takenCardId: null, drawnCardId: null };
    return next;
  }

  private endRound(
    state: GameState,
    winnerId: PlayerId,
    events: GameEvent[],
  ): GameState {
    const points: Record<PlayerId, number> = {};
    for (const p of state.players) {
      const pts = p.id === winnerId ? 0 : scoreHand(p.hand);
      points[p.id] = pts;
      p.score += pts;
    }
    events.push({ type: 'roundOver', winnerId, points });

    const totalRounds = getRounds(state.config.preset).length;
    if (state.roundIndex + 1 >= totalRounds) {
      state.status = 'gameOver';
      let minScore = Infinity;
      for (const p of state.players) {
        if (p.score < minScore) minScore = p.score;
      }
      const winnerIds = state.players.filter((p) => p.score === minScore).map((p) => p.id);
      events.push({ type: 'gameOver', winnerIds });
    } else {
      state.status = 'roundOver';
    }
    return state;
  }

  private advanceTurn(state: GameState): void {
    state.turn = {
      seat: (state.turn.seat + 1) % state.players.length,
      number: state.turn.number + 1,
      phase: 'draw',
      takenCardId: null,
      drawnCardId: null,
    };
  }

  private drawFromPile(
    state: GameState,
    player: PlayerState,
    events: GameEvent[],
  ): { redealt: false; card: Card } | { redealt: true; state: GameState } {
    if (state.drawPile.length === 0) {
      if (state.discardPile.length <= 1) {
        events.push({ type: 'redealt' });
        const redealt = this.dealRound(state);
        redealt.version = state.version + 1;
        return { redealt: true, state: redealt };
      }
      const top = state.discardPile.pop()!;
      state.drawPile = shuffle(state.discardPile, this.rng);
      state.discardPile = [top];
      state.blockedCardIds = [];
      events.push({ type: 'reshuffled' });
    }
    const card = state.drawPile.pop()!;
    player.hand.push(card);
    return { redealt: false, card };
  }

  apply(state: GameState, playerId: PlayerId, action: Action): Result {
    if (state.status !== 'playing') return err('roundNotActive');

    const seat = state.players.findIndex((p) => p.id === playerId);
    if (seat === -1 || seat !== state.turn.seat) return err('notYourTurn');

    const next = cloneState(state);
    const player = next.players[seat];
    const events: GameEvent[] = [];

    // Actions come from clients: reject bad shapes instead of throwing.
    if (!action) return err('invalidAction');

    switch (action.type) {
      case 'draw': {
        if (next.turn.phase !== 'draw') return err('wrongPhase');
        if (action.source !== 'pile' && action.source !== 'discard') {
          return err('invalidAction');
        }
        if (action.source === 'pile') {
          const res = this.drawFromPile(next, player, events);
          if (res.redealt) {
            return { ok: true, state: res.state, events };
          }
          next.turn.phase = 'play';
          next.turn.takenCardId = null;
          next.turn.drawnCardId = res.card.id;
          events.push({ type: 'drew', playerId, source: 'pile' });
        } else {
          if (next.discardPile.length === 0) return err('wrongPhase');
          const top = next.discardPile[next.discardPile.length - 1];
          const isOpeningDiscard = next.turn.number === 0 && next.discardPile.length === 1;
          if ((top.joker && !isOpeningDiscard) || next.blockedCardIds.includes(top.id)) {
            return err('cardBlocked');
          }
          next.discardPile.pop();
          player.hand.push(top);
          next.turn.phase = 'play';
          next.turn.takenCardId = top.id;
          next.turn.drawnCardId = null;
          events.push({ type: 'drew', playerId, source: 'discard' });
        }
        next.version++;
        return { ok: true, state: next, events };
      }

      case 'goDown': {
        if (next.turn.phase !== 'play') return err('wrongPhase');
        if (player.wentDownOnTurn !== null) return err('alreadyDown');

        if (!Array.isArray(action.combos) || !action.combos.every(Boolean)) {
          return err('invalidAction');
        }

        const objective = getObjective(next.config.preset, next.roundIndex);
        if (objective.kind === 'dirtyStraight' || objective.kind === 'royalStraight') {
          if (action.combos.length !== 1 || action.combos[0].kind !== 'straight') {
            return err('objectiveNotMet');
          }
          const c = action.combos[0];
          if (!Array.isArray(c.cardIds) || !isValidRank(c.start)) {
            return err('invalidAction');
          }
          const taken = takeCardsFromHand(player.hand, c.cardIds);
          if (!taken) return err('cardNotInHand');
          const valid = validateStraight(taken.cards, c.start, {
            wrap: next.config.wrap,
            allowJoker: objective.kind === 'dirtyStraight',
            anySuit: objective.kind === 'dirtyStraight',
            exactLength: 13,
          });
          if (!valid.valid) return err('invalidCombination');
          const id = comboId(next);
          next.table.push({
            id,
            kind: 'straight',
            suit: valid.suit,
            start: c.start,
            cards: taken.cards,
          });
          player.hand = taken.remaining;
          player.wentDownOnTurn = next.turn.number;
          events.push({ type: 'tableChanged', playerId, comboIds: [id] });
          this.endRound(next, playerId, events);
          next.version++;
          return { ok: true, state: next, events };
        }

        // Normal combos objective: exact counts, 3-card sets and 4-card straights.
        let sets = 0;
        let straights = 0;
        for (const c of action.combos) {
          if (!Array.isArray(c.cardIds)) return err('invalidAction');
          if (c.kind === 'set') sets++;
          else if (c.kind === 'straight') {
            if (!isValidRank(c.start)) return err('invalidAction');
            straights++;
          } else {
            return err('invalidAction');
          }
        }
        if (sets !== objective.sets || straights !== objective.straights) {
          return err('objectiveNotMet');
        }

        const allIds: CardId[] = [];
        for (const c of action.combos) allIds.push(...c.cardIds);
        const takenAll = takeCardsFromHand(player.hand, allIds);
        if (!takenAll) return err('cardNotInHand');

        const byId = new Map<CardId, Card>();
        for (const card of takenAll.cards) byId.set(card.id, card);

        const newCombos: Combination[] = [];
        const comboIds: string[] = [];
        for (let i = 0; i < action.combos.length; i++) {
          const c: NewCombo = action.combos[i];
          const cards = c.cardIds.map((id) => byId.get(id)!);
          const id = `r${next.roundIndex}-c${next.table.length + i}`;
          if (c.kind === 'set') {
            if (cards.length !== 3) return err('invalidCombination');
            const res = validateSet(cards);
            if (!res.valid) return err('invalidCombination');
            newCombos.push({ id, kind: 'set', rank: res.rank, cards });
          } else {
            if (cards.length !== 4) return err('invalidCombination');
            const res = validateStraight(cards, c.start, { wrap: next.config.wrap });
            if (!res.valid) return err('invalidCombination');
            newCombos.push({ id, kind: 'straight', suit: res.suit, start: c.start, cards });
          }
          comboIds.push(id);
        }

        next.table.push(...newCombos);
        player.hand = takenAll.remaining;
        player.wentDownOnTurn = next.turn.number;
        events.push({ type: 'tableChanged', playerId, comboIds });
        if (player.hand.length === 0) {
          this.endRound(next, playerId, events);
        }
        next.version++;
        return { ok: true, state: next, events };
      }

      case 'meld': {
        if (next.turn.phase !== 'play') return err('wrongPhase');
        if (player.wentDownOnTurn === null) return err('notDown');
        if (player.wentDownOnTurn === next.turn.number) return err('tooSoonAfterGoingDown');

        const c = action.combo;
        if (!c || !Array.isArray(c.cardIds)) return err('invalidAction');
        if (c.kind !== 'set' && c.kind !== 'straight') return err('invalidAction');
        if (c.kind === 'straight' && !isValidRank(c.start)) return err('invalidAction');
        const taken = takeCardsFromHand(player.hand, c.cardIds);
        if (!taken) return err('cardNotInHand');

        const id = comboId(next);
        if (c.kind === 'set') {
          const res = validateSet(taken.cards);
          if (!res.valid) return err('invalidCombination');
          next.table.push({ id, kind: 'set', rank: res.rank, cards: taken.cards });
        } else {
          const res = validateStraight(taken.cards, c.start, { wrap: next.config.wrap });
          if (!res.valid) return err('invalidCombination');
          next.table.push({ id, kind: 'straight', suit: res.suit, start: c.start, cards: taken.cards });
        }
        player.hand = taken.remaining;
        events.push({ type: 'tableChanged', playerId, comboIds: [id] });
        if (player.hand.length === 0) {
          this.endRound(next, playerId, events);
        }
        next.version++;
        return { ok: true, state: next, events };
      }

      case 'addCards': {
        if (next.turn.phase !== 'play') return err('wrongPhase');
        if (player.wentDownOnTurn === null) return err('notDown');
        if (player.wentDownOnTurn === next.turn.number) return err('tooSoonAfterGoingDown');
        if (!Array.isArray(action.cardIds)) return err('invalidAction');
        if (!isValidEnd(action.end)) return err('invalidAction');
        if (action.cardIds.length === 0) return err('invalidCombination');

        const combo = next.table.find((c) => c.id === action.comboId);
        if (!combo) return err('unknownCombination');

        const taken = takeCardsFromHand(player.hand, action.cardIds);
        if (!taken) return err('cardNotInHand');

        if (combo.kind === 'set') {
          const combined = [...combo.cards, ...taken.cards];
          const res = validateSet(combined);
          if (!res.valid) return err('invalidCombination');
          combo.cards = combined;
        } else {
          const isLow = action.end === 'low';
          const combined = isLow
            ? [...taken.cards, ...combo.cards]
            : [...combo.cards, ...taken.cards];
          const newStart: Rank = isLow ? rankAt(combo.start, -taken.cards.length) : combo.start;
          const res = validateStraight(combined, newStart, {
            wrap: next.config.wrap,
            anySuit: combo.suit === null,
          });
          if (!res.valid) return err('invalidCombination');
          combo.cards = combined;
          combo.start = newStart;
        }

        player.hand = taken.remaining;
        events.push({ type: 'tableChanged', playerId, comboIds: [combo.id] });
        if (player.hand.length === 0) {
          this.endRound(next, playerId, events);
        }
        next.version++;
        return { ok: true, state: next, events };
      }

      case 'replaceJoker': {
        if (next.turn.phase !== 'play') return err('wrongPhase');
        if (player.wentDownOnTurn === null) return err('notDown');
        if (player.wentDownOnTurn === next.turn.number) return err('tooSoonAfterGoingDown');
        if (!isValidEnd(action.end)) return err('invalidAction');

        const combo = next.table.find((c) => c.id === action.comboId);
        if (!combo) return err('unknownCombination');
        if (combo.kind !== 'straight') return err('invalidCombination');

        const jokerIndex = combo.cards.findIndex((c) => c.joker);
        if (jokerIndex === -1) return err('invalidCombination');

        const taken = takeCardsFromHand(player.hand, [action.cardId]);
        if (!taken) return err('cardNotInHand');
        const replacement = taken.cards[0];
        if (replacement.joker) return err('invalidCombination');

        const expectedRank = rankAt(combo.start, jokerIndex);
        if (replacement.rank !== expectedRank) return err('invalidCombination');
        if (combo.suit !== null && replacement.suit !== combo.suit) {
          return err('invalidCombination');
        }

        const joker = combo.cards[jokerIndex];
        combo.cards[jokerIndex] = replacement;
        player.hand = taken.remaining;

        // Try placing the joker on the requested end; if no end is free, discard it blocked.
        const canLow =
          next.config.wrap ||
          !combo.cards.some((_, i) => i < combo.cards.length - 1 && rankAt(rankAt(combo.start, -1), i + 1) === 1);
        const canHigh =
          next.config.wrap ||
          !combo.cards.some((_, i) => i < combo.cards.length - 1 && rankAt(combo.start, i + 1) === 1);

        const tryLow = () => {
          const newStart = rankAt(combo.start, -1);
          const candidate = [joker, ...combo.cards];
          if (validateStraight(candidate, newStart, { wrap: next.config.wrap, anySuit: combo.suit === null }).valid) {
            combo.cards = candidate;
            combo.start = newStart;
            return true;
          }
          return false;
        };
        const tryHigh = () => {
          const candidate = [...combo.cards, joker];
          if (validateStraight(candidate, combo.start, { wrap: next.config.wrap, anySuit: combo.suit === null }).valid) {
            combo.cards = candidate;
            return true;
          }
          return false;
        };

        let placed = false;
        if (action.end === 'low') {
          placed = (canLow && tryLow()) || (canHigh && tryHigh());
        } else {
          placed = (canHigh && tryHigh()) || (canLow && tryLow());
        }

        if (!placed) {
          next.discardPile.push(joker);
          next.blockedCardIds.push(joker.id);
          events.push({ type: 'discarded', playerId, card: joker });
        }

        events.push({ type: 'tableChanged', playerId, comboIds: [combo.id] });
        if (player.hand.length === 0) {
          this.endRound(next, playerId, events);
        }
        next.version++;
        return { ok: true, state: next, events };
      }

      case 'discard': {
        if (next.turn.phase !== 'play') return err('wrongPhase');
        if (next.turn.takenCardId === action.cardId && player.hand.length > 1) {
          return err('cannotDiscardTakenCard');
        }
        const taken = takeCardsFromHand(player.hand, [action.cardId]);
        if (!taken) return err('cardNotInHand');
        const discarded = taken.cards[0];
        player.hand = taken.remaining;
        next.discardPile.push(discarded);
        events.push({ type: 'discarded', playerId, card: discarded });

        if (player.hand.length === 0) {
          this.endRound(next, playerId, events);
        } else {
          this.advanceTurn(next);
        }
        next.version++;
        return { ok: true, state: next, events };
      }

      default:
        return err('invalidAction');
    }
  }

  timeout(state: GameState): Result {
    if (state.status !== 'playing') return err('roundNotActive');

    const next = cloneState(state);
    const player = next.players[next.turn.seat];
    const playerId = player.id;
    const events: GameEvent[] = [];

    if (next.turn.phase === 'draw') {
      const res = this.drawFromPile(next, player, events);
      if (res.redealt) {
        return { ok: true, state: res.state, events };
      }
      events.push({ type: 'drew', playerId, source: 'pile' });
      // Discard the card just drawn from the pile (D-018).
      const drawn = res.card;
      player.hand = player.hand.filter((c) => c.id !== drawn.id);
      next.discardPile.push(drawn);
      events.push({ type: 'discarded', playerId, card: drawn });
      this.advanceTurn(next);
      next.version++;
      return { ok: true, state: next, events };
    }

    // Already in play phase.
    // D-018 / D-023: if the player drew from the pile and still holds that card, discard it.
    let chosen: Card | undefined;
    if (next.turn.drawnCardId !== null) {
      chosen = player.hand.find((c) => c.id === next.turn.drawnCardId);
    }
    if (!chosen) {
      // D-019 / D-023: discard one random other card (excluding takenCardId if present),
      // never a joker unless only jokers remain.
      const others =
        next.turn.takenCardId !== null
          ? player.hand.filter((c) => c.id !== next.turn.takenCardId)
          : player.hand;
      const candidates = others.length > 0 ? others : player.hand;
      const nonJokers = candidates.filter((c) => !c.joker);
      const pool = nonJokers.length > 0 ? nonJokers : candidates;
      const idx = Math.floor(this.rng.next() * pool.length);
      chosen = pool[idx];
    }

    player.hand = player.hand.filter((c) => c.id !== chosen.id);
    next.discardPile.push(chosen);
    events.push({ type: 'discarded', playerId, card: chosen });
    if (player.hand.length === 0) {
      this.endRound(next, playerId, events);
    } else {
      this.advanceTurn(next);
    }
    next.version++;
    return { ok: true, state: next, events };
  }

  nextRound(state: GameState): Result {
    if (state.status !== 'roundOver') return err('roundNotActive');
    const next = cloneState(state);
    next.roundIndex += 1;
    next.starter = (next.starter + 1) % next.players.length;
    const dealt = this.dealRound(next);
    dealt.version = state.version + 1;
    return { ok: true, state: dealt, events: [] };
  }

  view(state: GameState, playerId: PlayerId): PlayerView {
    const me = state.players.find((p) => p.id === playerId);
    const discardTop =
      state.discardPile.length > 0
        ? { ...state.discardPile[state.discardPile.length - 1] }
        : null;
    return {
      you: playerId,
      hand: me ? cloneCards(me.hand) : [],
      players: state.players.map((p) => ({
        id: p.id,
        handCount: p.hand.length,
        wentDown: p.wentDownOnTurn !== null,
        score: p.score,
      })),
      status: state.status,
      config: { ...state.config },
      roundIndex: state.roundIndex,
      turn: {
        playerId: state.players[state.turn.seat].id,
        number: state.turn.number,
        phase: state.turn.phase,
        takenCardId: state.turn.takenCardId,
      },
      discardTop,
      drawCount: state.drawPile.length,
      table: state.table.map(cloneCombo),
      version: state.version,
    };
  }
}
