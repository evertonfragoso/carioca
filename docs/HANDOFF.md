# HANDOFF

## Task
Prompt 5 review fixes and D-023 rule updates (including rerun fixes).

## Status
Completed

## Outcome
Applied all owner decisions from Prompt 5 and fixed the rerun defects:
- Jokers can **only** be picked up from the discard pile when it is the opening discard on the first draw of the round (`turn.number === 0 && discardPile.length === 1`); player-discarded jokers can never be picked up (D-023).
- `blockedCardIds` clears on reshuffle.
- D-018 play-phase timeout fixed via `GameState.turn.drawnCardId` (discards pile-drawn card if still in hand; otherwise random non-joker, unless only jokers remain).
- Added `'invalidAction'` `ErrorCode` and wired runtime validation (`source`, `start`, `end`, unknown `action.type`).
- Synced `drawnCardId: CardId | null` in `docs/CONTRACTS.md` (kept out of `PlayerView`).
- Confirmed royal straight on normal rounds may contain jokers, timeout with `[takenCard, joker]` discards joker, and multi-card play-out ends the round.

## Files changed
- `docs/RULES.md`: updated section 3.1 (opening joker pickup allowed on first draw only; player-discarded jokers cannot be picked up).
- `docs/DECISIONS.md`: added D-023.
- `docs/CONTRACTS.md`: added `drawnCardId` to `GameState.turn` and `'invalidAction'` to `ErrorCode`.
- `src/shared/types.ts`: synced `drawnCardId` and `'invalidAction'`.
- `src/engine/engine.ts`: tracked `drawnCardId`, fixed `timeout()`, enforced `isOpeningDiscard` joker check on discard draw, cleared `blockedCardIds` on reshuffle, wired `isValidRank`/`isValidEnd`/`source`/default `'invalidAction'` checks.
- `src/engine/engine.test.ts`: 18 passing tests covering all new rules and fixes.
- `docs/HANDOFF.md`: updated.

## Tests and checks
- `npm run typecheck` (`tsc --noEmit`): pass.
- `npm test` (`vitest run`): 1 test file passed, 18 tests passed.

## Known limitations and blockers
- `src/shared/types.ts` does not yet match the D-027 bot contract.

## Open findings (docs review)
- `GameEngine.apply` throws instead of returning `invalidAction` for a `null` action, and for `goDown` without `combos` in 13-card rounds.
- No test covers a successful `addCards`, or a `replaceJoker` that moves the joker to an end.

## Recommended next task
Prompt 13, then Prompts 14 and 15 in parallel.

## Git state
- Base commit: 31a9269
- Commit and push by agent: none
