# HANDOFF - Server

## Task
Prompt 25 - Timer, bot removal and live room list (2026-12-30)

## Status
Completed

## Outcome
- **D-052 (turn timer after disconnect pause):** Added `pausedTurnRemainingMs?: { turnNumber: number; remainingMs: number } | null` to `RoomSnapshot` (`src/server/storage.ts`). On active-player disconnect, `RoomService` saves remaining turn time and clears `turnDeadline` before broadcasting views. On resume (including after restart), `maybeScheduleAlarm` sets the deadline to `max(remainingMs, 15_000)` and clears `pausedTurnRemainingMs`. Reconnecting while a deadline is active does not add time. Cleared on game start, next round, alarm timeout, and redeal.
- **D-054 (`removeBot`):** Added `{ type: 'removeBot'; playerId: PlayerId }` to `ClientMessage` (`src/shared/types.ts`) and runtime validation (`src/server/validation.ts`). `RoomService.removeBot` allows only the host, only before the game starts, and only for bot seats (`notHost` / `invalidAction` otherwise), broadcasts room state, and updates the lobby. Existing `nextBotId` / `nextPlayerId` reuse free ids without duplicates. Added `Quitar bot` button per added bot for the host in `WaitingRoomScreen.tsx` (reusing `.secondary`), wired in `App.tsx`, text in `es-CL.ts`.
- **D-055 (`/rooms/live`):** Routed `/rooms/live` to `LOBBY_DO` in `src/server/worker.ts`. Updated `LobbyDO` (`src/server/lobby-do.ts`) to upgrade WebSockets with `acceptWebSocket`, send the current `RoomList` on connect, broadcast only when the serialized list changes after a valid `POST /rooms`, and implement `webSocketMessage` / `webSocketClose` / `webSocketError` hibernation handlers. `HomeScreen.tsx` subscribes to `/rooms/live`, updates the list without refresh, and reconnects after 1500 ms on close. `functions/rooms/[[path]].ts` already forwards WebSocket upgrades unchanged.

## Files changed
- `src/shared/types.ts`
- `src/server/storage.ts`
- `src/server/validation.ts`
- `src/server/room-core.ts`
- `src/server/lobby-do.ts`
- `src/server/worker.ts`
- `src/client/i18n/es-CL.ts`
- `src/client/App.tsx`
- `src/client/WaitingRoomScreen.tsx`
- `src/client/HomeScreen.tsx`
- `tests/src/server/server.test.ts`
- `tests/src/server/room-do.test.ts`
- `tests/src/server/lobby-do.test.ts`
- `tests/functions/rooms.test.ts`
- `tests/src/server/verify-wrangler.mjs`
- `tests/src/server/verify-pages.mjs`
- `tests/e2e/shell.spec.ts`
- `docs/HANDOFF_SERVER.md`

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` (initial full run had 1 expected old D-033 assertion in `room-do.test.ts`, updated to D-052 and re-run) | Pass (9 files, 119 tests) |
| Build | `npm run build` | Pass (`dist/assets/index-CEAm47Tg.js` 254.20 kB) |
| Live worker | `node tests/src/server/verify-wrangler.mjs` | Pass: `/rooms/live` pushed `XG3HNU`, round 1 finished in 102 human actions, round 2 version 214 restored after restart |
| Live Pages | `node tests/src/server/verify-pages.mjs` | Pass: rate limit enforced per IP, `/rooms/live` pushed `D4PQGM` through Pages forwarding, game started |
| Browser tests | `npm run test:e2e` (after installing Playwright Chromium v1260 and using distinct `CF-Connecting-IP` headers on the two new tests) | Pass (15 tests, 28.1s) |

### Scope and known limits
- Untouched: `src/client/GameScreen.tsx`, `src/client/styles.css`, `tests/e2e/desktop.spec.ts`.
- No new dependencies. Not deployed. No commit or push.
- Production Cloudflare Durable Object hibernation was not tested live.
- If a player pauses with <15 s left, disconnects again after resume, and reconnects, they get the 15 s floor again by D-052.
- Suggested commit message: `feat(server,client): D-052 pause timer, D-054 removeBot, D-055 live room list`
