# Carioca — Reusable Agent Task Prompts

Use these prompts with `AGENT_GUIDELINES.md`. Carioca is greenfield: agents must not rely on a previous repository, or undocumented implementation details.

## Prompt 0 — Project orientation

Read:
- `AGENT_GUIDELINES.md`
- `PROJECT.md`
- `RULES.md`
- `DECISIONS.md`
- `HANDOFF.md`, if present

Inspect only the current Carioca project.

Do not modify files.

Report:
1. What is already implemented.
2. What is documented and approved.
3. What remains undecided.
4. Risks, blockers, and missing contracts.
5. The smallest sensible next task.

Do not assume an external or previous repository exists.

## Prompt 1 — Rules clarification and specification

Objective: turn the owner's confirmed game rules into a complete, testable specification.

Use `RULES.md` and `DECISIONS.md` as the starting point.

Do not invent rules. Identify each missing rule that blocks implementation, explain its impact, and ask the owner for a decision. Keep confirmed rules separate from proposals.

Deliver an updated rules specification and a concise list of unresolved owner questions. Do not implement the game engine in this task.

## Prompt 2 — Technical architecture proposal

The project is greenfield and its stack has not yet been approved.

Propose a minimal architecture suitable for a multiplayer Carioca game, considering:
- Free-tier and low-cost operation.
- Server-authoritative rules.
- Private player hands and public game state.
- Real-time multiplayer.
- Persistence requirements, once confirmed.
- Automated testing.
- Maintainability and low dependency count.

Compare only a small number of viable options. Recommend one and explain trade-offs. Do not install dependencies or begin implementation. Wait for owner approval and then record the approved stack in `DECISIONS.md` and `PROJECT.md`.

## Prompt 3 — Contracts and implementation plan

Using the approved rules and technical stack, define:
- Core domain models.
- Game-state lifecycle.
- Engine interfaces.
- Server/client boundaries.
- Network event contracts.
- Validation and error model.
- Persistence boundaries.
- Test strategy.
- File/module ownership for parallel agents.

Do not create speculative abstractions. Do not implement features. Identify unresolved dependencies and obtain approval where needed.

## Prompt 4 — Game engine implementation

Implement the approved pure game engine against the approved rules and contracts.

Prioritize:
- Card/deck representation.
- Combination validation.
- Objective validation.
- Legal action validation.
- Drawing and discarding.
- Objective-dependent turn completion.
- Round progression.
- Scoring, once fully specified.
- Game completion, once fully specified.

Mandatory confirmed behavior:
- Every ordinary turn requires exactly one discard, including in normal rounds, Crazy Straight, and Royal Straight. Drawing a 13th card does not waive this requirement.
- Crazy Straight and Royal Straight require a complete 13-card straight. A player keeps and lays down all 13 cards only when that straight is complete; laying it down wins the round. There is no blanket no-discard exception.
- At most one joker in a set.
- At most one joker in a straight.
- When the draw pile is exhausted, reshuffle the discard pile while preserving the top discard card.

Do not invent unspecified rules. Stop and ask the owner when a missing rule affects behavior.

Keep the engine independent of UI and transport layers. Add focused tests for valid, invalid, boundary, and invariant cases. Update the handoff.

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

Scope: `src/engine/`, `src/shared/`.
- Fix the open findings in `HANDOFF.md`, tests first.
- Apply D-027 to `BotStrategy` in `src/shared/types.ts`.

Done when tests and type check pass and `HANDOFF.md` is updated.

## Prompt 14 — Bots (parallel with Prompt 15)

Read the same documents as Prompt 13.

Scope: `src/bots/` only. Implement the three levels in RULES 5.7 behind `BotStrategy`.
- Bots use only `PlayerView` and public events. Randomness is injected.
- No new dependencies.

Done when seeded full games with 2 to 4 bots finish for every preset, every chosen action is legal,
and tests show each level's described behaviour.
Write the handoff to `docs/HANDOFF_BOTS.md`.

## Prompt 15 — Server (parallel with Prompt 14)

Read the same documents as Prompt 13, plus Prompt 6.

Scope: `src/server/` and its configuration. This task owns `package.json` changes.
- Cloudflare Workers, one Durable Object per room and one for the public list, WebSockets, SQLite (D-024, D-025).
- Implement `CONTRACTS.md` section 8. Use `BotStrategy` through the interface, with a test stub.
- Allowed new dependency: `wrangler`. Ask before adding others.
- Do not deploy.

Done when Prompt 6 tests pass, including restore after restart and private-hand isolation.
Write the handoff to `docs/HANDOFF_SERVER.md`.

For Prompts 13 to 15: never commit or push. Stop and report any missing rule or contract.
