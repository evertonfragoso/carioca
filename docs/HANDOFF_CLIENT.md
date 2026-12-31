# HANDOFF — Client (Prompt 26)

## Task
Prompt 26: desktop layout (D-053).

## Status
Completed locally. Not committed, pushed, or deployed.

## Outcome
- On wide screens (`min-width: 64rem`) the playing game screen widens to `80rem` (D-053).
- Desktop grid places players beside the table, status above both, and the hand across the bottom.
- Table piles sit side by side in a side column, combinations wrap horizontally, and desktop cards are 20% larger than the phone sizes (hand, table and pile cards), with pile cards slightly wider again so they do not look cramped.
- Lobby and waiting room also widen to `80rem` on desktop: lobby pairs create/join panels beside each other with nickname and public rooms full width; waiting room shows seats beside host controls. Results screen stays narrow.
- Phone layout (`390px`, `320px`) is unchanged.
- Mouse drag and drop was verified by Playwright on a 1440 px desktop viewport.

## Files changed
- `src/client/GameScreen.tsx` — added `game-screen-playing` and `players-panel` classes.
- `src/client/HomeScreen.tsx` — added `home-screen` class.
- `src/client/WaitingRoomScreen.tsx` — added `waiting-screen` class.
- `src/client/styles.css` — added desktop media query layout.
- `tests/e2e/desktop.spec.ts` — desktop tests: 1440 px no horizontal scroll, 80rem layout, mouse drag to table combination, lobby and waiting room widths.
- `docs/HANDOFF_CLIENT.md`

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (9 files, 114 tests) |
| Build | `npm run build` | Pass |
| Browser tests | `npm run test:e2e` | Pass (15 tests, 40.4s) |

## Decisions and approvals
- No contract changes and no new dependencies.
- Desktop breakpoint is `64rem`; only the playing game screen is widened.

## Known limitations and unresolved questions
- The desktop test starts Vite only and uses a mocked WebSocket view; the live server flow is covered by `tests/e2e/shell.spec.ts`.
- Only Chromium is installed locally, so no cross-browser desktop check was run.

## Remaining work
- Owner review, Graphify update, and commit.
- Prompt 25 and production deployment remain separate.

## Git state
- Branch: `master`
- Base commit: unchanged working tree with Prompt 26 changes.
- Commit/push by agent: none.

Suggested commit message: `feat(client): add desktop game table layout`
