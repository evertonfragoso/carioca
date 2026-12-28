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

## Review of Prompt 16 (Prompt 11, at f9ebd40)
Verdict: **fix findings 1-4 before Prompt 7.** All ten findings from the earlier server review are addressed.
`npm run typecheck`, `npm test` (69 tests) and `verify-wrangler.mjs` pass.
Findings 1-5 were reproduced with real `RoomDO` / `RoomService` code, `node:sqlite` and fake sockets, alarms and lobby (not in `wrangler dev`).

### High
1. **Closing an old socket disconnects the live player.** `room-do.ts:134-137`.
   - Cause: `webSocketClose` calls `handleDisconnect` even if another socket holds the same `playerId`.
   - Reproduce: create a room, rejoin with the token on a second socket, close the first. The seat becomes `connected: false`.
   - Impact: second tab or mobile reconnect leaves the player without updates and can pause the game.
   - Fix: skip `handleDisconnect` when `getWebSockets()` has another socket (not `ws`) with that `playerId`.
2. **Stale state overwrites newer state after the lobby call.** `room-core.ts:249-250, 304-307, 331-335`.
   - Cause: `await updateLobby()` calls another Durable Object, so other messages can run meanwhile. Each message has its own `RoomService` snapshot. The old one then advances or runs bots and saves.
   - Reproduce: at `roundOver` with the host ready, disconnect player 2, delay the lobby call, rejoin, release. The saved seat flips back to `connected: false` and the round advances.
   - Impact: lost reconnects; lost actions on the `startGame` and `addBot` paths (same cause, by reading).
   - Fix: make `await this.updateLobby()` the last statement in every method.
3. **Socket closing during a join leaves a permanent connected seat.** `room-do.ts:124-127`.
   - Cause: `playerId` is attached only after `handleMessage` returns. The comment says it is attached before; no code does that.
   - Reproduce: delay the lobby call, join, close the socket, release. The seat stays `connected: true`.
   - Impact: the room is never delisted, and the next round waits for a `continue` that cannot arrive. The host cannot replace the seat with a bot.
   - Fix: call `serializeAttachment` inside `reply` when the message is `joined`, and apply fix 2 so `joined` is sent before any await.
4. **One socket can join twice and leave a ghost seat.** `room-core.ts:168-226`.
   - Cause: `joinRoom` ignores that the connection already has a player.
   - Reproduce: on the host socket send `createRoom`, then `joinRoom` without a token, then close. `p0` stays `connected: true`.
   - Impact: same as finding 3, and any client can fill all four seats.
   - Fix: in `handleMessage`, reply `invalidAction` to `createRoom` / `joinRoom` when `connectionPlayerId` is set.

### Medium
5. **Turn timer restarts on reconnect and on each action** (partly older than this diff). `room-core.ts:201, 335, 394, 443`.
   - Reproduce: start a game with a limit, wait, rejoin any player. A new alarm is set later than the first.
   - Impact: any player can stall a turn forever by reconnecting. A down player gets a full limit after each table play.
   - Fix: save the turn deadline with its `turn.number` in the snapshot, and reuse it while the turn is the same. Owner to confirm the limit after a disconnect pause (proposal: full limit).
6. **Room codes need not come from the server.** `worker.ts:16-30`, `room-core.ts:137`.
   - Cause: `POST /rooms` stores nothing; `/rooms/ANYCODE/ws` plus `createRoom` works.
   - Impact: breaks D-031 and the "freshly issued code" contract.
   - Fix: `POST /rooms` marks the code as issued in its `RoomDO`; `createRoom` requires the mark.

### Missing tests
- No Vitest coverage for `RoomDO` (sockets, attachments, alarm) or for overlapping messages. This is why 1-3 passed. Add `tests/src/server/room-do.test.ts` with fake sockets and a delayed lobby.

### Not checked
- Cloudflare production hibernation wake-up, and bot CPU time against Worker limits.

## Recommended next task
Fix review findings 1-4 (tests first), then 5 and 6. Then Prompt 7 (frontend).

## Git state
- Branch: master
- Base commit: 45c029c
- Working tree: uncommitted changes in server files, `src/shared/types.ts`, tests, `tsconfig.json`, and `docs/HANDOFF.md`; new `tests/src/server/verify-wrangler.mjs`
- Remote push performed: No
