import type { Card, Rank, Suit } from '../shared/index.js';

export function rankAt(start: Rank, index: number): Rank {
  return ((((start - 1 + index) % 13) + 13) % 13 + 1) as Rank;
}

export function validateSet(
  cards: readonly Card[],
): { valid: true; rank: Rank } | { valid: false } {
  if (cards.length < 3) return { valid: false };
  let jokers = 0;
  let rank: Rank | null = null;
  for (const card of cards) {
    if (card.joker) {
      jokers++;
      if (jokers > 1) return { valid: false };
      continue;
    }
    if (rank === null) {
      rank = card.rank;
    } else if (card.rank !== rank) {
      return { valid: false };
    }
  }
  if (rank === null) return { valid: false };
  return { valid: true, rank };
}

export interface StraightOptions {
  wrap: boolean;
  allowJoker?: boolean;
  anySuit?: boolean;
  minLength?: number;
  exactLength?: number;
}

export function validateStraight(
  cards: readonly Card[],
  start: Rank,
  options: StraightOptions,
): { valid: true; suit: Suit | null } | { valid: false } {
  const minLength = options.minLength ?? 4;
  if (cards.length < minLength) return { valid: false };
  if (options.exactLength !== undefined && cards.length !== options.exactLength) {
    return { valid: false };
  }

  // Without wrap, Ace cannot appear strictly inside a straight (no K-A-2).
  if (!options.wrap) {
    for (let i = 1; i < cards.length - 1; i++) {
      if (rankAt(start, i) === 1) return { valid: false };
    }
  }

  const maxJokers = options.allowJoker === false ? 0 : 1;
  let jokers = 0;
  let suit: Suit | null = null;

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (card.joker) {
      jokers++;
      if (jokers > maxJokers) return { valid: false };
      continue;
    }
    if (card.rank !== rankAt(start, i)) return { valid: false };
    if (!options.anySuit) {
      if (suit === null) {
        suit = card.suit;
      } else if (card.suit !== suit) {
        return { valid: false };
      }
    }
  }

  if (!options.anySuit && suit === null) return { valid: false };
  return { valid: true, suit: options.anySuit ? null : suit };
}
