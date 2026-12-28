# HANDOFF

## Task
Prompt 16: server fixes and bot wiring.

## Status
Completed

## Outcome
- Fixed WebSocket hibernation handling in `RoomDO`: uses `acceptWebSocket`, `webSocketMessage`, `webSocketClose`, `webSocketError`, and socket attachments instead of an in-memory socket map.
- `RoomDO` passes real bots from `src/bots/` to `RoomService`; bot turns run automatically, and an illegal or throwing bot falls back to the legal timeout action so a bot turn cannot stall.
- Added `continue` handling and `engine.nextRound` (D-030); connected humans must continue while bots and disconnected players count as closed.
- Rejected a second `createRoom` on an existing room code.
- Rejected replacing a connected human with a bot; validated nickname, config, `isPublic`, and bot level at the server boundary.
- Added `POST /rooms` room-code generation, HTTP `GET /rooms` listing via `LobbyDO`, and removed `listRooms` from `ClientMessage` (D-031).
- Added `joinable` to public room summaries and HTTP list; started and full rooms stay listed as unjoinable, and rooms with no connected human are delisted (D-032). Reconnecting a human relists the saved room.
- Fixed `alarm()` to use a room code persisted in SQLite metadata.
- Added `roomNotFound` and `roomFull` errors for failed joins, host migration on later join after host disconnect, and lobby/alarm updates when replacing a disconnected human with a bot.
- Included `tests/` in `tsconfig.json`.
- Added live `wrangler dev` WebSocket verification script: creates a room, adds a bot, plays through round 1, enters round 2, restarts `wrangler dev`, and reconnects with the secret token.

## Files changed
- `src/server/cf-types.ts` — socket attachment methods.
- `src/server/lobby-do.ts` — HTTP room list payload and `joinable` handling.
- `src/server/room-core.ts` — async lobby updates, validation, `continue`/next round, host migration, lobby state, bot wiring and fallback, alarm scheduling.
- `src/server/room-do.ts` — hibernatable WebSockets, attachments, bot injection, awaited lobby updates, persisted alarm room code.
- `src/server/storage.ts` — room code metadata, `joinable` column and mapping.
- `src/server/worker.ts` — `POST /rooms` code generation.
- `src/shared/types.ts` — D-030/D-031/D-032 protocol changes and `RoomList`.
- `tests/src/server/server.test.ts` — server regression and bot/host tests.
- `tests/src/server/verify-wrangler.mjs` — live WebSocket verification script.
- `tsconfig.json` — include `tests`.
- `docs/HANDOFF.md` — this handoff.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Tests | `npm test` | Pass (3 files, 69 tests) |
| Type check | `npm run typecheck` | Pass |
| Live integration | `node tests/src/server/verify-wrangler.mjs` | Pass: room `NQLT95`, round 1 ended, round 2 restored after `wrangler dev` restart, reconnect with token succeeded |

## Owner review notes
- `RoomService.handleMessage` is now async so lobby updates complete before replies that expose list state.
- `maybeRunBots` has a `100_000`-action safety cap with a `shortcut:` comment; real bot simulations stay below it, but a broken all-bot game could stop at the cap.
- The verification script uses port `8790` because `8787` was occupied by another local process.
- Live verification covers restart/reconnect and real WebSockets; Cloudflare's hibernation wake path was not separately exercised in production runtime.

## Known limitations and blockers
- `POST /rooms` issues a random code but does not reserve it in `LobbyDO`; `createRoom` still only accepts the first claim for that code.
- Game-over rooms remain listed as unjoinable; D-032 only specifies full and in-progress rooms.
- Not deployed. No commit or push performed.

## Recommended next task
Prompt 7 (frontend implementation) against the updated contracts, then integration with the verified live server.

## Git state
- Branch: master
- Base commit: 45c029c
- Working tree: uncommitted changes in server files, `src/shared/types.ts`, tests, `tsconfig.json`, and `docs/HANDOFF.md`; new `tests/src/server/verify-wrangler.mjs`
- Remote push performed: No
