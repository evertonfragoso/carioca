# Carioca — Agent Guidelines

## 1. Start from this project, not another repository

Carioca is a greenfield project. Assume you have no access to Escova or any other previous codebase. Do not refer to an old branch, inherited architecture, existing source files, or undocumented prior behavior.

Read the relevant Carioca project documents before starting:
- `PROJECT.md`
- `RULES.md`
- `DECISIONS.md`
- `HANDOFF.md`, if present
- The task-specific specification and contracts, if present

If a required document is absent, report that fact. Do not invent its contents.

## 2. Authority

The project owner is the final authority on:
- Game rules.
- Product scope.
- Technical stack and architecture.
- Acceptance criteria.
- Approval of significant changes.
- Publishing and deployment.

A proposal is not an approved decision. Record approved decisions in `DECISIONS.md`.

## 3. Available skills

All agents are expected to have:
- **Caveman:** concise communication, economical context use, and compact handoffs.
- **Ponytail:** minimal implementation; avoid unnecessary dependencies, abstractions, and over-engineering.
- **i-have-adhd:** clear priorities, manageable steps, explicit blockers, and concrete next actions.

Use relevant skills without loading unrelated material into every task. Do not install additional skills or tools without approval.

Graphify is available locally to the owner, not necessarily to agents. The owner reviews code and runs the local Graphify update after each completed task. Do not edit generated Graphify output.

## 4. Communication and cost

- Be concise, direct, and factual.
- Do not repeat context already present in project documents.
- Inspect only the code and documentation needed for the assigned task.
- Avoid redundant tests and unnecessary repository-wide exploration.
- Report blockers and rule ambiguities promptly.
- Prefer small tasks with testable outcomes.
- Do not fabricate test results or claim a command ran if it did not.

## 5. Language

- Code, identifiers, comments, technical documentation, and handoffs: English.
- Player-facing UI: Chilean Spanish.
- Keep translations centralized.
- Keep game rules out of presentation-only code.

## 6. Rules are explicit, not inferred

`RULES.md` and accepted entries in `DECISIONS.md` are authoritative.

Important confirmed rules:
- Every ordinary turn requires exactly one discard, including in normal rounds, Crazy Straight, and Royal Straight. Drawing a 13th card does not waive the discard requirement.
- Crazy Straight and Royal Straight require a complete 13-card straight. A player keeps and lays down all 13 cards only when that straight is complete; laying it down wins the round. These rounds do not have a general no-discard exception.
- At most one joker in a set.
- At most one joker in a straight.
- When the draw pile is exhausted, reshuffle the discard pile while preserving its top card.

Do not infer missing rules from regional variants or other games. If a missing rule affects implementation:
1. Stop before implementing dependent behavior.
2. State the ambiguity.
3. Explain the implementation impact.
4. Offer a proposed default and reason, clearly labeled as a proposal.
5. Wait for owner approval.

## 7. Technical approach

TypeScript and React are approved. The server stack is not; do not begin server implementation until the owner approves it and the architecture.

When asked to propose a stack:
- Prefer simple, mature, low-cost technology.
- Consider free-tier constraints.
- Minimize dependencies and operational complexity.
- Explain trade-offs briefly.
- Record the owner's approved choice in `DECISIONS.md` and `PROJECT.md`.

Once approved, follow the documented architecture and contracts. Do not introduce a second framework or major dependency without justification and approval.

## 8. Engineering practices

Use practices that improve correctness without creating process overhead:

### Test-driven development
For behavior changes, add or identify a test, implement the smallest change, and run relevant tests.

### Contract-first parallel work
Before agents work in parallel, define data shapes, module boundaries, event names, and ownership. Avoid overlapping file ownership.

### Independent review
At important milestones, use a separate review for game-rule correctness, security, missing edge cases, regressions, and complexity.

### Property-based testing
Use for high-value invariants such as card conservation, legal combinations, scoring, and state transitions when the benefit justifies the setup. Do not add a dependency just to use the technique.

## 9. Task boundaries

Every implementation task must define:
- Objective.
- Scope.
- Likely files/modules.
- Dependencies and approved contracts.
- Explicit exclusions.
- Acceptance criteria.
- Required tests.

Do not expand scope silently. Report adjacent problems separately.

## 10. Required task completion

Before reporting completion:
1. Review the diff.
2. Run relevant tests and checks.
3. Confirm no unrelated changes.
4. Update relevant documentation.
5. Update `HANDOFF.md`.
6. Report actual commands and results.
7. Identify anything the owner should review.

The owner then reviews the code and runs Graphify locally.

## 11. Git and publishing

- Do not push to GitHub.
- Do not merge branches.
- Do not rewrite Git history.
- Do not deploy or publish releases.
- Do not overwrite unrelated work.
- Do not assume a fixed local output path.

## 12. Definition of done

A task is done only when acceptance criteria are met, relevant tests have been run, the diff is reviewable, documentation and handoff are updated, and remaining limitations are disclosed.
