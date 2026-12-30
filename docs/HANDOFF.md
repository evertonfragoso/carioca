# HANDOFF

## Task
Prompt 24: joker choice per combination (D-051).

## Status
Completed locally. Not committed, pushed, or deployed.

## Outcome
- Fixed `buildGoDownCombos` in `src/client/game.ts` so the joker end is chosen
  per straight instead of being applied to every straight. Choices are keyed by
  each straight's card set; straights without a chosen end keep a valid placement
  (including a joker in the middle).
- Added `straightCardKey`, `JokerEnd`, and `JokerEndChoices` helpers/exports.
- Going down now asks for the joker end only for each ambiguous straight, one at
  a time. The prompt shows that straight's cards. Other straights keep their
  current joker placement.
- Cancel closes the prompt, sends nothing, and keeps the card selection.
- Added Chilean Spanish text (`jokerStraightPrompt`, `straightCards`) in
  `es-CL.ts` and styling for the prompt cards.
- Added regression coverage for the fast round 8 hand with both club joker ends,
  two ambiguous straights with different choices, cancel behavior, and displayed
  straight cards.

## Files changed
- `src/client/game.ts`
- `src/client/GameScreen.tsx`
- `src/client/i18n/es-CL.ts`
- `src/client/styles.css`
- `tests/src/client/game.test.ts`
- `tests/e2e/shell.spec.ts`
- `docs/HANDOFF.md`

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (9 files, 114 tests) |
| Build | `npm run build` | Pass |
| Browser tests | `npm run test:e2e` | Pass (13 tests, 35.1s) |

## Contract status
No server or contract changes. Implementation matches D-051 and RULES 3.5.

## Remaining work / recommended next step
- Owner review, Graphify update, and commit.
- Production deployment and O-010/O-012 remain as listed in prior handoffs.

Suggested commit message: `fix(client): choose joker end per straight when going down`
