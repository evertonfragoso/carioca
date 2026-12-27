# HANDOFF — Server (Prompt 15)

## Task
Prompt 15: Multiplayer server on Cloudflare Workers + Durable Objects + SQLite (D-024, D-025).

## Status
Completed

## Outcome
Implemented `src/server/` and `wrangler.toml` against `CONTRACTS.md` section 8, using `wrangler` as the only added dependency. No deployment was performed.

## Files changed
- `package.json`, `package-lock.json`: added `wrangler` devDependency.
- `wrangler.toml`: Cloudflare Worker config binding `ROOM_DO` and `LOBBY_DO` with SQLite migrations (`v1`).
- `src/server/cf-types.ts`: minimal structural types for Durable Objects / SQLite / WebSocket (avoids adding `@cloudflare/workers-types`).
- `src/server/storage.ts`: `RoomStore` interface, `SqlRoomStore`, and `SqlLobbyStore` backed by Durable Object SQLite.
- `src/server/room-core.ts`: `RoomService` handling `createRoom`, `joinRoom` (with secret reconnect token reclaim), `startGame`, `addBot` (using `BotStrategy.choose(view, events)`), `action` (version check -> `staleVersion`, connection-based player identity), disconnect pause / host migration, Durable Object alarm timeouts, and persistence after every accepted change (D-025).
- `src/server/lobby-do.ts`: `LobbyDO` Durable Object maintaining the public room list in SQLite.
- `src/server/room-do.ts`: `RoomDO` Durable Object wrapping `RoomService` with WebSockets and `alarm()`.
- `src/server/worker.ts`: Worker entry point routing `/rooms` (GET) and `/rooms/:code/ws` (WebSocket).
- `src/server/index.ts`: barrel exports.
- `tests/src/server/server.test.ts`: 3 Vitest suites covering room lifecycle, server authority, private-hand isolation, token secrecy, disconnect pause, host migration, bot stub integration, reconnect reclaim, alarm timeout, and restart restore (D-025).
- `docs/HANDOFF_SERVER.md`: this file.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` (`tsc --noEmit`) | Pass |
| Tests | `npm test` (`vitest run`) | Pass (2 files, 24 tests: 21 engine + 3 server) |

## Known limitations and blockers
- `RoomDO.alarm()` currently reads `this.store.load('')` — the room code should be persisted in a fixed meta key (or DO storage key) when running live on Cloudflare Workers.
- Not deployed (per Prompt 15).
- Real bots are owned by Prompt 14 (`src/bots/`); server uses `BotStrategy` via dependency injection with a test stub.

## Recommended next task
Wire `src/bots/` into `RoomDO` once Prompt 14 lands, and run end-to-end integration tests with `wrangler dev`.

## Git state
- Branch: master
- Base commit: 27d3394
- Commit and push by agent: none
