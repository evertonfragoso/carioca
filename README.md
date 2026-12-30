# Carioca

Multiplayer Carioca card game (Chilean rules) in TypeScript and React.

## Local development

```
npm install
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Run the worker and the Vite client in separate terminals:

```
npm run dev:server
npm run dev
```

Vite proxies `/rooms` (HTTP and WebSockets) to `http://127.0.0.1:8787`. To run the
Worker on another port, set `CARIOCA_SERVER_URL`.

The Pages Function in `functions/rooms/[[path]].ts` forwards `/rooms` through the
`WORKER` service binding. To check forwarding, the WebSocket game start, and the
room-creation rate limit locally, build first and run:

```
node tests/src/server/verify-pages.mjs
```

With `npm run dev:server` or `wrangler dev -c wrangler.worker.toml` running, you can
also run `npx wrangler pages dev dist`.

## Deployment

Cloudflare Pages hosts the client (`carioca.pages.dev`). A Cloudflare Worker hosts
the game server (`carioca-server`, with Durable Objects and SQLite storage) on
`workers.dev`. The Pages Function forwards `/rooms`, including WebSocket upgrades,
to the Worker through a service binding, so the client uses same-origin `/rooms`
and needs no server URL.

Deployment configuration:

- `wrangler.worker.toml` — Worker entry point, Durable Objects, and the
  `ROOM_RATE_LIMIT` binding (5 room creations per 60 seconds per client IP).
- `wrangler.toml` — Pages project configuration for local `wrangler pages dev`,
  including the local `WORKER` service binding.
- `.github/workflows/deploy.yml` — runs on every push to `master`. It runs
  `npm ci`, type check, unit tests, build, browser tests, then deploys the Worker
  and then Pages. A failed check blocks both deploys.

### One-time owner setup

1. Authenticate Wrangler locally with `npx wrangler login`.
2. Deploy the Worker once so the Pages service binding can target it:
   `npx wrangler deploy -c wrangler.worker.toml`.
3. Create the Pages project:
   `npx wrangler pages project create carioca --production-branch master`.
4. In the Cloudflare dashboard, open **Workers & Pages → carioca → Settings →
   Bindings**. Add a **Service binding** named `WORKER` pointing to the
   `carioca-server` Worker. Add it to Production, and to Preview if preview
   deployments are wanted.
5. Create a Cloudflare API token with account permissions:
   - **Workers Scripts: Edit** (covers Worker scripts and Durable Objects)
   - **Cloudflare Pages: Edit**
   - **Account Settings: Read** (and **User Details: Read** if Wrangler asks for it)
6. Add two GitHub repository secrets:
   - `CLOUDFLARE_API_TOKEN` — the token from step 5.
   - `CLOUDFLARE_ACCOUNT_ID` — from the Cloudflare dashboard or `npx wrangler whoami`.

No Cloudflare credentials are stored in the repository. Secret values belong only
in GitHub Actions secrets.

### Rollback

- **Worker:** in the Cloudflare dashboard, open **Workers & Pages →
  carioca-server → Deployments**, select the previous working deployment, and
  roll back. Durable Object SQLite data is not rolled back with the code.
  Alternatively revert the commit and push to `master` to deploy forward.
- **Pages:** in the Cloudflare dashboard, open **Workers & Pages → carioca →
  Deployments**, select the previous production deployment, and roll back.
  Pushing a revert to `master` also publishes a new production deployment.

### What only a real deploy verifies

Local Wrangler checks cover the Pages Function, service-binding forwarding,
rate limiting, and a WebSocket game start. The following still need a real
Cloudflare deploy to verify: the Pages→Worker binding in production, the
`workers.dev` and `pages.dev` addresses, the real client IP header received
through Pages, production Durable Object hibernation and CPU limits, and the
GitHub Actions secrets and deploy steps.
