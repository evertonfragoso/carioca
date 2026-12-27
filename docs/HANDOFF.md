# HANDOFF

## Task
Prompt 5 review fixes and D-023 rule updates.

## Status
Completed

## Outcome
Applied all owner decisions from the Prompt 5 independent review (recorded as D-023):
- Jokers can **never** be picked up from the discard pile (including opening discard).
- `blockedCardIds` clears on reshuffle.
- D-018 play-phase timeout fixed via `GameState.turn.drawnCardId` (discards pile-drawn card if still in hand; otherwise random non-joker, unless only jokers remain).
- Added `'invalidAction'` `ErrorCode` and runtime validation (`source`, unknown `action.type`).
- Confirmed royal straight on normal rounds may contain jokers, timeout with `[takenCard, joker]` discards joker, and multi-card play-out ends the round.

## Files changed
- `docs/RULES.md`: updated section 3.1 (jokers cannot be picked up from discard).
- `docs/DECISIONS.md`: added D-023.
- `docs/CONTRACTS.md`: added `drawnCardId` to `GameState.turn` and `'invalidAction'` to `ErrorCode`.
- `src/shared/types.ts`: synced `drawnCardId` and `'invalidAction'`.
- `src/engine/engine.ts`: tracked `drawnCardId`, fixed `timeout()`, blocked all jokers on discard draw, cleared `blockedCardIds` on reshuffle, added `source` check and `default: err('invalidAction')`.
- `src/engine/engine.test.ts`: 18 passing tests covering all new rules and fixes.
- `docs/HANDOFF.md`: updated.

## Tests and checks
- `npm run typecheck` (`tsc --noEmit`): pass.
- `npm test` (`vitest run`): 1 test file passed, 18 tests passed (717ms).

## Known limitations and blockers
- Open rule in `RULES.md` 5A: whether a game survives a server restart (server/persistence scope, not engine).
- Server stack not approved (O-001).

## Recommended next task
Proceed to server stack approval (O-001) or bot strategies (`src/bots/`).

## Git state
- Base commit: ae393aa
- Commit and push by agent: none
