import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WORKER_PORT = 8791;
const PAGES_PORT = 8792;
const PAGES_URL = `http://127.0.0.1:${PAGES_PORT}`;
const PERSIST_DIR = mkdtempSync(join(tmpdir(), 'carioca-pages-'));
const SHOW_WRANGLER_LOGS = Boolean(process.env.WRANGLER_LOGS);

function startProcess(args) {
  const child = spawn('npx', args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  child.stdout.on('data', (chunk) => {
    if (SHOW_WRANGLER_LOGS) process.stdout.write(chunk);
  });
  child.stderr.on('data', (chunk) => {
    if (SHOW_WRANGLER_LOGS) process.stderr.write(chunk);
  });
  return child;
}

function startWorker() {
  return startProcess([
    'wrangler',
    'dev',
    '-c',
    'wrangler.worker.toml',
    '--port',
    String(WORKER_PORT),
    '--persist-to',
    join(PERSIST_DIR, 'worker'),
    '--show-interactive-dev-session=false',
  ]);
}

function startPages() {
  return startProcess([
    'wrangler',
    'pages',
    'dev',
    'dist',
    '--port',
    String(PAGES_PORT),
    '--persist-to',
    join(PERSIST_DIR, 'pages'),
    '--show-interactive-dev-session=false',
  ]);
}

async function waitForUrl(url, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`${url} did not become ready in time`);
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null || child.pid === undefined) return;
  const killGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // Process group already gone.
    }
  };
  killGroup('SIGTERM');
  await new Promise((resolve) => {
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

function connectWs(code) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PAGES_PORT}/rooms/${code}/ws`);
    const queue = [];
    const waiters = [];

    ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (waiters.length > 0) waiters.shift()(message);
      else queue.push(message);
    });

    const nextMessage = (timeoutMs = 15_000) =>
      new Promise((res, rej) => {
        if (queue.length > 0) {
          res(queue.shift());
          return;
        }
        const timer = setTimeout(() => rej(new Error('Timed out waiting for WebSocket message')), timeoutMs);
        waiters.push((message) => {
          clearTimeout(timer);
          res(message);
        });
      });

    const waitForType = async (type) => {
      const deadline = Date.now() + 15_000;
      while (Date.now() < deadline) {
        const message = await nextMessage(deadline - Date.now());
        if (message.type === type) return message;
        if (message.type === 'error') throw new Error(`Server error: ${message.code}`);
      }
      throw new Error(`Timed out waiting for message type: ${type}`);
    };

    ws.addEventListener('open', () => resolve({ ws, send: (m) => ws.send(JSON.stringify(m)), waitForType }));
    ws.addEventListener('error', (err) => reject(err));
  });
}

async function main() {
  let worker = null;
  let pages = null;
  try {
    console.log('1. Starting wrangler worker and Pages dev...');
    worker = startWorker();
    await waitForUrl(`http://127.0.0.1:${WORKER_PORT}/rooms`);
    pages = startPages();
    await waitForUrl(`${PAGES_URL}/`);
    await waitForUrl(`${PAGES_URL}/rooms`);

    console.log('2. Checking POST /rooms rate limit through Pages per client IP...');
    const ipA = '203.0.113.10';
    const ipB = '203.0.113.20';
    let code = '';
    for (let i = 1; i <= 5; i++) {
      const res = await fetch(`${PAGES_URL}/rooms`, {
        method: 'POST',
        headers: { 'CF-Connecting-IP': ipA },
      });
      if (res.status !== 201) {
        throw new Error(`Expected 201 for request ${i} from ${ipA}, got ${res.status}`);
      }
      const body = await res.json();
      if (!code) code = body.code;
    }
    const limited = await fetch(`${PAGES_URL}/rooms`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': ipA },
    });
    if (limited.status !== 429) {
      throw new Error(`Expected 429 for sixth request from ${ipA}, got ${limited.status}`);
    }
    if (limited.headers.get('Retry-After') !== '60') {
      throw new Error(`Expected Retry-After: 60, got ${limited.headers.get('Retry-After')}`);
    }
    const otherIp = await fetch(`${PAGES_URL}/rooms`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': ipB },
    });
    if (otherIp.status !== 201) {
      throw new Error(`Expected 201 for different IP ${ipB}, got ${otherIp.status}`);
    }
    console.log(`   Rate limit enforced for ${ipA}; ${ipB} still allowed.`);

    console.log('3. Starting a game over WebSocket through Pages...');
    const liveWs = new WebSocket(`ws://127.0.0.1:${PAGES_PORT}/rooms/live`);
    const liveUpdate = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for /rooms/live update')), 15_000);
      liveWs.addEventListener('message', (event) => {
        const body = JSON.parse(String(event.data));
        if (Array.isArray(body.rooms) && body.rooms.some((r) => r.code === code)) {
          clearTimeout(timer);
          resolve(body);
        }
      });
      liveWs.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    await new Promise((resolve, reject) => {
      liveWs.addEventListener('open', resolve);
      liveWs.addEventListener('error', reject);
    });

    const client = await connectWs(code);
    client.send({
      type: 'createRoom',
      nickname: 'Ana',
      isPublic: true,
      config: { preset: 'fast', wrap: false, turnLimitSeconds: null },
    });
    const joined = await client.waitForType('joined');
    await client.waitForType('room');
    await liveUpdate;
    liveWs.close();
    console.log(`   /rooms/live pushed room ${code} through Pages forwarding.`);

    client.send({ type: 'addBot', level: 'easy' });
    await client.waitForType('room');
    client.send({ type: 'startGame' });
    const viewMessage = await client.waitForType('view');
    if (viewMessage.view.you !== joined.playerId || viewMessage.view.status !== 'playing') {
      throw new Error(`Unexpected view after game start: ${JSON.stringify(viewMessage.view)}`);
    }
    client.ws.close();
    console.log(`   Joined ${joined.playerId}; game started with status playing.`);
    console.log('PASS: All local Pages forwarding, live list and rate limit checks passed.');
  } finally {
    await stopProcess(pages);
    await stopProcess(worker);
    rmSync(PERSIST_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
