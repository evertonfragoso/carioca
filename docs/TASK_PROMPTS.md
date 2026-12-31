# Carioca — Reusable Agent Task Prompts

Use these prompts with `AGENT_GUIDELINES.md`. Agents must not rely on any other repository or on undocumented implementation details.

## Prompt 0 — Project orientation

Follow `AGENT_GUIDELINES.md` section 1. Do not modify files.

Report what is implemented, what is undecided, risks and blockers, and the smallest sensible next task.

## Prompts 1 to 4 — Completed

Rules, architecture, contracts and the game engine are done. See `RULES.md`, `DECISIONS.md` and `CONTRACTS.md`.

## Prompt 5 — Independent game-engine review

Review the engine against the approved `RULES.md`, `DECISIONS.md`, and contracts.

Do not assume passing tests prove correctness.

Check:
- Objective-dependent discard behavior.
- Crazy/Royal 13-card straight completion.
- Joker limits.
- Draw-pile reshuffling and preservation of the top discard.
- Card conservation.
- Invalid actions and state transitions.
- Round progression and scoring, if implemented.
- Missing tests and edge cases.

Do not change code unless assigned. Report actionable findings with severity, file references, reasoning, and a minimal suggested correction. Clearly distinguish defects from unspecified rules.

## Prompt 6 — Multiplayer backend

Implement the approved multiplayer backend against the engine and protocol contracts.

Potential responsibilities, only where approved:
- Game/session lifecycle.
- Player joining and leaving.
- Turn ownership.
- Server-side action validation.
- Public game-state projection.
- Private player-state delivery.
- Reconnection.
- Persistence.
- Error handling.

Security requirements:
- Never send a player's private hand to another player.
- Never trust client-reported outcomes or legality.
- Validate all client input.
- Enforce actions on the server.
- Protect credentials and reconnect tokens.
- Avoid leaking secrets in public events or logs.

Add tests for legal and illegal actions, concurrent actions where relevant, private-state isolation, disconnects, and reconnects. Do not redesign the game rules or frontend.

## Prompt 7 — Frontend implementation

Implement the player-facing UI using the approved frontend stack and protocol.

All player-facing text must be Chilean Spanish. Keep translations centralized.

Potential responsibilities, according to approved scope:
- Lobby and game entry.
- Player/table display.
- Hand and card selection.
- Drawing and discarding.
- Objective and turn display.
- Playing combinations.
- Round results and score.
- Game completion and rematch.
- Connection and error states.

The server is authoritative. Do not implement game legality solely in the UI. Do not expose private information. Do not introduce another framework. Include responsive and accessible interactions appropriate to the approved scope.

## Prompt 8 — Integration

Integrate the approved engine, backend, and frontend contracts.

First identify contract mismatches. Do not silently redesign shared interfaces; propose changes and obtain approval where necessary.

Test complete game flows, multiple players, legal and illegal actions, private/public state, round transitions, reconnects, and persistence where implemented.

Fix only issues within the assigned integration scope. Update tests, documentation, and `HANDOFF.md`.

## Prompt 9 — QA and security review

Review the current implementation. Run existing tests before proposing changes.

Prioritize:
1. Correctness against approved rules.
2. Server authority.
3. Private-information isolation.
4. Invalid input and illegal actions.
5. Card/state consistency.
6. Multiplayer race conditions.
7. Reconnection and persistence.
8. Browser behavior and responsive UI.
9. Operational and dependency risks.

Classify findings as confirmed defects, potential risks, missing tests, or optional improvements. Do not perform broad refactoring.

## Prompt 10 — One bounded implementation task

Implement this task:

**Objective:** [one specific outcome]

**Scope:** [modules/files/behavior]

**Explicit exclusions:** [what must not change]

**Dependencies:** [approved rules, contracts, and prerequisite tasks]

**Acceptance criteria:** [observable, testable conditions]

Before editing, inspect the relevant code and tests, check current working-tree changes, and identify the smallest coherent implementation.

After editing, run relevant tests, review the diff, update necessary documentation, and update `HANDOFF.md`.

Do not push, merge, deploy, or expand scope. Stop if an unapproved game rule is required.

## Prompt 11 — Diff review

Review the proposed diff independently. Do not rewrite the implementation.

Look for:
- Bugs and regressions.
- Violations of approved rules or contracts.
- Security and privacy weaknesses.
- Missing tests.
- Scope creep.
- Unnecessary dependencies or abstractions.
- Unclear or duplicated logic.

For each finding, report severity, file/location, explanation, reproduction or reasoning, and the smallest suggested correction. If no significant findings exist, state that explicitly.

## Prompt 12 — Handoff

Update `HANDOFF.md` so another agent can continue without rereading the entire conversation.

Include:
- Task and status.
- Objective and outcome.
- Files changed.
- Important implementation details.
- Tests actually run and results.
- Decisions made and approvals.
- Known limitations and unresolved questions.
- Remaining work.
- Recommended next task.
- Current branch/commit and working-tree status, if available.

Be concise. Do not claim tests passed unless they were run.

## Prompt 13 — Engine fixes and bot contract (run first, alone)

Read `AGENT_GUIDELINES.md`, `RULES.md`, `DECISIONS.md`, `CONTRACTS.md`, `HANDOFF.md`.

Scope: `src/engine/`, `src/shared/`, `tests/src/engine/`.
- Fix the open findings in `HANDOFF.md`, tests first.
- Apply D-027 to `BotStrategy` in `src/shared/types.ts`.

Done when tests and type check pass and `HANDOFF.md` is updated.

## Prompt 14 — Bots (parallel with Prompt 15)

Read the same documents as Prompt 13.

Scope: `src/bots/` and `tests/src/bots/` only. Implement the three levels in RULES 5.7 behind `BotStrategy`.
- Bots use only `PlayerView` and public events. Randomness is injected.
- No new dependencies.

Done when seeded full games with 2 to 4 bots finish for every preset, every chosen action is legal,
and tests show each level's described behaviour.
Write the handoff to `docs/HANDOFF_BOTS.md`.

## Prompt 15 — Server (parallel with Prompt 14)

Read the same documents as Prompt 13, plus Prompt 6.

Scope: `src/server/`, `tests/src/server/` and server configuration. This task owns `package.json` changes.
- Cloudflare Workers, one Durable Object per room and one for the public list, WebSockets, SQLite (D-024, D-025).
- Implement `CONTRACTS.md` section 8. Use `BotStrategy` through the interface, with a test stub.
- Allowed new dependency: `wrangler`. Ask before adding others.
- Do not deploy.

Done when Prompt 6 tests pass, including restore after restart and private-hand isolation.
Write the handoff to `docs/HANDOFF_SERVER.md`.

For Prompts 13 to 15: never commit or push. Stop and report any missing rule or contract.

## Prompt 16 — Server fixes and bot wiring

Read the documents listed in `AGENT_GUIDELINES.md` section 1.

Scope: `src/server/`, `src/shared/types.ts`, `tests/`, server configuration, `tsconfig.json`.

- Fix every server finding in `HANDOFF.md`. Tests first.
- Apply D-030 to D-032 and `CONTRACTS.md` section 8.
- Wire the real bots from `src/bots/`. A game must never stall on a bot turn.
- `joinable` is false once the game has started or the room is full.
- Type check `tests/` too.
- No new dependencies. Do not deploy.

Done when tests and type check pass, and a script run against `wrangler dev` with real WebSockets:
creates a room, adds bots, plays past round 1, reconnects with a token, and survives a `wrangler dev` restart.
Keep that script in the repo and report its output. Update `HANDOFF.md`.

Never commit or push. Stop and report any missing rule or contract.

## Prompt 17 — Server review fixes

Read the documents listed in `AGENT_GUIDELINES.md` section 1.

Scope: `src/server/`, `tests/src/server/`.

- Fix findings 1 to 6 of the Prompt 16 review in `HANDOFF.md`, tests first.
- Add `tests/src/server/room-do.test.ts` with fake sockets, alarm and a delayed lobby.
- Apply D-033 and D-034.
- Let `verify-wrangler.mjs` print the `wrangler dev` logs when an environment variable is set.
- No new dependencies. Do not deploy.

Done when tests and type check pass, each finding has a test that failed before its fix,
and `verify-wrangler.mjs` passes. Report its output. Update `HANDOFF.md`, keeping anything still open.

Never commit or push. Stop and report any missing rule or contract.

## Prompt 18 — Countdown and round results (server)

Read the documents listed in `AGENT_GUIDELINES.md` section 1.

Scope: `src/shared/types.ts`, `src/server/`, `tests/src/server/`.

- Add `turnRemainingMs` and `lastRound` to the `view` message, as in `CONTRACTS.md` section 8 (D-038). Tests first.
- Every `view` message carries them, including after a reconnect or restart.
- No new dependencies. Do not deploy.

Done when tests, type check and `verify-wrangler.mjs` pass. Write the handoff to `docs/HANDOFF_SERVER.md`.

## Prompt 19 — Frontend shell (parallel with Prompt 18)

Read the documents listed in `AGENT_GUIDELINES.md` section 1.

Scope: `src/client/`, `tests/src/client/`, `tests/e2e/`, build configuration, `package.json`, `tsconfig.json`.

- React + Vite app. Screens: home (nickname, create room, join by code, public room list) and waiting room
  (seats, add bot with level, start game). Handle connection errors and reconnect with the saved token.
- Phones first (D-035), green felt style (D-037).
- All player-facing text in `src/client/i18n/es-CL.ts`, in Chilean Spanish.
- In development, Vite proxies `/rooms` (HTTP and WebSocket) to `wrangler dev`.
- Allowed new dependencies: `react`, `react-dom`, their `@types`, `vite`, `@vitejs/plugin-react`, `@playwright/test`.
  Ask before adding others.
- Out of scope: the game table, production hosting, deployment.

Done when type check and tests pass, and a Playwright test creates a room, adds a bot and starts a game
against `wrangler dev` on a phone viewport. Write the handoff to `docs/HANDOFF_CLIENT.md`.

For Prompts 18 and 19: never commit or push. Stop and report any missing rule or contract.

## Prompt 20 — Game table (after Prompts 18 and 19)

Read the documents listed in `AGENT_GUIDELINES.md` section 1, and `HANDOFF_CLIENT.md`.

Scope: `src/client/`, `tests/src/client/`, `tests/e2e/`.

- Table: hand, draw and discard piles, table combinations, players with card counts and scores,
  current round objective, turn indicator and countdown (D-038).
- Draw by tapping a pile. Discard by dragging to the discard pile or select and button (D-041).
- Select cards to go down or lay new combinations; drag cards onto table combinations (D-036).
- Drag the real card onto a joker to swap it (D-042). If both ends are free, ask the player which end.
- Reorder the hand by dragging, plus sort buttons (D-040).
- Round results with a button that sends `continue`, then the final results with the winners.
- Drawn cards (D-039). Phones first (D-035). Dragging uses pointer events so it works with touch.
- All text in `es-CL.ts`, including error codes. The server decides legality; show its errors.
- No new dependencies. Do not deploy.

Done when type check and tests pass, and a Playwright test on a phone viewport plays against a bot
from the deal to the next round. Write the handoff to `docs/HANDOFF_CLIENT.md`.

Never commit or push. Stop and report any missing rule or contract.

## Prompt 21 — Host options

Read the documents listed in `AGENT_GUIDELINES.md` section 1, and `HANDOFF_CLIENT.md`.

Scope: `src/client/`, `tests/src/client/`, `tests/e2e/`.

- Before creating a room, the host chooses preset (`fast`, `normal`, `long`), wrap (default off)
  and turn limit (default off; a number of seconds when on).
- When replacing a disconnected player, the host chooses the bot level.
- Add browser tests for: a non-default room with a countdown, dragging a card onto a table
  combination, and a joker swap.
- All text in `es-CL.ts`. No new dependencies. No contract changes. Do not deploy.

Done when type check, unit tests and browser tests pass. Update `HANDOFF_CLIENT.md`.

Never commit or push. Stop and report any missing rule or contract.

## Prompt 22 — Deployment

Read the documents listed in `AGENT_GUIDELINES.md` section 1.

Scope: deployment configuration, `.github/workflows/`, the Pages Function, `src/server/`,
`tests/`, `README.md`.

- Deploy the client to Cloudflare Pages and the server as a Worker (D-044, D-045).
- A Pages Function forwards `/rooms`, including WebSocket upgrades, to the Worker through a
  service binding (D-047). The client code and local development keep working unchanged.
- Rate limit `POST /rooms` in the Worker with the Cloudflare rate limiting binding (D-049):
  5 per 60 seconds per client IP. Check that the real client IP survives the Pages forwarding.
  The client shows a Chilean Spanish message when limited; report any contract change needed.
- GitHub Actions on push to `master`: `npm ci`, type check, unit tests, build, browser tests,
  then deploy the Worker, then Pages (D-046, D-048). Secrets come from GitHub only.
- Document the owner's one-time setup in `README.md`: Pages project, API token permissions,
  GitHub secrets, and how to roll back.
- No new dependencies. Do not deploy or push.

Done when all checks pass locally and the Pages forwarding is verified with `wrangler` in local mode,
including a WebSocket game start. State what only a real deploy can verify. Update `HANDOFF.md`.

Never commit or push. Stop and report any missing rule or contract.

## Prompt 23 — No new combinations after going down, and bot hoarding

Read the documents listed in `AGENT_GUIDELINES.md` section 1.

Scope: `src/engine/`, `src/bots/`, `src/shared/`, `src/server/`, `src/client/`, `tests/`.

- Apply D-050, tests first: remove the `meld` action everywhere (types, validation, engine, bots,
  client button and text). `addCards` and `replaceJoker` stay. A `meld` message gets `invalidAction`.
- Fix medium and hard bots hoarding cards the current objective does not need. Reproduce first:
  seeded `fast` games with 2 and 4 bots, at least 30 seeds per level, currently stall in round 6.
- After both changes, every seeded game must finish. If one cannot because of the rules,
  stop and report it. Do not invent a rule.
- No new dependencies. Do not deploy.

Done when type check, unit tests, build and browser tests pass. Update `HANDOFF.md`.

Never commit or push. Stop and report any missing rule or contract.

## Prompt 24 — Joker choice per combination

Read the documents listed in `AGENT_GUIDELINES.md` section 1.

Scope: `src/client/`, `tests/src/client/`, `tests/e2e/`.

Bug: the chosen joker end is applied to every straight (`buildGoDownCombos` in `src/client/game.ts`).

- Regression test first. `fast` round 8, wrap off, select: 6-7-8-9 hearts, 2-4-5 diamonds,
  7-8-9 clubs and 2 jokers. Going down must work with either club joker end.
- Ask for the joker end only for each straight where both ends are valid, one at a time,
  showing that straight's cards (D-051). Other straights keep their joker where it is.
- Cancel sends nothing and keeps the selection.
- Cover two ambiguous straights with different choices.
- Text in `es-CL.ts`. No server or contract changes. No new dependencies. Do not deploy.

Done when type check, unit tests, build and browser tests pass. Update `HANDOFF.md`.

Never commit or push. Stop and report any missing rule or contract.

## Prompt 25 — Timer, bot removal and live room list (parallel with Prompt 26)

Read the documents listed in `AGENT_GUIDELINES.md` section 1. Work on your own branch.

Scope: `src/server/`, `src/shared/`, `src/client/` except `GameScreen.tsx` and `styles.css`,
Pages forwarding, `tests/` except `tests/e2e/desktop.spec.ts`.

Tests first.
- D-052: after a disconnect pause, resume with the time left, at least 15 seconds. Survives a restart.
  Reconnecting must never add time beyond that.
- D-054: `removeBot`, host only, before the game starts. A button per added bot in the lobby.
  Seat ids must stay unique after removing a bot and adding or joining again.
- D-055: `/rooms/live` WebSocket on the lobby Durable Object, using the hibernation handler methods.
  The home screen updates without refresh and reconnects if the socket drops.
  Verify it through `wrangler dev` and through the Pages forwarding.
- Reuse existing CSS classes. Text in `es-CL.ts`. No new dependencies. Do not deploy.

Done when type check, unit tests, build and browser tests pass. Update `HANDOFF_SERVER.md`.

## Prompt 26 — Desktop layout (parallel with Prompt 25)

Read the documents listed in `AGENT_GUIDELINES.md` section 1. Work on your own branch.

Scope: `src/client/GameScreen.tsx`, `src/client/styles.css`, `tests/e2e/desktop.spec.ts`.

- D-053: on wide screens the game table uses about 80rem, with opponents, piles, table combinations
  and hand laid out to use the width. Other screens stay as they are.
- The phone layout (390px and 320px) must not change.
- Drag and drop must work with a mouse. No new dependencies. Do not deploy.

Done when type check, unit tests, build and browser tests pass, including a 1440px desktop test
with no horizontal scroll. Update `HANDOFF_CLIENT.md`.

For Prompts 25 and 26: never commit or push. Stop and report any missing rule or contract.
