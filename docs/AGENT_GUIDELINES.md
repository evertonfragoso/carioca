# Carioca — Agent Guidelines

## 1. Before every action

Clone `github.com/evertonfragoso/carioca` if needed, then `git pull` before every action.

Work only from this repository. Assume no access to any other codebase.

Read before starting:
- `PROJECT.md`, `RULES.md`, `DECISIONS.md`, `CONTRACTS.md`
- `HANDOFF.md`, and `HANDOFF_BOTS.md` or `HANDOFF_SERVER.md` if present
- Your prompt in `TASK_PROMPTS.md`

`RULES.md` wins over `CONTRACTS.md`. A later decision wins over an earlier one.
If a required document is absent, report it. Do not invent its contents.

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

`RULES.md` and accepted entries in `DECISIONS.md` are authoritative. Rules are not repeated here.

Do not infer missing rules from regional variants or other games. If a rule or contract is missing or wrong:
1. Stop before implementing dependent behavior.
2. State the gap and its impact.
3. Offer a default, clearly labeled as a proposal.
4. Wait for owner approval. The owner records decisions in a separate documentation chat.

## 7. Stack and code

- Approved: TypeScript, React, Vite, Vitest, Playwright, Cloudflare Workers with Durable Objects (WebSockets, SQLite, `wrangler`).
- Ask before adding any other framework or dependency.
- Module boundaries and ownership: `CONTRACTS.md` section 1. Changes to `src/shared/` need owner approval.
- Code style: 2-space indentation, class-based structure with centralized reusable logic, advanced but easy to read.
- Tests live in `tests/`, mirroring source paths: `src/engine/x.ts` is tested in `tests/src/engine/x.test.ts`. No test files under `src/`.
- Commands: `npm ci`, `npm run typecheck`, `npm test` (Node 22.13+ or 24+).
- Run `npm install` only to change dependencies, with npm 11 or newer (`npx npm@11 install`). npm 10 strips fields from `package-lock.json`.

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
5. Update `HANDOFF.md` (parallel tasks use the file named in their prompt).
6. Report actual commands and results.
7. Identify anything the owner should review.
8. Deliver changed files as a downloadable zip and propose a commit message.

The owner then reviews the code and runs Graphify locally.

## 11. Git and publishing

- Never commit or push.
- Do not merge branches.
- Do not rewrite Git history.
- Do not deploy or publish releases.
- Do not overwrite unrelated work.
- Do not assume a fixed local output path.

## 12. Definition of done

A task is done only when acceptance criteria are met, relevant tests have been run, the diff is reviewable, documentation and handoff are updated, and remaining limitations are disclosed.
