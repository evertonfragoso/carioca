# HANDOFF

## Task
Prompt 23: no new combinations after going down (D-050), and bot hoarding.

## Status
Completed locally. Not committed, pushed, or deployed.

## Outcome
- Removed the `meld` action from shared types, server validation, engine, bot move
  generation/helpers, and the client UI (`GameScreen`, `buildMeldCombo`, and its
  `es-CL` button/error text). `addCards` and `replaceJoker` remain.
- The engine returns `invalidAction` for a `meld` action; server validation also
  rejects it with `invalidAction`.
- Reproduced the bot stall before the fix: seeded `fast` games with 30 seeds per
  level stalled in round 6 for medium and hard bots with 2 and 4 players (2-player
  seeds 23 and 24; 4-player seed 9).
- Fixed medium/hard hoarding in `src/bots/bots.ts`: keep evaluation now reserves
  only the set/straight slots the current objective needs, ignores surplus
  completed combos and extra pairs, and after going down values only cards that can
  be added to the table or replace a joker (D-050).
- Added a seeded regression test covering 30 `fast` seeds for 2 and 4 players at
  every bot level; all finish as `gameOver`.

## Files changed
- `src/shared/types.ts`
- `src/server/validation.ts`
- `src/engine/engine.ts`
- `src/bots/moves.ts`, `src/bots/bots.ts`
- `src/client/GameScreen.tsx`, `src/client/game.ts`, `src/client/i18n/es-CL.ts`
- `tests/src/engine/engine.test.ts`
- `tests/src/server/room-do.test.ts`
- `tests/src/bots/bot.test.ts`
- `tests/src/client/game.test.ts`
- `docs/HANDOFF.md`

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (9 files, 112 tests) |
| Build | `npm run build` | Pass |
| Browser tests | `npm run test:e2e` | Pass (11 tests, 35.9s) |

Live Wrangler verification scripts were not rerun for this task.

## Contract status
`docs/CONTRACTS.md` section 4 already lists actions without `meld`. No contract
change needed. `RULES.md` 5.3 and `DECISIONS.md` D-050 match the implementation.

## Remaining work / recommended next step
- Owner review, Graphify update, and commit.
- Production deployment and O-010/O-012 remain as listed in prior handoffs.

Suggested commit message: `feat(game): remove meld action and fix bot hoarding`

## Open bug: going down with jokers (found in play, reproduced at 70f6eca)
`buildGoDownCombos` applies the chosen joker end to every straight, so a straight with a joker in the
middle is rejected and going down fails. Fix: Prompt 24.
