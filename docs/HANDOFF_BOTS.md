# HANDOFF - Bots

## Task
Prompt 14: implement the three bot levels behind `BotStrategy`.

## Status
Completed. Not committed or pushed.

## Outcome
- `src/bots/` implements `EasyBot`, `MediumBot`, `HardBot`, and `createBot(level, rng)`.
- Bots see only `PlayerView` and public `GameEvent[]`; randomness comes from the injected `Rng`.
- Bots use only pure engine helpers (`validateSet`, `validateStraight`, `rankAt`, `getObjective`, `cardPoints`); no dependency added.

## Files changed
- `src/bots/moves.ts` - legal draw/discard/table-move generation, go-down search for combo, dirty-straight and royal-straight objectives.
- `src/bots/bots.ts` - `EasyBot`, `MediumBot`, `HardBot`, `createBot`, objective-keeping heuristics and hard discard tracking.
- `src/bots/index.ts` - exports.
- `tests/src/bots/bot.test.ts` - behaviour tests and seeded full-game simulations.
- `docs/HANDOFF_BOTS.md` - this handoff.

## Implementation notes
- **Easy:** random legal draw and random legal table action; goes down whenever possible. Discards randomly among the tied least useful cards so 13-card presets can finish.
- **Medium:** keeps cards that help the current objective, takes discards that improve its hand, plays table cards, discards the least useful card.
- **Hard:** Medium plus replays public events to track discarded cards, discard pickups and combo owners. Avoids discarding cards that fit the next player's combos or match ranks/suits they picked up from the discard pile; prefers ranks they previously discarded.
- **Turn flow for server integration:** one `choose()` call returns one action. After `goDown`, `meld`, `addCards` or `replaceJoker`, the server must call `choose()` again with the updated view/events while the same bot still owns the turn; the bot will continue table plays and then discard. The final `discard` advances the turn.
- `wentDownThisTurn` is inferred from public `drew` and `tableChanged` events, so the server must pass the current round's public events (D-027).

## Tests actually run
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Tests | `npm test` | Pass, 56 tests |

Full-game coverage: seeded games for 2, 3 and 4 players, every preset (`fast`, `normal`, `long`), every bot level, two seeds, plus wrap-enabled long games for every level. Every action is applied through `GameEngine.apply` and must be accepted.

## Known limitations / notes for owner review
- Easy is not uniform random over every legal discard; it randomizes among tied lowest-value discards to satisfy the requirement that seeded full games finish in 13-card presets. If strict uniform random discards are required, Easy cannot reliably finish dirty/royal rounds.
- Bots assume the server calls them only on their own turn with the current round's public events. Timers and timeouts remain server concerns.

## Recommended next task
Prompt 15: server integration using `createBot(level, rng)` through `BotStrategy`; call `choose()` repeatedly while the bot owns the turn.

## Git state
- Branch: `master`
- Base commit: `27d3394`
- Working tree: new uncommitted files under `src/bots/` and `docs/HANDOFF_BOTS.md`
- Commit/push by agent: none
