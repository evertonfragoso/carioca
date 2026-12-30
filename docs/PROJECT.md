# Carioca — Project Definition

## 1. Project identity

**Project name:** Carioca
**Product:** A multiplayer implementation of the Carioca card game.
**Starting point:** A new, independent project built from scratch.

This project does not depend on, inherit code from, or require access to the Escova repository. Agents must assume they have no access to any previous repository, branch, source files, documentation, or implementation.

The project owner is the final authority on product scope, game rules, technical choices, and acceptance of completed work. The owner reviews code before integrating or publishing it.

## 2. Product goal

Build a reliable, understandable, multiplayer Carioca game with:
- Correct implementation of the owner-approved Carioca rules.
- A clear player experience on supported screen sizes.
- Reliable multiplayer game flow and reconnection behavior.
- Server-authoritative game state and protection of private player information.
- Automated tests for rules, state transitions, multiplayer behavior, and important user flows.

Do not add features merely because they are common in other card games. The approved requirements and rules in this project are authoritative.

## 3. Project status and scope

Order of work:
1. Game rules: done.
2. Architecture and contracts: done.
3. Game engine: done and reviewed; open findings are in `HANDOFF.md`.
4. Bots: done. Multiplayer server: written, not yet working; see `HANDOFF.md`.
5. Player-facing interface.
6. End-to-end integration and quality assurance: done. Deployed at https://carioca-8dj.pages.dev/.

Accounts are not part of the first release.

## 4. Technical direction

Approved: **TypeScript** (engine and app), **React** (frontend) and **Vitest** (tests).
Server: **Cloudflare Workers + Durable Objects** (WebSockets, SQLite storage, `wrangler` deploys).
Tooling: **Vite** (build), **Playwright** (browser tests).

Prefer mature, low-cost or free-tier-friendly options.

## 5. Language and localization

- Source code, identifiers, comments, technical documentation, and agent handoffs: English.
- All player-facing interface text: Chilean Spanish.
- Keep player-facing text in a centralized localization structure.
- Do not scatter hard-coded translated strings through game logic or UI components.
- Do not translate internal identifiers, protocol fields, or code symbols.

## 6. Core game concepts

The application must support a Carioca game consisting of multiple rounds. Players complete the objective for the current round using cards. Some objectives require combinations such as sets or straights.

The game must distinguish at least:
- The current round and its objective.
- Each player's hand.
- The draw pile.
- The discard pile.
- Cards and combinations played by each player.
- Turn ownership and legal actions.
- Round completion and scoring.
- Overall game completion.

Round presets, definitions, scoring and player limits are specified in `RULES.md`. Do not infer them from another game called Carioca.

## 7. Confirmed discard rule and 13-card round objectives

Players must discard one card at the end of every turn, including in the Crazy Straight and Royal Straight rounds. This requirement also applies after drawing a 13th card.

Crazy Straight and Royal Straight are objectives that require a 13-card straight. They do not create a general 13-card hand exception. A player may keep and lay down all 13 cards only when they have completed the required 13-card straight; laying down that complete straight wins the round.

The game engine must enforce the end-of-turn discard rule on ordinary turns and recognize the completed 13-card straight as the round-winning play. Do not implement a blanket no-discard mode for either objective.

## 8. Agent and tool policy

The following skills are available to all agents:
- **Caveman:** concise communication, efficient context use, and compact handoffs.
- **Ponytail:** minimal solutions, avoiding over-engineering, unnecessary abstractions, and needless dependencies.
- **i-have-adhd:** clear priorities, manageable task sizes, explicit next steps, and structured progress.

**Graphify** is available locally on the owner's PC. The owner runs its local update command after reviewing each completed task. Agents must not assume Graphify is available to them and must not manually edit generated Graphify output.

Do not install additional tools, plugins, or skills without approval.

## 9. Owner review and task cycle

For each bounded task:
1. Agent inspects only the context and files needed for the assignment.
2. Agent implements the agreed scope.
3. Agent runs relevant tests and checks.
4. Agent reviews its own diff for unrelated changes and unnecessary complexity.
5. Agent updates `HANDOFF.md`.
6. Owner reviews the written code.
7. Owner runs the local Graphify update.
8. The next task begins using the updated repository and handoff.

Agents must not push to a remote repository, merge branches, deploy, or publish releases unless explicitly authorized.

Do not assume a particular local filesystem path is available. If an artifact must be delivered, use a location supported by the current environment and report the exact location.

## 10. Definition of done

A task is complete only when:
- Its acceptance criteria are met.
- Relevant tests have actually been run and their results reported.
- The change is within the assigned scope.
- The diff has been reviewed.
- Relevant technical documentation is updated.
- `HANDOFF.md` is updated.
- Known limitations and unresolved decisions are disclosed.

A successful build alone does not establish that a task is complete.
