# HANDOFF

## Task
Prompt 22: deployment.

## Status
Completed locally. Not committed, pushed, or deployed.

## Outcome
- Added Cloudflare deployment configuration:
  - `wrangler.toml` is now the Pages project config (`name = "carioca"`,
    `pages_build_output_dir = "dist"`, local `WORKER` service binding).
  - `wrangler.worker.toml` holds the Worker config (`carioca-server`, Durable
    Objects, SQLite migrations, and the `ROOM_RATE_LIMIT` binding).
  - `npm run dev:server` and local verification scripts use `wrangler.worker.toml`.
- Added `functions/rooms/[[path]].ts` to forward `/rooms` HTTP and WebSocket
  requests to the Worker through the `WORKER` service binding. It preserves the
  real client IP in `X-Carioca-Client-IP` for HTTP requests.
- Added room creation rate limiting in the Worker: 5 `POST /rooms` requests per
  60 seconds per client IP using the Cloudflare rate limiting binding. Requests
  over the limit return `429` with `Retry-After: 60` and
  `{ "error": "rateLimited" }`.
- Client maps `429` from `POST /rooms` to Chilean Spanish:
  `Demasiadas salas creadas. Espera un minuto e intenta de nuevo.`
- Added `.github/workflows/deploy.yml`: on push to `master`, runs `npm ci`, type
  check, unit tests, build, browser tests, then deploys the Worker and then Pages.
  Cloudflare credentials are passed only to the deploy steps from GitHub secrets.
- Documented owner setup, API token permissions, GitHub secrets, rollback, and
  what only a real deploy can verify in `README.md`.
- Added tests for Worker rate limiting, the Pages Function, and the client
  rate-limit message. Added `tests/src/server/verify-pages.mjs` for local
  Wrangler Pages forwarding checks.

## Files changed
- `wrangler.toml`, `wrangler.worker.toml`, `package.json`, `tsconfig.json`
- `.github/workflows/deploy.yml`
- `functions/rooms/[[path]].ts`
- `README.md`
- `src/server/cf-types.ts`, `src/server/worker.ts`
- `src/client/App.tsx`, `src/client/api.ts`, `src/client/i18n/es-CL.ts`
- `tests/e2e/shell.spec.ts`
- `tests/functions/rooms.test.ts`
- `tests/src/server/worker.test.ts`
- `tests/src/server/lobby-do.test.ts`
- `tests/src/server/verify-wrangler.mjs`
- `tests/src/server/verify-pages.mjs`
- `docs/HANDOFF.md`

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (9 files, 112 tests) |
| Build | `npm run build` | Pass |
| Browser tests | `npm run test:e2e` | Pass (11 tests, 21.2s) |
| Worker live integration | `node tests/src/server/verify-wrangler.mjs` | Pass: room `YXK2FV`, round 1 ended, round 2 restored after restart, reconnect succeeded |
| Pages local forwarding | `node tests/src/server/verify-pages.mjs` | Pass: rate limit enforced per client IP through Pages, different IP allowed, WebSocket game start succeeded |
| Worker dry-run deploy | `npx wrangler deploy -c wrangler.worker.toml --dry-run` | Pass: valid bundle and bindings |
| Pages Functions build | `npx wrangler pages functions build --outfile /tmp/opencode/pages-functions.js` | Pass |

## Contract status
`docs/CONTRACTS.md` section 8 now documents D-049: rate-limited `POST /rooms`
returns `429` with `Retry-After: 60` and `{ "error": "rateLimited" }`. This
matches the Worker and client implementation; no further contract change needed.

## Owner review notes
- The repository uses Git's SHA-256 object format. `actions/checkout@v4`
  initialized a SHA-1 repository and failed with `mismatched algorithms: client
  sha1; server sha256`. Upgraded to `actions/checkout@v6` (SHA-256 init support)
  and kept `fetch-depth: 0`. Only a new push can verify the workflow.
- Changes to `src/client/` were required for the rate-limit message; no other
  client behavior or local development flow changed.
- The production Pages service binding `WORKER → carioca-server` must be added in
  the Cloudflare Pages dashboard once; the root `wrangler.toml` binding supports
  local `wrangler pages dev`. `README.md` documents this with the rest of the
  one-time setup.
- `wrangler.worker.toml` must be used for Worker commands; `npm run dev:server`
  already does this.
- No new dependencies. No deploy, commit, or push performed.

## What only a real deploy can verify
- Production Pages → Worker service binding and the `pages.dev` / `workers.dev`
  addresses.
- The real `CF-Connecting-IP` value received through Pages in production.
- GitHub secrets and the GitHub Actions deploy steps.
- Cloudflare production Durable Object hibernation and CPU limits.

## Still open / not checked
- Production deployment, custom domain, monitoring (O-010).
- O-012: turn timer can be reset by reconnecting.

## Remaining work / recommended next step
Prompt 23. The game is deployed at https://carioca-8dj.pages.dev/.

Bot finding (simulated at 06e8307, current rules): in some `fast` round 6 games, medium and hard bots
never go down. They hoard sets the objective does not need, and the round does not end.

## Repository state
- Branch: `master`, ahead of `origin/master` by 1 commit.
- Working tree: uncommitted Prompt 22 changes only.

Suggested commit message: `feat(deploy): add Cloudflare Pages, Worker, and CI deployment`
