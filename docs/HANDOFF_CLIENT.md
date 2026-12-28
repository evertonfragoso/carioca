# HANDOFF — Client (Prompt 19)

## Task
Prompt 19: Frontend shell.

## Status
Completed. Not committed or pushed.

## Outcome
- React + Vite client under `src/client/`.
- Home screen: nickname, public/private create-room toggle, join by room code, and public room list with refresh and join.
- Waiting room: room code, seats with host/bot/disconnected tags, host-only add-bot with level selector, and start-game button.
- Minimal game placeholder after the server sends a `view`; the game table remains out of scope for Prompt 20.
- Connection errors use translated server error codes. The secret reconnect token is saved in `localStorage`; page load and unexpected disconnects reconnect with it (three automatic attempts, then manual retry).
- Vite development proxy forwards `/rooms` HTTP and WebSocket traffic to wrangler dev. Target defaults to `http://127.0.0.1:8787` and can be overridden with `CARIOCA_SERVER_URL`.
- Phones-first layout with 390x844 Playwright coverage, touch-sized controls, green-felt styling, and focus-visible outlines.
- All player-facing copy is centralized in `src/client/i18n/es-CL.ts`, including every server error code.

## Files changed
- `index.html` — Vite entry document, no visible text outside `es-CL.ts`.
- `vite.config.ts` — React plugin and `/rooms` HTTP/WebSocket proxy.
- `playwright.config.ts` — Chromium phone viewport (390x844), touch enabled.
- `package.json`, `package-lock.json` — allowed dependencies only: `react`, `react-dom`, `@types/react`, `@types/react-dom`, `vite`, `@vitejs/plugin-react`, `@playwright/test`; dev/build/e2e scripts.
- `tsconfig.json` — React JSX mode and root config files included in type check.
- `.gitignore` — Playwright output directories.
- `src/client/main.tsx` — React root and document title.
- `src/client/App.tsx` — connection lifecycle, saved-token reconnect, protocol messages, error handling.
- `src/client/HomeScreen.tsx` — nickname, create room, join by code, public room list.
- `src/client/WaitingRoomScreen.tsx` — seats, host controls, add bot, start game.
- `src/client/GameScreen.tsx` — minimal "game started" placeholder.
- `src/client/i18n/es-CL.ts` — all Chilean Spanish UI text and error messages.
- `src/client/api.ts` — `POST /rooms` and `GET /rooms` helpers.
- `src/client/session.ts` — validated localStorage session persistence.
- `src/client/styles.css` — phone-first green-felt styles.
- `src/client/vite-env.d.ts` — Vite client types.
- `tests/src/client/i18n.test.ts` — error catalog checks.
- `tests/e2e/shell.spec.ts` — starts wrangler dev and Vite dev, then on a phone viewport creates a room, adds an easy bot, starts the game, reloads, and verifies saved-token reconnection.
- `docs/HANDOFF_CLIENT.md` — this handoff.

## Tests and checks
| Check | Command | Result |
|---|---|---|
| Type check | `npm run typecheck` | Pass |
| Unit tests | `npm test` | Pass (5 files, 86 tests) |
| Build | `npm run build` | Pass |
| Browser test | `npm run test:e2e` | Pass (1 Playwright test, phone viewport, against wrangler dev through Vite proxy) |

Playwright browser prerequisite in this environment: `npx playwright install chromium` was needed after installing `@playwright/test`.

## Decisions and approvals
- No new decisions were required. Implemented D-035 (phones first), D-037 (green felt), and the Prompt 19 text/proxy/dependency constraints.
- Create room uses the fixed default config `{ preset: 'fast', wrap: false, turnLimitSeconds: null }` because config controls were not part of Prompt 19.

## Known limitations and unresolved questions
- Room config (preset, wrap, turn limit) is not editable in the shell yet.
- Only the hidden reconnect token is persisted; no explicit leave-room action or signed-in account flow exists.
- Automatic reconnect stops after three attempts; the user can press `Reintentar`.
- The public list is fetched on Home mount and on manual refresh, not polled live.
- No production hosting or deployment configuration was added.
- The app relies on the Vite dev proxy or same-origin `/rooms` routing in production; no backend URL environment variable for the built app.

## Remaining work
- Prompt 20: game table, card rendering, countdown, round results, drag/touch interactions, and Playwright play-through.
- Expose room configuration (preset, wrap, turn limit) in the UI when scheduled.

## Recommended next task
Prompt 20 (game table), using `docs/HANDOFF_CLIENT.md` and the server `view` fields `turnRemainingMs` and `lastRound`.

## Git state
- Branch: `master`
- Base commit: `305fcff`
- Working tree: modified `.gitignore`, `package.json`, `package-lock.json`, `tsconfig.json`; new client, test, config, and handoff files.
- Commit/push by agent: none.
