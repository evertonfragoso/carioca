import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
    ['vite', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'],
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
            (await discardButton
              .evaluate((element) => (element as HTMLButtonElement).disabled)
              .catch(() => false)),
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
