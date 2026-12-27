import type { Card, Rank, Rng, Suit } from '../shared/index.js';

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS: readonly Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

const NUMBER_OF_DECKS: number = 2;
const NUMBER_OF_JOKERS: number = 4;

/** Create the standard Carioca 108-card deck: two 52-card decks plus 4 jokers. */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  for (let deck = 0; deck < NUMBER_OF_DECKS; deck++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({ id: `d${deck}-${suit}-${rank}`, joker: false, rank, suit });
      }
    }
  }
  for (let j = 0; j < NUMBER_OF_JOKERS; j++) {
    cards.push({ id: `joker-${j}`, joker: true });
  }
  return cards;
}

/** Return a Fisher-Yates shuffled copy of `cards` using the injected RNG. */
export function shuffle<T>(cards: readonly T[], rng: Rng): T[] {
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** Points for a single card left in hand at round end (RULES 5.5). */
export function cardPoints(card: Card): number {
  if (card.joker) return 50;
  if (card.rank === 1) return 20;
  if (card.rank >= 10) return 10;
  return 5;
}

export function scoreHand(hand: readonly Card[]): number {
  let total = 0;
  for (const card of hand) total += cardPoints(card);
  return total;
}
