# Carioca — Decision Log

This file records confirmed project decisions. It is the authoritative record of why important product and technical choices were made.

Agents may propose decisions, but only the project owner can approve product rules or significant technical direction.

## Confirmed decisions

### D-001 — Greenfield project
**Status:** Accepted
**Decision:** Carioca is a new, independent project built from scratch.
**Consequences:** Agents must work only from the Carioca repository and its own documentation.

### D-002 — Discard required at the end of every ordinary turn
**Status:** Accepted
**Decision:** A player must discard one card at the end of every ordinary turn, including in normal rounds, Crazy Straight, and Royal Straight. Drawing a 13th card does not waive this requirement.
**Consequences:** The engine must enforce the discard requirement regardless of round objective. The only distinct terminal action in the 13-card rounds is laying down the completed 13-card straight to win the round; that winning play does not require a separate discard.

### D-003 — Crazy Straight and Royal Straight 13-card winning play
**Status:** Accepted
**Decision:** Crazy Straight and Royal Straight require a complete 13-card straight. A player keeps all 13 cards only when they have completed and lay down that straight, which wins the round. These rounds do not have a general no-discard exception.
**Consequences:** The engine must continue to require discards on ordinary turns in these rounds, including after drawing a 13th card. It must recognize laying down the completed 13-card straight as the round-winning action.

### D-004 — One joker per combination
**Status:** Accepted
**Decision:** A set may contain at most one joker, and a straight may contain at most one joker.
**Consequences:** Combination validation must reject combinations with more than one joker.

### D-005 — Draw-pile reshuffle
**Status:** Accepted
**Decision:** When the draw pile is exhausted, shuffle the discard pile to form a new draw pile while preserving the top discard card.
**Consequences:** The top discard card is excluded from the reshuffle and remains available as the visible top discard.

### D-006 — Agent skills
**Status:** Accepted
**Decision:** All agents are expected to have access to Caveman, Ponytail, and i-have-adhd.
**Consequences:** Shared agent instructions may require their relevant use. Agents should load only the skill guidance relevant to their assigned task and avoid wasting context.

### D-007 — Graphify ownership
**Status:** Accepted
**Decision:** Graphify is available locally on the owner's PC. The owner reviews completed code and then runs the local Graphify update command.
**Consequences:** Agents must not assume Graphify is available in their environment or edit generated Graphify output. The task handoff must make the code review and local graph update possible.

### D-008 — Language policy
**Status:** Accepted
**Decision:** Code, comments, technical documentation, and agent handoffs use English. Player-facing UI uses Chilean Spanish.
**Consequences:** Player-facing strings should be centralized for localization.

### D-009 — Owner controls publishing
**Status:** Accepted
**Decision:** Agents must not push to GitHub, merge, deploy, or publish without explicit authorization.
**Consequences:** The owner retains review and publishing control.

### D-010 — No fixed artifact output path
**Status:** Accepted
**Decision:** Agent instructions must not require delivery to a machine-specific or environment-specific path.
**Consequences:** Agents should use a supported output location and report its exact location.

### D-011 to D-017 (owner approved in chat, 2026-12-27)
All Accepted. Details in `RULES.md`; consequence for each: engine and tests must follow them.
- **D-011 Rounds:** host picks `fast`, `normal` or `long` (RULES 5.1).
- **D-012 Cards:** 108-card deck, deal 12, set and straight definitions, ace and wrap option, royal straight takes no joker (narrows D-004).
- **D-013 Joker replacement:** straights only (RULES 3.5).
- **D-014 Turns and going down:** RULES 5.2 to 5.4.
- **D-015 Scoring:** RULES 5.5.
- **D-016 Players:** 2-4, rooms and nicknames, bots, host migration, accounts later.
- **D-017 Language and UI:** TypeScript and React.

### D-018 Timeout and disconnects (owner approved in chat, 2026-12-27)
**Status:** Accepted
**Decision:** On timeout the card just drawn from the draw pile is discarded.
**Consequences:** A disconnect outside the player's turn does not stop play until their turn.

### D-019 — Timeout after taking the discard
**Status:** Accepted
**Decision:** If time expires after the player took from the discard pile, discard one random other card, never a joker unless only jokers remain.
**Consequences:** Engine and tests must follow this rule.

### D-020 — Taken card as the only card left
**Status:** Accepted
**Decision:** A card taken from the discard pile may be discarded on the same turn when it is the only card left in hand.
**Consequences:** That discard ends the round.

### D-021 — Table play and opening discard
**Status:** Accepted
**Decision:** A player who is down may add cards and replace jokers in any combination. Going down uses exactly 3-card sets and 4-card straights. One card is turned up after the deal.
**Consequences:** Engine and tests must follow this rule.

### D-022 — Wrap in 13-card rounds, opening joker, engine contracts
**Status:** Accepted
**Decision:** Wrap also applies to 13-card straights. A joker turned up after the deal can be taken. `CONTRACTS.md` is approved, including its assumptions and Vitest for tests.
**Consequences:** The engine is built from `RULES.md` and `CONTRACTS.md`.

### D-023 — Prompt 5 review decisions & joker discard rule (owner approved in chat, 2026-12-27)
**Status:** Accepted (partially supersedes D-022 on opening joker pickup)
**Decisions:**
- Jokers can **only** be picked up from the discard pile when it is the opening discard on the first draw of the round (not a player discard).
- Blocked jokers remain blocked only until reshuffle.
- D-018 timeout after manual pile draw discards the pile-drawn card (`turn.drawnCardId`) if still in hand; if already played to the table, discards a random non-joker from the remaining hand (unless only jokers remain).
- On normal rounds, a 13-card same-suit straight created/extended via `meld`/`addCards` may contain a joker.
- On timeout after taking discard when only `[takenCard, joker]` remain, the joker is discarded.
- Going out by playing multiple last cards in a `meld`/`addCards` is allowed.
- New `ErrorCode`: `'invalidAction'` for malformed runtime actions (`source`, `start`, `end`, unknown `type`).

### D-024 — Server stack
**Status:** Accepted
**Decision:** Cloudflare Workers with Durable Objects: one per room plus one for the public room list, WebSockets, SQLite storage, deployed with `wrangler` by the owner.
**Consequences:** `src/server/` may start. The engine stays free of Cloudflare code.

### D-025 — Games survive restarts
**Status:** Accepted
**Decision:** A game in progress survives a server restart.
**Consequences:** The server saves room and game state after every accepted change, and keeps nothing essential only in memory.

### D-026 — Bot levels
**Status:** Accepted
**Decision:** See RULES 5.7.
**Consequences:** Bots see only what a human player sees.

### D-027 — Bot contract receives public events
**Status:** Accepted
**Decision:** `BotStrategy.choose(view, events)`. The server saves the current round's public events and passes them in.
**Consequences:** Bots hold no essential memory. `src/shared/` changes accordingly.

### D-028 — Build and browser test tools
**Status:** Accepted
**Decision:** Vite for the frontend build, Playwright for browser tests.
**Consequences:** No other build or browser test tool without approval.

### D-029 — Dedicated tests folder
**Status:** Accepted
**Decision:** Tests live in `tests/`, mirroring source paths (`tests/src/<module>/`).
**Consequences:** No test files under `src/`.

### D-030 — Next round
**Status:** Accepted
**Decision:** The next round starts when every player has closed the results screen. Bots and disconnected players count as closed.
**Consequences:** New `continue` client message. The server calls `engine.nextRound`.

### D-031 — Room codes and HTTP routes
**Status:** Accepted
**Decision:** The server generates room codes. `POST /rooms` creates one and `GET /rooms` lists public rooms.
**Consequences:** `listRooms` is removed from `ClientMessage`.

### D-032 — Public room list
**Status:** Accepted
**Decision:** Full and in-progress rooms stay listed; started rooms cannot be joined. A room with no connected human (empty, abandoned or bots only) is delisted.
**Consequences:** Listed rooms carry `joinable`. The saved game is kept and relisted on reconnect.

### D-033 — Turn timer after a disconnect pause
**Status:** Accepted
**Decision:** When a game resumes after pausing for a disconnected player, that player gets a full turn limit. Otherwise a turn has one deadline.
**Consequences:** Table plays and other players' reconnects do not restart the timer.

### D-034 — Finished games leave the public list
**Status:** Accepted
**Decision:** A public room is delisted when its game ends.
**Consequences:** Completes D-032.

### D-035 — Screen priority
**Status:** Accepted
**Decision:** Design for phones first; desktop is also supported.
**Consequences:** Layouts and touch targets are checked on phone sizes first.

### D-036 — Playing cards
**Status:** Accepted
**Decision:** Cards are selected to lay down combinations, and dragged onto combinations already on the table.
**Consequences:** Dragging must work with touch and mouse.

### D-037 — Visual style
**Status:** Accepted
**Decision:** Classic card table with green felt.
**Consequences:** UI work follows this style.

### D-038 — Turn countdown and round results for the UI
**Status:** Accepted
**Decision:** The server sends the time left in the turn and the last round's results. The `view` message carries `turnRemainingMs: number | null` and `lastRound: { winnerId: PlayerId; points: Record<PlayerId, number>; gameWinnerIds: PlayerId[] | null } | null`.
**Consequences:** `turnRemainingMs` is `null` without a turn limit, without an active timer, or when the game is not playing; otherwise it is clamped to `max(0, deadline - now)`. `lastRound` is set when a round ends, carries `gameWinnerIds` only on `gameOver`, is cleared when the next round starts, and is persisted with the room. Both must survive reconnects and restarts.

### D-039 — Card faces
**Status:** Accepted
**Decision:** Cards are drawn in code with CSS/SVG.
**Consequences:** No image deck.

### D-040 — Arranging the hand
**Status:** Accepted
**Decision:** Players drag cards to reorder their hand and also have sort buttons.
**Consequences:** Hand order is client-side only.

### D-041 — Discarding
**Status:** Accepted
**Decision:** A player can drag a card to the discard pile, or select it and press a button.
**Consequences:** Both paths send the same `discard` action.

### D-042 — Joker swap
**Status:** Accepted
**Decision:** A player drags the real card onto the joker on the table.
**Consequences:** The drop sends `replaceJoker`.

### D-043 — Leaving the lobby
**Status:** Accepted
**Decision:** A player who leaves before the game starts frees their seat.
**Consequences:** New `leave` client message. The seat and its token are removed. Player ids stay unique.

### D-044 — Web client hosting
**Status:** Accepted
**Decision:** The web client is hosted on Cloudflare Pages, separately from the server Worker.
**Consequences:** The client reaches the server through a proxy (D-047).

### D-045 — Addresses
**Status:** Accepted
**Decision:** Use the free Cloudflare addresses for now (server on `workers.dev`, client on `pages.dev`).
**Consequences:** No custom domain yet.

### D-046 — Releases
**Status:** Accepted
**Decision:** GitHub Actions deploys on push to the default branch (`master`).
**Consequences:** A push by the owner publishes. Agents still never push or deploy.

### D-047 — Pages forwards /rooms to the Worker
**Status:** Accepted
**Decision:** A Pages Function forwards `/rooms` (HTTP and WebSocket) to the server Worker.
**Consequences:** One address for players; no CORS and no server URL in the client.

### D-048 — Deploy gates
**Status:** Accepted
**Decision:** Type check, unit tests, build and browser tests must pass before GitHub Actions deploys.
**Consequences:** A failing check blocks the release.

### D-049 — Room creation rate limit
**Status:** Accepted
**Decision:** Room creation is rate limited before the game is public.
**Consequences:** Part of the deployment task.

### D-050 — No new combinations after going down
**Status:** Accepted
**Decision:** A player lays down combinations only once, when going down. Later turns only allow adding cards to table combinations and replacing jokers.
**Consequences:** Removes the `meld` action. Supersedes the new-combinations parts of D-014 and D-023.

### D-051 — Joker end is chosen per combination
**Status:** Accepted
**Decision:** Going down stays a single step. When a straight's joker could go at either end, the player is asked for that straight only.
**Consequences:** One straight's choice never restricts another. No server or contract change.

### D-052 — Turn time after a disconnect pause
**Status:** Accepted (supersedes the full new limit in D-033)
**Decision:** A resumed player gets the time they had left, but at least 15 seconds.
**Consequences:** Closes O-012. The time left is saved with the room.

### D-053 — Desktop layout
**Status:** Accepted
**Decision:** On desktop the game table is wide, about 80rem, not the whole screen.
**Consequences:** The phone layout does not change.

### D-054 — Remove a bot in the lobby
**Status:** Accepted
**Decision:** The host can remove an added bot before the game starts, with a `removeBot` message.
**Consequences:** Contract change.

### D-055 — Live public room list
**Status:** Accepted
**Decision:** The server pushes the public room list over a WebSocket whenever it changes.
**Consequences:** Adds `/rooms/live`. No refresh needed.

## Open decisions

- **O-010 Operations:** monitoring, and a custom domain later.

## Decision record format

For each new decision, add:

- ID:
- Date:
- Status: Proposed / Accepted / Rejected / Superseded
- Context:
- Decision:
- Consequences:
- Owner approval:
