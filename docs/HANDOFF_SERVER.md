# HANDOFF — Server (Prompt 18)

## Task
Prompt 18: Countdown and round results (server).

## Status
Completed

## Outcome
- Added `turnRemainingMs` and `lastRound` to every `view` `ServerMessage` (D-038).
- `turnRemainingMs` is `null` without a turn limit, without an active timer, or outside `playing`; otherwise `max(0, deadline - now)`.
- Turn deadlines are scheduled before views are broadcast, so initial and reconnect views carry a countdown. A reconnect after an active-player disconnect pause gets a fresh full limit and its first view shows it (D-033).
- `lastRound` is `{ winnerId, points, gameWinnerIds }`; `gameWinnerIds` is set only on `gameOver`. It is set when `roundOver` is applied, cleared when the next round starts, and persisted in `RoomSnapshot` across reconnects and restarts.
- Redeal clears the turn deadline so the next turn cannot reuse a stale deadline.
- Updated `docs/CONTRACTS.md` section 8 and D-038 in `docs/DECISIONS.md` with the approved shape and rules.
- Extended `tests/src/server/verify-wrangler.mjs` to verify the fields at start, every turn view, round 2, and after restart reconnect.

## Files changed
- `src/shared/types.ts` — `LastRound`, `view` message fields.
- `src/server/storage.ts` — persisted `lastRound` in `RoomSnapshot`.
- `src/server/room-core.ts` — round result capture, countdown calculation, deadline scheduling before views, lastRound clearing/persistence.
- `tests/src/server/server.test.ts` — D-038 tests: all views carry fields, clamping/nulls, roundOver/gameOver results, clear on next round, reconnect/restart persistence.
- `tests/src/server/verify-wrangler.mjs` — live assertions for D-038 fields.
- `docs/CONTRACTS.md`, `docs/DECISIONS.md` — approved D-038 contract details.
- `docs/HANDOFF_SERVER.md` — this handoff.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (4 files, 84 tests) |
| Live integration | `node tests/src/server/verify-wrangler.mjs` | Pass: room `7GFRRZ`, round 1 finished in 32 human actions, round 2 version 72 restored after `wrangler dev` restart, token reconnect returned view with `turnRemainingMs > 0` and `lastRound: null` |

## Decisions and approvals
- Owner approved D-038 shape: `turnRemainingMs: number | null`; `lastRound: { winnerId: PlayerId; points: Record<PlayerId, number>; gameWinnerIds: PlayerId[] | null } | null`.
- Owner removed `lastRound.roundIndex` because `view.roundIndex` already gives it while the round is over.
- Owner approved null, clamping, clearing and persistence rules recorded above and in `docs/CONTRACTS.md`.

## Known limitations and unresolved questions
- Live verification covers `lastRound` on round over and clearing on the next round; `lastRound` across restart is covered by unit tests, not the live script.
- The live script closes the host socket before restart, so the live reconnect exercises a fresh D-033 limit; a persisted active deadline across restart is covered by unit tests.
- Cloudflare production hibernation and Worker CPU limits were not exercised locally.
- No new dependencies. Not deployed. No commit or push performed.

## Recommended next task
Prompt 20 (game table) after Prompt 19 (frontend shell). Clients can rely on the updated `CONTRACTS.md` section 8 shape.

## Git state
- Branch: master
- Base commit: 9683d85
- Working tree: modified files listed above; no commit or push.

## Review follow-up (2026-12-30)
- Added `src/server/validation.ts` with a 4096-byte client-message limit, complete runtime validation of top-level messages, nested config/actions/combos, bounded ids/tokens/arrays, and exact known fields.
- `RoomDO.webSocketMessage` rejects oversized text/binary messages before decode/parse and rejects malformed JSON or invalid shapes before `RoomService`; `RoomService.handleMessage` also validates its input shape as defense in depth.
- `LobbyDO` POST now limits body size to 512 bytes, rejects malformed JSON/unknown fields/bad code/players outside 0..4/non-boolean flags, and does not mutate state on rejection.
- Added adversarial `RoomDO` tests for malformed JSON shapes, unknown fields, bad token type/length, malformed nested actions, and oversized text/binary messages.
- Added `tests/src/server/lobby-do.test.ts` for LobbyDO POST validation and Worker route isolation from public callers.
- Type check passes; `npm test` passes (7 files, 106 tests); `npm run build` passes; `npm run test:e2e` passes (10 Playwright tests).
- Not verified: production Durable Object hibernation, operational rate limiting, and cross-browser matrix (only Chromium installed).
- The `localStorage` bearer-token risk is unchanged; moving to HttpOnly cookies or deployment CSP/security headers needs owner approval.
