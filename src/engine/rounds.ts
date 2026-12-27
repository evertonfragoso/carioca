import type { Objective, Preset } from '../shared/index.js';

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

const NORMAL_ROUNDS: readonly Objective[] = [
  ...FAST_ROUNDS,
  { kind: 'dirtyStraight' },
];

const LONG_ROUNDS: readonly Objective[] = [
  ...NORMAL_ROUNDS,
  { kind: 'royalStraight' },
];

export function getRounds(preset: Preset): readonly Objective[] {
  if (preset === 'fast') return FAST_ROUNDS;
  if (preset === 'normal') return NORMAL_ROUNDS;
  return LONG_ROUNDS;
}

export function getObjective(preset: Preset, roundIndex: number): Objective {
  const rounds = getRounds(preset);
  const obj = rounds[roundIndex];
  if (!obj) {
    throw new RangeError(`Invalid roundIndex ${roundIndex} for preset ${preset}`);
  }
  return obj;
}
