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

## Open decisions

The following decisions are not yet approved. Agents must not treat a suggestion as a confirmed decision.

### O-001 — Technical stack
**Status:** Open
Choose runtime, language, frontend, backend, real-time communication, persistence, testing, and deployment approach.

### O-002 — Full round schedule
**Status:** Open
Confirm every round and its objective, including the exact definitions of Crazy Straight and Royal Straight.

### O-003 — Player count and seating
**Status:** Open
Confirm supported player counts, team/individual play, seating, and turn order.

### O-004 — Deck composition
**Status:** Open
Confirm deck count, jokers, ranks, suits, and ace behavior.

### O-005 — Combination definitions
**Status:** Open
Confirm exact set and straight definitions and all joker-placement rules beyond the one-joker limit.

### O-006 — Discard pickup rules
**Status:** Open
Confirm eligibility, quantity, and restrictions when picking up from the previous player's discard.

### O-007 — Round completion
**Status:** Open
Confirm laying down, adding cards to combinations, going out, and special completion conditions.

### O-008 — Scoring and winner
**Status:** Open
Confirm card values, penalties, bonuses, ties, and overall game completion.

### O-009 — Accounts, persistence, and reconnection
**Status:** Open
Confirm whether accounts are required, what game state is persisted, and how disconnects and restarts are handled.

### O-010 — Deployment and operations
**Status:** Open
Confirm hosting, domain, environment configuration, backups, monitoring, and release process.

## Decision record format

For each new decision, add:

- ID:
- Date:
- Status: Proposed / Accepted / Rejected / Superseded
- Context:
- Decision:
- Consequences:
- Owner approval:
