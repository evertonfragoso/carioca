import type { Card } from '../shared/types.js';
import { esCL } from './i18n/es-CL.js';

export function CardFace({ card }: { card: Card }) {
  if (card.joker) {
    return (
      <span className="card-face card-joker" aria-hidden="true">
        <span className="card-joker-star">{esCL.cards.jokerShort}</span>
        <span className="card-joker-label">{esCL.cards.joker}</span>
      </span>
    );
  }

  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  const symbol = esCL.cards.suitSymbols[card.suit];
  return (
    <span className={`card-face ${red ? 'card-red' : 'card-black'}`} aria-hidden="true">
      <span className="card-corner">
        <span className="card-rank">{esCL.cards.rankShort[card.rank]}</span>
        <span className="card-suit-small">{symbol}</span>
      </span>
      <span className="card-suit-large">{symbol}</span>
    </span>
  );
}

export function CardBack() {
  return (
    <span className="card-face card-back" aria-hidden="true">
      <span className="card-back-pattern">✿</span>
    </span>
  );
}
