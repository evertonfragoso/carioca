import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import type {
  Card,
  ClientMessage,
  Combination,
  PlayerView,
  Rank,
  RoomInfo,
  Suit,
} from '../../src/shared/types.js';

test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

let webProcess: ChildProcess | null = null;
let webUrl = '';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function collectLogs(child: ChildProcess): () => string {
  let logs = '';
  child.stdout?.on('data', (chunk) => {
    logs += String(chunk);
  });
  child.stderr?.on('data', (chunk) => {
    logs += String(chunk);
  });
  return () => logs;
}

async function waitForUrl(url: string, timeoutMs: number, logs: () => string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server is not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}\n${logs().slice(-2000)}`);
}

async function stopProcess(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null || child.pid === undefined) return;
  const killGroup = (signal: 'SIGTERM' | 'SIGKILL') => {
    try {
      process.kill(-child.pid!, signal);
    } catch {
      // Process group already gone.
    }
  };
  killGroup('SIGTERM');
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      killGroup('SIGKILL');
      resolve();
    }, 3_000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test.beforeAll(async () => {
  const webPort = await freePort();
  webProcess = spawn(
    'npx',
    ['vite', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort', '--bypass-lock'],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  webProcess.stderr?.on('data', () => {});
  const webLogs = collectLogs(webProcess);
  webUrl = `http://127.0.0.1:${webPort}`;
  await waitForUrl(webUrl, 30_000, webLogs);
});

test.afterAll(async () => {
  await stopProcess(webProcess);
});

function card(id: string, rank: Rank, suit: Suit): Card {
  return { id, joker: false, rank, suit };
}

function mockRoom(): RoomInfo {
  return {
    code: 'TEST01',
    isPublic: false,
    hostId: 'p0',
    seats: [
      { id: 'p0', nickname: 'Ana', bot: null, connected: true },
      { id: 'p1', nickname: 'Beto', bot: null, connected: true },
    ],
  };
}

function mockView(hand: Card[], table: Combination[]): PlayerView {
  return {
    you: 'p0',
    hand,
    players: [
      { id: 'p0', handCount: hand.length, wentDown: true, score: 0 },
      { id: 'p1', handCount: 12, wentDown: false, score: 0 },
    ],
    status: 'playing',
    config: { preset: 'fast', wrap: false, turnLimitSeconds: null },
    roundIndex: 5,
    turn: { playerId: 'p0', number: 3, phase: 'play', takenCardId: null },
    discardTop: card('d2', 2, 'clubs'),
    drawCount: 50,
    table,
    version: 1,
  };
}

async function openMockGame(
  page: Page,
  room: RoomInfo,
  view: PlayerView,
): Promise<ClientMessage[]> {
  const received: ClientMessage[] = [];
  await page.addInitScript(() => {
    localStorage.setItem(
      'carioca.session',
      JSON.stringify({ code: 'TEST01', nickname: 'Ana', token: 'tok', playerId: 'p0' }),
    );
  });
  await page.routeWebSocket(/\/rooms\/TEST01\/ws$/, (ws) => {
    ws.onMessage((message) => {
      const parsed = JSON.parse(String(message)) as ClientMessage;
      received.push(parsed);
      if (parsed.type === 'joinRoom') {
        ws.send(JSON.stringify({ type: 'joined', playerId: 'p0', token: 'tok' }));
        ws.send(JSON.stringify({ type: 'room', room }));
        ws.send(
          JSON.stringify({
            type: 'view',
            view,
            events: [],
            turnRemainingMs: null,
            lastRound: null,
          }),
        );
      }
    });
  });
  await page.goto(webUrl);
  await expect(page.getByRole('heading', { name: 'Mesa de juego' })).toBeVisible();
  return received;
}

test('lays out the game table on a 1440px desktop without horizontal scroll', async ({
  page,
}) => {
  const combo: Combination = {
    id: 'c1',
    kind: 'set',
    rank: 5,
    cards: [card('h5', 5, 'hearts'), card('d5', 5, 'diamonds'), card('c5', 5, 'clubs')],
  };
  const hand = [
    card('s5', 5, 'spades'),
    card('h2', 2, 'hearts'),
    card('h3', 3, 'hearts'),
    card('h4', 4, 'hearts'),
    card('h6', 6, 'hearts'),
    card('h7', 7, 'hearts'),
    card('h8', 8, 'hearts'),
    card('h9', 9, 'hearts'),
    card('h10', 10, 'hearts'),
    card('h11', 11, 'hearts'),
    card('h12', 12, 'hearts'),
    card('h13', 13, 'hearts'),
  ];
  const received = await openMockGame(page, mockRoom(), mockView(hand, [combo]));

  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBe(true);

  const appBox = await page.locator('.app').boundingBox();
  const playersBox = await page.locator('.players-panel').boundingBox();
  const tableBox = await page.locator('.table-panel').boundingBox();
  const handBox = await page.locator('.hand-panel').boundingBox();
  expect(appBox).not.toBeNull();
  expect(playersBox).not.toBeNull();
  expect(tableBox).not.toBeNull();
  expect(handBox).not.toBeNull();

  // About 80rem wide.
  expect(appBox!.width).toBeGreaterThan(1260);
  expect(appBox!.width).toBeLessThanOrEqual(1280);
  // Opponents beside the table.
  expect(tableBox!.x).toBeGreaterThan(playersBox!.x + playersBox!.width - 1);
  expect(Math.abs(tableBox!.y - playersBox!.y)).toBeLessThan(2);
  // Hand spans the width below both.
  expect(handBox!.width).toBeGreaterThan(1000);
  expect(handBox!.y).toBeGreaterThan(playersBox!.y + playersBox!.height - 1);
  const drawPileBox = (await page.locator('.piles .pile').nth(0).boundingBox())!;
  const discardPileBox = (await page.locator('.piles .pile').nth(1).boundingBox())!;
  expect(discardPileBox.x).toBeGreaterThan(drawPileBox.x + drawPileBox.width - 1);
  expect(Math.abs(discardPileBox.y - drawPileBox.y)).toBeLessThan(2);

  const sourceCard = page.locator('[data-hand-card="s5"]');
  await sourceCard.scrollIntoViewIfNeeded();
  const source = (await sourceCard.boundingBox())!;
  const target = (await page.locator('[data-drop="combo"][data-combo-id="c1"]').boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
  await page.mouse.up();

  await expect.poll(() => received.some((message) => message.type === 'action')).toBe(true);
  expect(received.find((message) => message.type === 'action')).toEqual({
    type: 'action',
    version: 1,
    action: { type: 'addCards', comboId: 'c1', cardIds: ['s5'], end: 'high' },
  });
});

test('uses the wider layout on the lobby and waiting room', async ({ page }) => {
  await page.route('**/rooms', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"rooms":[]}' }),
  );
  await page.goto(webUrl);
  await expect(page.getByRole('heading', { name: 'Crear sala' })).toBeVisible();

  const lobbyFits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(lobbyFits).toBe(true);
  const lobbyBox = await page.locator('.app').boundingBox();
  expect(lobbyBox).not.toBeNull();
  expect(lobbyBox!.width).toBeGreaterThan(1260);
  expect(lobbyBox!.width).toBeLessThanOrEqual(1280);
  const createBox = (await page.locator('.home-screen > .panel').nth(1).boundingBox())!;
  const joinBox = (await page.locator('.home-screen > .panel').nth(2).boundingBox())!;
  expect(joinBox.x).toBeGreaterThan(createBox.x + createBox.width - 1);
  expect(Math.abs(joinBox.y - createBox.y)).toBeLessThan(2);

  await page.evaluate(() => {
    localStorage.setItem(
      'carioca.session',
      JSON.stringify({ code: 'TEST01', nickname: 'Ana', token: 'tok', playerId: 'p0' }),
    );
  });
  await page.routeWebSocket(/\/rooms\/TEST01\/ws$/, (ws) => {
    ws.onMessage((message) => {
      const parsed = JSON.parse(String(message)) as ClientMessage;
      if (parsed.type === 'joinRoom') {
        ws.send(JSON.stringify({ type: 'joined', playerId: 'p0', token: 'tok' }));
        ws.send(JSON.stringify({ type: 'room', room: mockRoom() }));
      }
    });
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible();

  const waitingFits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(waitingFits).toBe(true);
  const waitingBox = await page.locator('.app').boundingBox();
  expect(waitingBox).not.toBeNull();
  expect(waitingBox!.width).toBeGreaterThan(1260);
  const seatsBox = (await page.locator('.waiting-screen > .panel').nth(1).boundingBox())!;
  const controlsBox = (await page.locator('.waiting-screen > .panel').nth(2).boundingBox())!;
  expect(controlsBox.x).toBeGreaterThan(seatsBox.x + seatsBox.width - 1);
  expect(Math.abs(controlsBox.y - seatsBox.y)).toBeLessThan(2);
});
