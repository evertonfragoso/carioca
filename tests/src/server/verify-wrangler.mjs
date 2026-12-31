import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8790;
const BASE_HTTP = `http://127.0.0.1:${PORT}`;
const BASE_WS = `ws://127.0.0.1:${PORT}`;
const PERSIST_DIR = mkdtempSync(join(tmpdir(), 'carioca-wrangler-'));

const SHOW_WRANGLER_LOGS = Boolean(process.env.WRANGLER_LOGS);

function startWrangler() {
  const child = spawn(
    'npx',
    [
      'wrangler',
      'dev',
      '-c',
      'wrangler.worker.toml',
      '--port',
      String(PORT),
      '--persist-to',
      PERSIST_DIR,
      '--show-interactive-dev-session=false',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  child.stdout.on('data', (chunk) => {
    if (SHOW_WRANGLER_LOGS) process.stdout.write(chunk);
  });
  child.stderr.on('data', (chunk) => {
    if (SHOW_WRANGLER_LOGS) process.stderr.write(chunk);
  });
  return child;
}

async function waitForServer(timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_HTTP}/rooms`);
      if (res.ok) return;
    } catch {
      // Server not ready yet.
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('wrangler dev did not become ready in time');
}

async function stopWrangler(child) {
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
    const t = setTimeout(() => {
      killGroup('SIGKILL');
      resolve();
    }, 3_000);
    child.once('exit', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

function connectWs(code) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE_WS}/rooms/${code}/ws`);
    const queue = [];
    const waiters = [];

    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (waiters.length > 0) {
        waiters.shift()(msg);
      } else {
        queue.push(msg);
      }
    });

    const nextMsg = (timeoutMs = 10_000) =>
      new Promise((res, rej) => {
        if (queue.length > 0) return res(queue.shift());
        const t = setTimeout(() => rej(new Error('Timed out waiting for WebSocket message')), timeoutMs);
        waiters.push((m) => {
          clearTimeout(t);
          res(m);
        });
      });

    const waitForType = async (type, timeoutMs = 10_000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const msg = await nextMsg(deadline - Date.now());
        if (msg.type === type) return msg;
        if (msg.type === 'error') throw new Error(`Server error: ${msg.code}`);
      }
      throw new Error(`Timed out waiting for message type: ${type}`);
    };

    ws.addEventListener('open', () => resolve({ ws, nextMsg, waitForType, send: (m) => ws.send(JSON.stringify(m)) }));
    ws.addEventListener('error', (err) => reject(err));
  });
}

function assertViewFields(msg, label) {
  if (!('turnRemainingMs' in msg) || !('lastRound' in msg)) {
    throw new Error(`${label}: view missing turnRemainingMs or lastRound`);
  }
}

async function main() {
  let proc = null;
  try {
    console.log('1. Starting wrangler dev...');
    proc = startWrangler();
    await waitForServer();

    console.log('2. Creating room via POST /rooms...');
    const liveWs = new WebSocket(`${BASE_WS}/rooms/live`);
    const liveMessages = [];
    const liveUpdate = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for /rooms/live update')), 10_000);
      liveWs.addEventListener('message', (event) => {
        const body = JSON.parse(String(event.data));
        liveMessages.push(body);
        if (code && Array.isArray(body.rooms) && body.rooms.some((r) => r.code === code)) {
          clearTimeout(timer);
          resolve(body);
        }
      });
      liveWs.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    let code = '';
    await new Promise((resolve, reject) => {
      liveWs.addEventListener('open', resolve);
      liveWs.addEventListener('error', reject);
    });

    const createRes = await fetch(`${BASE_HTTP}/rooms`, { method: 'POST' });
    if (!createRes.ok) throw new Error(`POST /rooms failed: ${createRes.status}`);
    ({ code } = await createRes.json());
    console.log(`   Room code: ${code}`);

    const c1 = await connectWs(code);
    c1.send({
      type: 'createRoom',
      nickname: 'Ana',
      isPublic: true,
      config: { preset: 'fast', wrap: false, turnLimitSeconds: 300 },
    });
    const joined = await c1.waitForType('joined');
    await c1.waitForType('room');
    const { playerId, token } = joined;
    await liveUpdate;
    liveWs.close();
    console.log(`   Joined as ${playerId} (token received); /rooms/live pushed ${code}`);

    const list1 = await (await fetch(`${BASE_HTTP}/rooms`)).json();
    const entry1 = list1.rooms.find((r) => r.code === code);
    if (!entry1 || !entry1.joinable) throw new Error(`Expected joinable room in list, got: ${JSON.stringify(list1)}`);
    console.log(`   GET /rooms shows joinable=true`);

    console.log('3. Adding easy bot and starting game...');
    c1.send({ type: 'addBot', level: 'easy' });
    await c1.waitForType('room');
    c1.send({ type: 'startGame' });
    const initialViewMsg = await c1.waitForType('view');
    assertViewFields(initialViewMsg, 'initial view');
    if (typeof initialViewMsg.turnRemainingMs !== 'number' || initialViewMsg.turnRemainingMs <= 0) {
      throw new Error(`Expected positive turnRemainingMs at start, got ${initialViewMsg.turnRemainingMs}`);
    }
    if (initialViewMsg.lastRound !== null) throw new Error('Expected lastRound=null at start');
    let view = initialViewMsg.view;

    const list2 = await (await fetch(`${BASE_HTTP}/rooms`)).json();
    const entry2 = list2.rooms.find((r) => r.code === code);
    if (entry2 && entry2.joinable) throw new Error(`Started room should not be joinable: ${JSON.stringify(entry2)}`);
    console.log(`   GET /rooms shows joinable=false after start`);

    console.log('4. Playing turns until round 1 ends...');
    let actions = 0;
    while (view.status === 'playing' && actions < 400) {
      if (view.turn.playerId === playerId) {
        if (view.turn.phase === 'draw') {
          c1.send({ type: 'action', action: { type: 'draw', source: 'pile' }, version: view.version });
        } else {
          const card = view.hand.find((c) => !c.joker) ?? view.hand[0];
          c1.send({ type: 'action', action: { type: 'discard', cardId: card.id }, version: view.version });
        }
        actions++;
      }
      const next = await c1.waitForType('view', 15_000);
      assertViewFields(next, 'turn view');
      if (next.view.status === 'playing') {
        if (typeof next.turnRemainingMs !== 'number' || next.turnRemainingMs < 0) {
          throw new Error(`Expected numeric turnRemainingMs while playing, got ${next.turnRemainingMs}`);
        }
      } else {
        if (next.turnRemainingMs !== null) {
          throw new Error(`Expected turnRemainingMs=null when not playing, got ${next.turnRemainingMs}`);
        }
        if (!next.lastRound || typeof next.lastRound.winnerId !== 'string') {
          throw new Error(`Expected lastRound on round end, got ${JSON.stringify(next.lastRound)}`);
        }
      }
      view = next.view;
    }
    if (view.status !== 'roundOver') throw new Error(`Round 1 did not finish (status=${view.status}, actions=${actions})`);
    console.log(`   Round 1 finished in ${actions} human actions (version=${view.version})`);

    console.log('5. Sending continue to enter round 2...');
    c1.send({ type: 'continue' });
    const round2Msg = await c1.waitForType('view');
    assertViewFields(round2Msg, 'round 2 view');
    if (round2Msg.turnRemainingMs === null || round2Msg.turnRemainingMs <= 0) {
      throw new Error(`Expected positive turnRemainingMs in round 2, got ${round2Msg.turnRemainingMs}`);
    }
    if (round2Msg.lastRound !== null) throw new Error('Expected lastRound=null after next round started');
    view = round2Msg.view;
    if (view.roundIndex !== 1 || view.status !== 'playing') {
      throw new Error(`Expected roundIndex=1 playing, got roundIndex=${view.roundIndex} status=${view.status}`);
    }
    const savedVersion = view.version;
    console.log(`   Now in round ${view.roundIndex + 1} (version=${savedVersion})`);

    c1.ws.close();
    console.log('6. Restarting wrangler dev...');
    await stopWrangler(proc);
    proc = startWrangler();
    await waitForServer();

    console.log('7. Reconnecting with secret token after restart...');
    const c2 = await connectWs(code);
    c2.send({ type: 'joinRoom', code, nickname: 'Ana', token });
    const rejoined = await c2.waitForType('joined');
    if (rejoined.playerId !== playerId) throw new Error(`Expected playerId=${playerId}, got ${rejoined.playerId}`);
    await c2.waitForType('room');
    const restoredMsg = await c2.waitForType('view');
    assertViewFields(restoredMsg, 'restored view');
    if (typeof restoredMsg.turnRemainingMs !== 'number' || restoredMsg.turnRemainingMs <= 0) {
      throw new Error(`Expected positive turnRemainingMs after restart, got ${restoredMsg.turnRemainingMs}`);
    }
    if (restoredMsg.lastRound !== null) throw new Error('Expected lastRound=null after restart');
    const restoredView = restoredMsg.view;
    if (restoredView.roundIndex !== 1 || restoredView.version < savedVersion) {
      throw new Error(`State mismatch after restart: roundIndex=${restoredView.roundIndex}, version=${restoredView.version}`);
    }
    console.log(`   Reconnected as ${rejoined.playerId}, round=${restoredView.roundIndex + 1}, version=${restoredView.version}`);
    c2.ws.close();
    console.log('PASS: All live wrangler dev WebSocket checks passed.');
  } finally {
    await stopWrangler(proc);
    rmSync(PERSIST_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
