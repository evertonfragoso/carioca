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
  await expect(page.getByRole('heading', { name: 'Partida iniciada' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Partida iniciada' })).toBeVisible();

  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Salas públicas' })).toBeVisible();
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
