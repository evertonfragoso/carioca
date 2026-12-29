# HANDOFF — Client (Prompt 21)

## Task
Prompt 21: host options.

## Status
Completed. Not committed or pushed.

## Outcome
- Room creation in `HomeScreen` now lets the host choose preset (`fast`, `normal`, `long`), wrap (default off), and turn limit (default off; positive whole seconds when on). Defaults remain `fast`, wrap off, no turn limit.
- `App` sends the chosen `GameConfig` in `createRoom` and maps server errors to the existing banner.
- When the host replaces a disconnected player in `GameScreen`, each replaceable seat has a bot-level selector (`easy`, `medium`, `hard`) beside `Reemplazar con bot`; the chosen level is sent in `addBot` with `replaces`.
- Added `es-CL.ts` strings for preset names, wrap, turn limit, and turn-limit validation.
- Added Playwright coverage for a non-default room with a countdown, dragging a card onto a table combination, dragging a card onto a joker with the end prompt, and choosing the replacement bot level.
- Review follow-up added Playwright coverage for keyboard-only selection/discard, touch tap selection, and a 320 px narrow viewport with no horizontal overflow.
- Fixed the existing full-round browser test's disabled-button predicate so it no longer hangs when the results screen replaces the discard button.
- Added `--bypass-lock` to the Playwright Vite spawn so browser tests run when another local Vite dev server is active.

## Files changed
- `src/client/App.tsx` — passes host-created config; sends selected replacement bot level.
- `src/client/HomeScreen.tsx` — preset, wrap, and turn-limit controls with validation.
- `src/client/GameScreen.tsx` — per-seat replacement bot level selector and action.
- `src/client/i18n/es-CL.ts` — Chilean Spanish strings for new host options and validation.
- `src/client/styles.css` — number input and replacement level select styling.
- `tests/e2e/shell.spec.ts` — host option, drag/joker/replacement, keyboard, touch, and narrow-viewport browser tests.
- `src/server/validation.ts` — client protocol size limit and runtime validation (new).
- `src/server/room-core.ts` — validates direct handler input with the shared validator.
- `src/server/room-do.ts` — enforces message size and parses validated client messages.
- `src/server/lobby-do.ts` — validates internal lobby updates and limits body size.
- `tests/src/server/room-do.test.ts` — adversarial protocol boundary tests.
- `tests/src/server/lobby-do.test.ts` — LobbyDO validation and worker isolation tests (new).
- `docs/HANDOFF_CLIENT.md`, `docs/HANDOFF_SERVER.md` — handoffs.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (6 files, 100 tests) |
| Build | `npm run build` | Pass |
| Browser tests | `npm run test:e2e` | Pass (10 Playwright tests on phone/narrow viewports) |

## Decisions and approvals
- No contract changes and no new dependencies.
- Client-side validation rejects a turn limit that is not a positive whole number before opening a room.
- Replacement bot level defaults to `medium`, matching the previous hard-coded behavior, until the host changes it.

## Known limitations and unresolved questions
- The drag-to-combination, joker-swap, replacement-level, keyboard, and touch/narrow browser tests use a mocked WebSocket view so state is deterministic; the create-room/countdown test uses the real `wrangler dev` server.
- The waiting room does not display the chosen preset, wrap, or turn limit; the countdown confirms the turn limit after the game starts.
- Four players and disconnected seats are not exercised in a live browser test.
- Existing room config cannot be changed after creation (host options apply before creating the room).
- Only Chromium is installed locally, so no cross-browser matrix was run.
- Reconnect bearer token remains in `localStorage`; an HttpOnly cookie or stricter deployment headers need an owner decision and contract/deployment change.

## Remaining work
- Prompt 9 QA and security review remains.
- Production hosting/deployment remains out of scope.

## Recommended next task
Prompt 9 (QA and security review).

## Git state
- Branch: `master`
- Base commit: `ad09ac6`
- Working tree: modified `src/client/App.tsx`, `src/client/HomeScreen.tsx`, `src/client/GameScreen.tsx`, `src/client/i18n/es-CL.ts`, `src/client/styles.css`, `src/server/validation.ts` (new), `src/server/room-core.ts`, `src/server/room-do.ts`, `src/server/lobby-do.ts`, `tests/src/server/room-do.test.ts`, `tests/src/server/lobby-do.test.ts` (new), `tests/e2e/shell.spec.ts`, `docs/HANDOFF_CLIENT.md`, `docs/HANDOFF_SERVER.md`.
- Commit/push by agent: none.
