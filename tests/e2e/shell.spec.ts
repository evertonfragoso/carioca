import { expect, test, type Locator, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  Card,
  ClientMessage,
  Combination,
  PlayerView,
  Rank,
  RoomInfo,
  Suit,
} from '../../src/shared/types.js';

let apiProcess: ChildProcess | null = null;
let webProcess: ChildProcess | null = null;
let persistDir = '';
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
  persistDir = mkdtempSync(join(tmpdir(), 'carioca-e2e-'));
  const apiPort = await freePort();
  const webPort = await freePort();

  apiProcess = spawn(
    'npx',
    [
      'wrangler',
      'dev',
      '-c',
      'wrangler.worker.toml',
      '--port',
      String(apiPort),
      '--persist-to',
      persistDir,
      '--show-interactive-dev-session=false',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  const apiLogs = collectLogs(apiProcess);
  await waitForUrl(`http://127.0.0.1:${apiPort}/rooms`, 30_000, apiLogs);

  webProcess = spawn(
    'npx',
    ['vite', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort', '--bypass-lock'],
    {
      env: { ...process.env, CARIOCA_SERVER_URL: `http://127.0.0.1:${apiPort}` },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    },
  );
  const webLogs = collectLogs(webProcess);
  webUrl = `http://127.0.0.1:${webPort}`;
  await waitForUrl(webUrl, 30_000, webLogs);
});

test.afterAll(async () => {
  await stopProcess(webProcess);
  await stopProcess(apiProcess);
  if (persistDir) rmSync(persistDir, { recursive: true, force: true });
});

function card(id: string, rank: Rank, suit: Suit): Card {
  return { id, joker: false, rank, suit };
}

function joker(id: string): Card {
  return { id, joker: true };
}

function mockRoom(p1Connected = true): RoomInfo {
  return {
    code: 'TEST01',
    isPublic: false,
    hostId: 'p0',
    seats: [
      { id: 'p0', nickname: 'Ana', bot: null, connected: true },
      { id: 'p1', nickname: 'Beto', bot: null, connected: p1Connected },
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

async function dragWithPointer(page: Page, source: Locator, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await source.scrollIntoViewIfNeeded();
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();
  await page.mouse.move(sourceBox!.x + sourceBox!.width / 2, sourceBox!.y + sourceBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
}

test('creates a room, adds a bot, starts a game and reconnects with the saved token', async ({ page }) => {
  await page.goto(webUrl);

  await expect(page.getByRole('heading', { name: 'Carioca' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Salas públicas' })).toBeVisible();

  await page.getByLabel('Apodo').fill('Ana');
  await page.getByLabel('Sala pública').check();
  await page.getByRole('button', { name: 'Crear sala' }).click();

  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible();
  await expect(page.getByText('Ana', { exact: true })).toBeVisible();

  await page.getByLabel('Nivel del bot').selectOption('easy');
  await page.getByRole('button', { name: 'Agregar bot' }).click();
  await expect(page.getByText('Bot (Fácil)', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Iniciar partida' }).click();
  await expect(page.getByRole('heading', { name: 'Mesa de juego' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mesa de juego' })).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Salas públicas' })).toBeVisible();
});

test('plays a round against a bot from the deal to the next round on a phone viewport', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(webUrl);

  await page.getByLabel('Apodo').fill('Ana');
  await page.getByRole('button', { name: 'Crear sala' }).click();
  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible();

  await page.getByLabel('Nivel del bot').selectOption('medium');
  await page.getByRole('button', { name: 'Agregar bot' }).click();
  await expect(page.getByText('Bot (Medio)', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Iniciar partida' }).click();
  await expect(page.getByRole('heading', { name: 'Mesa de juego' })).toBeVisible();
  await expect(page.getByText('Ronda 1', { exact: true })).toBeVisible();

  const drawPile = page.getByRole('button', { name: /^Mazo de robo/ });
  const discardButton = page.getByRole('button', { name: 'Botar', exact: true });
  const resultsHeading = page.getByRole('heading', { name: 'Resultados de la ronda' });
  const deadline = Date.now() + 110_000;

  while (Date.now() < deadline) {
    if (await resultsHeading.isVisible()) break;
    if (await drawPile.isEnabled()) {
      await drawPile.click();
      await expect(drawPile).toBeDisabled();
      const normalCard = page.locator('[data-hand-card]:not([data-joker="true"])').first();
      const chosen =
        (await normalCard.count()) > 0 ? normalCard : page.locator('[data-hand-card]').first();
      await chosen.click();
      await expect(discardButton).toBeEnabled();
      await discardButton.click();
      await expect
        .poll(
          async () =>
            (await resultsHeading.isVisible()) ||
            (await page.evaluate(() => {
              const button = [...document.querySelectorAll('button')].find(
                (item) => item.textContent?.trim() === 'Botar',
              ) as HTMLButtonElement | undefined;
              return !button || button.disabled;
            })),
        )
        .toBe(true);
      continue;
    }
    await page.waitForTimeout(50);
  }

  await expect(resultsHeading).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/^Ganador de la ronda:/)).toBeVisible();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mesa de juego' })).toBeVisible();
  await expect(page.getByText('Ronda 2', { exact: true })).toBeVisible();
});

test('reorders the hand and discards by dragging with pointer events', async ({ page }) => {
  await page.goto(webUrl);
  await page.getByLabel('Apodo').fill('Ana');
  await page.getByRole('button', { name: 'Crear sala' }).click();
  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible();
  await page.getByRole('button', { name: 'Agregar bot' }).click();
  await expect(page.getByText('Bot (Fácil)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Iniciar partida' }).click();

  const drawPile = page.getByRole('button', { name: /^Mazo de robo/ });
  await expect(drawPile).toBeEnabled({ timeout: 10_000 });
  await drawPile.click();
  await expect(drawPile).toBeDisabled();
  await expect(page.locator('[data-hand-card]')).toHaveCount(13);

  const cards = page.locator('[data-hand-card]');
  await cards.nth(0).evaluate((element) => (element as HTMLButtonElement).click());
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await cards.nth(0).evaluate((element) => (element as HTMLButtonElement).click());
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await cards.nth(12).scrollIntoViewIfNeeded();
  const before = await cards.evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-hand-card')),
  );
  const firstBox = await cards.nth(0).boundingBox();
  const lastBox = await cards.nth(12).boundingBox();
  expect(firstBox).not.toBeNull();
  expect(lastBox).not.toBeNull();
  await page.mouse.move(firstBox!.x + firstBox!.width / 2, firstBox!.y + firstBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(lastBox!.x + lastBox!.width * 0.8, lastBox!.y + lastBox!.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect
    .poll(() => cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-hand-card'))))
    .not.toEqual(before);

  const discardTarget = page.locator('[data-drop="discard"]');
  await discardTarget.scrollIntoViewIfNeeded();
  const normalCard = page.locator('[data-hand-card]:not([data-joker="true"])').first();
  const cardBox = await normalCard.boundingBox();
  const discardBox = await discardTarget.boundingBox();
  expect(cardBox).not.toBeNull();
  expect(discardBox).not.toBeNull();
  await page.mouse.move(cardBox!.x + cardBox!.width / 2, cardBox!.y + cardBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(discardBox!.x + discardBox!.width / 2, discardBox!.y + discardBox!.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(page.locator('[data-hand-card]')).toHaveCount(12, { timeout: 10_000 });
});

test('creates a non-default room with a turn countdown', async ({ page }) => {
  await page.goto(webUrl);
  await page.getByLabel('Apodo').fill('Ana');
  await page.getByLabel('Tipo de partida').selectOption('long');
  await page.getByLabel('Permitir vueltas (K-A-2)').check();
  await page.getByLabel('Límite de tiempo por turno').check();
  await page.getByLabel('Segundos por turno').fill('0');
  await page.getByRole('button', { name: 'Crear sala' }).click();
  await expect(page.getByRole('alert')).toHaveText('Ingresa un límite mayor que 0 segundos.');
  await page.getByLabel('Segundos por turno').fill('30');
  await page.getByRole('button', { name: 'Crear sala' }).click();

  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible();
  await page.getByRole('button', { name: 'Agregar bot' }).click();
  await expect(page.getByText('Bot (Fácil)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Iniciar partida' }).click();

  await expect(page.getByRole('heading', { name: 'Mesa de juego' })).toBeVisible();
  await expect(page.locator('.countdown')).toHaveText(/^([1-9]|[12]\d|30) s$/);
});

test('drags a card from the hand onto a table combination', async ({ page }) => {
  const combo: Combination = {
    id: 'c1',
    kind: 'set',
    rank: 5,
    cards: [card('h5', 5, 'hearts'), card('d5', 5, 'diamonds'), card('c5', 5, 'clubs')],
  };
  const received = await openMockGame(
    page,
    mockRoom(),
    mockView([card('s5', 5, 'spades'), card('h2', 2, 'hearts')], [combo]),
  );

  await dragWithPointer(
    page,
    page.locator('[data-hand-card="s5"]'),
    page.locator('[data-drop="combo"][data-combo-id="c1"]'),
  );

  await expect.poll(() => received.some((message) => message.type === 'action')).toBe(true);
  expect(received.find((message) => message.type === 'action')).toEqual({
    type: 'action',
    version: 1,
    action: { type: 'addCards', comboId: 'c1', cardIds: ['s5'], end: 'high' },
  });
});

test('swaps a joker in a table straight by dragging a real card onto it', async ({ page }) => {
  const combo: Combination = {
    id: 'c1',
    kind: 'straight',
    suit: 'hearts',
    start: 5,
    cards: [card('h5', 5, 'hearts'), card('h6', 6, 'hearts'), joker('j1'), card('h8', 8, 'hearts')],
  };
  const received = await openMockGame(
    page,
    mockRoom(),
    mockView([card('h7', 7, 'hearts'), card('h2', 2, 'hearts')], [combo]),
  );

  await dragWithPointer(
    page,
    page.locator('[data-hand-card="h7"]'),
    page.locator('[data-drop="joker"]'),
  );

  const prompt = page.getByRole('dialog', { name: '¿En qué extremo quieres poner el comodín?' });
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: 'Extremo derecho' }).click();

  await expect.poll(() => received.some((message) => message.type === 'action')).toBe(true);
  expect(received.find((message) => message.type === 'action')).toEqual({
    type: 'action',
    version: 1,
    action: { type: 'replaceJoker', comboId: 'c1', cardId: 'h7', end: 'high' },
  });
});

test('lets the player choose either club joker end when going down', async ({ page }) => {
  const hand = [
    card('h6', 6, 'hearts'),
    card('h7', 7, 'hearts'),
    card('h8', 8, 'hearts'),
    card('h9', 9, 'hearts'),
    card('d2', 2, 'diamonds'),
    joker('j1'),
    card('d4', 4, 'diamonds'),
    card('d5', 5, 'diamonds'),
    card('c7', 7, 'clubs'),
    card('c8', 8, 'clubs'),
    card('c9', 9, 'clubs'),
    joker('j2'),
  ];
  const view: PlayerView = {
    ...mockView(hand, []),
    roundIndex: 7,
    players: [
      { id: 'p0', handCount: hand.length, wentDown: false, score: 0 },
      { id: 'p1', handCount: 12, wentDown: false, score: 0 },
    ],
    turn: { playerId: 'p0', number: 3, phase: 'play', takenCardId: null },
  };
  const received = await openMockGame(page, mockRoom(), view);
  for (const item of hand) {
    await page.locator(`[data-hand-card="${item.id}"]`).click();
  }
  await page.getByRole('button', { name: 'Bajar combinaciones' }).click();

  const prompt = page.getByRole('dialog', {
    name: '¿En qué extremo quieres poner el comodín en esta escala?',
  });
  await expect(prompt).toBeVisible();
  await expect(prompt.locator('.joker-prompt-cards .playing-card')).toHaveCount(4);
  await expect(
    prompt.getByRole('group', { name: /7 de tréboles.*8 de tréboles.*9 de tréboles/ }),
  ).toBeVisible();

  await prompt.getByRole('button', { name: 'Extremo derecho' }).click();
  await expect
    .poll(() => received.filter((message) => message.type === 'action').length)
    .toBe(1);
  expect(received.filter((message) => message.type === 'action')[0]).toEqual({
    type: 'action',
    version: 1,
    action: {
      type: 'goDown',
      combos: [
        { kind: 'straight', cardIds: ['h6', 'h7', 'h8', 'h9'], start: 6 },
        { kind: 'straight', cardIds: ['d2', 'j1', 'd4', 'd5'], start: 2 },
        { kind: 'straight', cardIds: ['c7', 'c8', 'c9', 'j2'], start: 7 },
      ],
    },
  });

  await page.getByRole('button', { name: 'Bajar combinaciones' }).click();
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: 'Extremo izquierdo' }).click();
  await expect
    .poll(() => received.filter((message) => message.type === 'action').length)
    .toBe(2);
  expect(received.filter((message) => message.type === 'action')[1]).toEqual({
    type: 'action',
    version: 1,
    action: {
      type: 'goDown',
      combos: [
        { kind: 'straight', cardIds: ['h6', 'h7', 'h8', 'h9'], start: 6 },
        { kind: 'straight', cardIds: ['d2', 'j1', 'd4', 'd5'], start: 2 },
        { kind: 'straight', cardIds: ['j2', 'c7', 'c8', 'c9'], start: 6 },
      ],
    },
  });
});

test('asks for each ambiguous straight joker end separately and cancel keeps selection', async ({
  page,
}) => {
  const hand = [
    card('s7', 7, 'spades'),
    card('s8', 8, 'spades'),
    card('s9', 9, 'spades'),
    joker('j1'),
    card('h7', 7, 'hearts'),
    card('h8', 8, 'hearts'),
    card('h9', 9, 'hearts'),
    joker('j2'),
  ];
  const view: PlayerView = {
    ...mockView(hand, []),
    roundIndex: 2,
    players: [
      { id: 'p0', handCount: hand.length, wentDown: false, score: 0 },
      { id: 'p1', handCount: 12, wentDown: false, score: 0 },
    ],
    turn: { playerId: 'p0', number: 3, phase: 'play', takenCardId: null },
  };
  const received = await openMockGame(page, mockRoom(), view);
  for (const item of hand) {
    await page.locator(`[data-hand-card="${item.id}"]`).click();
  }
  await expect(page.getByText('8 cartas seleccionadas')).toBeVisible();
  await page.getByRole('button', { name: 'Bajar combinaciones' }).click();

  const prompt = page.getByRole('dialog', {
    name: '¿En qué extremo quieres poner el comodín en esta escala?',
  });
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole('group', { name: /espadas/ })).toBeVisible();
  await prompt.getByRole('button', { name: 'Cancelar' }).click();
  await expect(prompt).toBeHidden();
  await page.waitForTimeout(150);
  expect(received.filter((message) => message.type === 'action')).toHaveLength(0);
  await expect(page.getByText('8 cartas seleccionadas')).toBeVisible();

  await page.getByRole('button', { name: 'Bajar combinaciones' }).click();
  await expect(prompt.getByRole('group', { name: /espadas/ })).toBeVisible();
  await prompt.getByRole('button', { name: 'Extremo izquierdo' }).click();
  await expect(prompt.getByRole('group', { name: /corazones/ })).toBeVisible();
  await prompt.getByRole('button', { name: 'Extremo derecho' }).click();
  await expect
    .poll(() => received.filter((message) => message.type === 'action').length)
    .toBe(1);
  expect(received.find((message) => message.type === 'action')).toEqual({
    type: 'action',
    version: 1,
    action: {
      type: 'goDown',
      combos: [
        { kind: 'straight', cardIds: ['j1', 's7', 's8', 's9'], start: 6 },
        { kind: 'straight', cardIds: ['h7', 'h8', 'h9', 'j2'], start: 7 },
      ],
    },
  });
});

test('lets the host choose the replacement bot level', async ({ page }) => {
  const received = await openMockGame(
    page,
    mockRoom(false),
    mockView([card('h7', 7, 'hearts')], []),
  );

  await page.getByLabel('Nivel del bot').selectOption('hard');
  await page.getByRole('button', { name: 'Reemplazar con bot' }).click();

  await expect.poll(() => received.some((message) => message.type === 'addBot')).toBe(true);
  expect(received.find((message) => message.type === 'addBot')).toEqual({
    type: 'addBot',
    level: 'hard',
    replaces: 'p1',
  });
});

test('plays keyboard-only selection and discard', async ({ page }) => {
  const received = await openMockGame(
    page,
    mockRoom(),
    mockView([card('h7', 7, 'hearts'), card('h2', 2, 'hearts')], []),
  );

  let focusedCard = '';
  for (let i = 0; i < 20 && !focusedCard; i++) {
    await page.keyboard.press('Tab');
    focusedCard = await page.evaluate(
      () => document.activeElement?.getAttribute('data-hand-card') ?? '',
    );
  }
  expect(focusedCard).not.toBe('');
  await page.keyboard.press('Enter');
  await expect(page.locator(`[data-hand-card="${focusedCard}"]`)).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  let focusedDiscard = false;
  for (let i = 0; i < 10 && !focusedDiscard; i++) {
    await page.keyboard.press('Tab');
    focusedDiscard = await page.evaluate(
      () => (document.activeElement?.textContent ?? '').trim() === 'Botar',
    );
  }
  expect(focusedDiscard).toBe(true);
  await page.keyboard.press('Enter');

  await expect.poll(() => received.some((message) => message.type === 'action')).toBe(true);
  expect(received.find((message) => message.type === 'action')).toEqual({
    type: 'action',
    version: 1,
    action: { type: 'discard', cardId: focusedCard },
  });
});

test('fits a narrow phone viewport and supports touch taps', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(webUrl);
  await expect(page.getByRole('heading', { name: 'Salas públicas' })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);

  await openMockGame(
    page,
    mockRoom(),
    mockView([card('h7', 7, 'hearts'), card('h2', 2, 'hearts')], []),
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);

  const handCard = page.locator('[data-hand-card="h7"]');
  await handCard.scrollIntoViewIfNeeded();
  const box = await handCard.boundingBox();
  expect(box).not.toBeNull();
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(handCard).toHaveAttribute('aria-pressed', 'true');
});

test('shows a Chilean Spanish message when room creation is rate limited', async ({ page }) => {
  await page.route('**/rooms', (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'rateLimited' }),
      });
    }
    return route.continue();
  });
  await page.goto(webUrl);
  await page.getByLabel('Apodo').fill('Ana');
  await page.getByRole('button', { name: 'Crear sala' }).click();

  await expect(page.getByRole('alert')).toHaveText(
    'Demasiadas salas creadas. Espera un minuto e intenta de nuevo.',
  );
});

test('clears a saved session when the room no longer exists', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'carioca.session',
      JSON.stringify({ code: 'MISSING', nickname: 'Ana', token: 'deadbeef', playerId: 'p0' }),
    );
  });
  await page.goto(webUrl);

  await expect(page.getByRole('heading', { name: 'Salas públicas' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('No se encontró la sala.');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('carioca.session')))
    .toBeNull();
});

test('host can add and remove a bot in the waiting room (D-054)', async ({ page }) => {
  await page.route('**/rooms', (route) => {
    if (route.request().method() === 'POST') {
      return route.continue({
        headers: { ...route.request().headers(), 'CF-Connecting-IP': '203.0.113.54' },
      });
    }
    return route.continue();
  });
  await page.goto(webUrl);
  await page.getByLabel('Apodo').fill('Ana');
  await page.getByRole('button', { name: 'Crear sala' }).click();
  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible();

  await page.getByRole('button', { name: 'Agregar bot' }).click();
  await expect(page.getByRole('button', { name: 'Quitar bot' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeEnabled();

  await page.getByRole('button', { name: 'Quitar bot' }).click();
  await expect(page.getByRole('button', { name: 'Quitar bot' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Iniciar partida' })).toBeDisabled();
});

test('updates public room list live without refresh (D-055)', async ({ browser }) => {
  const viewerContext = await browser.newContext();
  const hostContext = await browser.newContext();
  try {
    const viewer = await viewerContext.newPage();
    const host = await hostContext.newPage();
    await host.route('**/rooms', (route) => {
      if (route.request().method() === 'POST') {
        return route.continue({
          headers: { ...route.request().headers(), 'CF-Connecting-IP': '203.0.113.55' },
        });
      }
      return route.continue();
    });

    await viewer.goto(webUrl);
    await expect(viewer.getByRole('heading', { name: 'Salas públicas' })).toBeVisible();

    await host.goto(webUrl);
    await host.getByLabel('Apodo').fill('Creador');
    await host.getByLabel('Sala pública').check();
    await host.getByRole('button', { name: 'Crear sala' }).click();
    await expect(host.getByRole('heading', { name: 'Sala de espera' })).toBeVisible();
    const code = (await host.locator('.room-code').textContent())?.trim() ?? '';
    expect(code.length).toBeGreaterThan(0);

    // Appears automatically without clicking "Actualizar".
    await expect(viewer.locator('.room-list')).toContainText(code);
  } finally {
    await hostContext.close();
    await viewerContext.close();
  }
});
