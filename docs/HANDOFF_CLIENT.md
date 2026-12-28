# HANDOFF — Client (Prompt 20)

## Task
Prompt 20: game table.

## Status
Completed. Not committed or pushed.

## Outcome
- Game table in `src/client/GameScreen.tsx`: hand, draw/discard piles, table combinations, players with card counts and scores, current round objective, turn indicator, and countdown (D-038).
- Draw by tapping either pile; discard by dragging a card to the discard pile or selecting one card and pressing `Botar` (D-041).
- Select cards and press `Bajar combinaciones` or `Nueva combinación`; the client partitions the selection into the round objective's sets/straights (or forms one meld combo). Dropping cards on a table combination sends `addCards` (D-036); dropping on a straight's left/right half picks `low`/`high`.
- Dragging a real card onto a joker sends `replaceJoker` (D-042). When both ends are free, a prompt asks which end; otherwise the free end is chosen.
- Hand cards reorder by pointer dragging, with pointer events and `touch-action: none` for touch; sort buttons order by suit or rank (D-040).
- Card faces are drawn in CSS (D-039), no image deck.
- Round results show round points and total scores with `Continuar` sending `continue`; final results show the winners (D-030, D-038).
- All player-facing text, objective descriptions, card names, and error codes remain in `src/client/i18n/es-CL.ts`.
- Server errors from illegal actions are shown through the existing error banner; the server remains authoritative.

## Files changed
- `src/client/Card.tsx` — CSS card face and card back components.
- `src/client/game.ts` — client-only helpers: objective lookup, straight/set validation for building actions, hand sorting, joker end detection.
- `src/client/GameScreen.tsx` — game table, pointer drag/drop, selection actions, countdown, results screens.
- `src/client/App.tsx` — sends game actions/continue and passes room, countdown, and round results to `GameScreen`.
- `src/client/i18n/es-CL.ts` — Chilean Spanish strings for cards, table, actions, prompts, results, and errors.
- `src/client/styles.css` — phone-first game table, card faces, hand, drag ghost, results, and drop targets.
- `tests/src/client/game.test.ts` — unit tests for objectives, sorting, combo building, 13-card straights, meld, and joker ends.
- `tests/e2e/shell.spec.ts` — updated shell expectations and added Playwright tests: full round against a medium bot to round 2, and pointer drag reorder/discard.
- `docs/HANDOFF_CLIENT.md` — this handoff.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (6 files, 93 tests) |
| Build | `npm run build` | Pass |
| Browser tests | `npm run test:e2e` | Pass (4 Playwright tests on phone viewport against `wrangler dev` through Vite proxy) |

## Decisions and approvals
- No new decisions or dependencies. Implemented D-035, D-036, D-037, D-038, D-039, D-040, D-041, and D-042 within the approved client scope.
- Client helper combos are proposals only; the server validates every action and its errors are displayed.

## Known limitations and unresolved questions
- Go-down and meld selections are automatically partitioned; there is no per-combination editing UI before sending.
- Dragging cards onto table combinations and the both-ends joker prompt are implemented and unit-tested through helpers, but not covered by an automated browser drag test.
- Final game results are implemented but not played to `gameOver` in the Playwright test (the test stops at round 2).
- Room config (preset, wrap, turn limit) is still not editable in the shell; the default config has no turn limit, so the countdown only appears when a room has `turnLimitSeconds`.
- Dragging to the discard pile requires both the hand and discard pile to be visible on small phone screens; scrolling the hand into view usually leaves both reachable, but there is no drag auto-scroll.

## Remaining work
- Expose room configuration controls (preset, wrap, turn limit) when scheduled.
- Cover table-drop and joker-swap browser interactions if requested.
- Production hosting/deployment remains out of scope.

## Recommended next task
Expose room configuration in the lobby (preset, wrap, turn limit), then run an end-to-end check of countdown display with a turn limit enabled.

## Git state
- Branch: `master`
- Base commit: `fb2cec3`
- Working tree: modified `src/client/App.tsx`, `src/client/GameScreen.tsx`, `src/client/i18n/es-CL.ts`, `src/client/styles.css`, `tests/e2e/shell.spec.ts`; new `src/client/Card.tsx`, `src/client/game.ts`, `tests/src/client/game.test.ts`.
- Commit/push by agent: none.
