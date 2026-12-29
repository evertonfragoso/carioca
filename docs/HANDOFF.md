# HANDOFF

## Task
Prompt 17: server review fixes.

## Status
Completed

## Outcome
- Fixed Prompt 16 review findings 1-6:
  - Closing an old socket no longer disconnects a live duplicate socket for the same player.
  - Every `updateLobby()` call is the last statement in its method, so a delayed lobby call cannot overwrite newer state.
  - Socket attachment is written when `joined` is sent, before any lobby await, so closing during a join disconnects the seat.
  - `createRoom` and `joinRoom` reject a socket that already has a player with `invalidAction`.
  - Turn deadlines persist in the room snapshot as `{ turnNumber, atMs }`; other reconnects and table plays keep the deadline, while a player resuming after an active-player disconnect pause gets a full limit (D-033).
  - `POST /rooms` marks the generated code as issued in its `RoomDO`; `createRoom` requires that mark and duplicate issue returns `409`.
- Applied D-034: a room whose game is over is delisted from the public list.
- Added `tests/src/server/room-do.test.ts` with fake sockets, SQL storage, alarm timers, and a delayed lobby.
- `verify-wrangler.mjs` prints `wrangler dev` stdout/stderr when any `WRANGLER_LOGS` value is set.
- Added focused tests for every finding and for D-033/D-034. Findings 1-4 and 6 were reproduced with failing tests before their fixes.

## Files changed
- `src/server/room-core.ts` — lobby await ordering, duplicate action rejection, turn deadline persistence, D-033, D-034.
- `src/server/room-do.ts` — attachment set on `joined`, old-socket close guard, issued-code endpoint, awaited alarm.
- `src/server/storage.ts` — issued-code methods and persisted `turnDeadline`.
- `src/server/worker.ts` — reserves room codes through `RoomDO`.
- `tests/src/server/room-do.test.ts` — new RoomDO socket, alarm, delayed-lobby, and issued-code tests.
- `tests/src/server/server.test.ts` — timer, restart, and game-over delisting tests.
- `tests/src/server/verify-wrangler.mjs` — opt-in `WRANGLER_LOGS` logging.
- `docs/HANDOFF.md` — this handoff.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (4 files, 80 tests) |
| Live integration | `node tests/src/server/verify-wrangler.mjs` | Pass: room `PV9ANU`, round 1 ended, round 2 restored after `wrangler dev` restart, reconnect with token succeeded |
| Live logs check | `WRANGLER_LOGS=1 node tests/src/server/verify-wrangler.mjs` | Pass: room `PPU47C`, wrangler logs printed, exit 0 |

## Owner review notes
- `RoomService.handleMessage` is async because lobby updates must finish after all state changes.
- `maybeRunBots` keeps its `100_000`-action safety cap with a `shortcut:` comment.
- The verification script uses port `8790` because `8787` is occupied by another local process.
- No new dependencies. Not deployed. No commit or push performed.

## Still open / not checked
- Cloudflare production hibernation wake-up path and bot CPU time against Worker limits were not exercised locally.
- The live script does not run a full game to `gameOver`; D-034 is covered by unit tests.
- Live verification covers real WebSockets, round transition, restart, and token reconnect only.
- O-012: turn timer can be reset by reconnecting. Postponed by owner.
- In a sandbox run, `verify-wrangler.mjs` printed PASS but had not exited after 150 s.

## Release blockers (at fd4311c)
Prompts 21 and 9 and the review fixes are done; type check, 106 unit tests and build pass.
The owner played a full fast game on phone and PC.
- `wrangler.toml` has no static assets, so a deploy would publish the server without the web client.

## Still open
- Security headers are not configured; the reconnect token is in `localStorage`.
- No rate limit on room creation.
- Production Durable Object hibernation and CPU limits are untested.
- O-012: turn timer reset.

## Recommended next task
Prompt 22 (deployment). Then the owner's one-time setup and first release.
