# HANDOFF

## Task
Prompt 13: engine fixes and bot contract.

## Status
Completed

## Outcome
- `GameEngine.apply` returns `invalidAction` instead of throwing for a `null`/`undefined` action, and for `goDown` with missing `combos` or a `null` combo (all round types).
- `BotStrategy.choose(view, events)` matches D-027 and `CONTRACTS.md` section 8.
- Added coverage for successful `addCards` and for `replaceJoker` moving the joker to either end.

## Files changed
- `src/engine/engine.ts`: action and `combos` shape checks.
- `src/engine/engine.test.ts`: 3 new tests.
- `src/shared/types.ts`: `BotStrategy` signature.
- `docs/HANDOFF.md`: updated.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Tests | `npm test` | Pass (21 tests) |
| Type check | `npm run typecheck` | Pass |

## Owner review notes
- `npm install` (Node 22.24.0) removes 30 lines from `package-lock.json`. That change was reverted and is not part of this task.
- `canLow`/`canHigh` in `replaceJoker` are redundant with `validateStraight` (verified: type check and 21 tests pass without them). Remove in the next engine task.
- Lockfile drift explained: npm 10 strips `libc` fields; npm 11 leaves the file unchanged. See `AGENT_GUIDELINES.md` section 7.

## Known limitations and blockers
- None.

## Recommended next task
Prompts 14 and 15 in parallel.

## Git state
- Branch: master
- Base commit: 29fb3e7
- Working tree: uncommitted changes (the files above)
- Commit and push by agent: none
