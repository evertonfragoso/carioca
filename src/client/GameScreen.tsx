import type { PlayerView } from '../shared/types.js';
import { esCL } from './i18n/es-CL.js';

interface GameScreenProps {
  view: PlayerView;
}

export function GameScreen({ view }: GameScreenProps) {
  return (
    <main className="screens">
      <section className="panel">
        <h2>{esCL.game.title}</h2>
        <p>{esCL.game.round(view.roundIndex + 1)}</p>
        <p>{esCL.game.placeholder}</p>
      </section>
    </main>
  );
}
