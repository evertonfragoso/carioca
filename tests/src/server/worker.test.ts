import { describe, expect, it } from 'vitest';
import type { Env } from '../../../src/server/cf-types.js';
import worker from '../../../src/server/worker.js';

function makeEnv(allow: (key: string) => boolean) {
  const keys: string[] = [];
  const roomCalls: string[] = [];
  const env = {
    ROOM_DO: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: async (input: Request | string, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input.url;
          roomCalls.push(`${String(id)} ${init?.method ?? 'GET'} ${url}`);
          return Response.json({ code: 'ABC123' }, { status: 201 });
        },
      }),
    },
    LOBBY_DO: {
      idFromName: () => 'global',
      get: () => ({
        fetch: async () => Response.json({ rooms: [] }),
      }),
    },
    ROOM_RATE_LIMIT: {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        return { success: allow(key) };
      },
    },
  } as unknown as Env;
  return { env, keys, roomCalls };
}

describe('worker room creation rate limit', () => {
  it('limits POST /rooms per CF-Connecting-IP and returns 429 when exceeded', async () => {
    const { env, keys, roomCalls } = makeEnv(() => false);

    const response = await worker.fetch(
      new Request('https://example/rooms', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': '203.0.113.10' },
      }),
      env,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
    expect(await response.json()).toEqual({ error: 'rateLimited' });
    expect(keys).toEqual(['203.0.113.10']);
    expect(roomCalls).toEqual([]);
  });

  it('prefers CF-Connecting-IP over a client-supplied forwarding header', async () => {
    const { env, keys, roomCalls } = makeEnv(() => true);

    const response = await worker.fetch(
      new Request('https://example/rooms', {
        method: 'POST',
        headers: {
          'CF-Connecting-IP': '203.0.113.10',
          'X-Carioca-Client-IP': '198.51.100.99',
        },
      }),
      env,
    );

    expect(response.status).toBe(201);
    expect(keys).toEqual(['203.0.113.10']);
    expect(roomCalls).toHaveLength(1);
  });

  it('uses the Pages forwarding header only when CF-Connecting-IP is absent', async () => {
    const { env, keys } = makeEnv(() => true);

    const response = await worker.fetch(
      new Request('https://example/rooms', {
        method: 'POST',
        headers: { 'X-Carioca-Client-IP': '198.51.100.20' },
      }),
      env,
    );

    expect(response.status).toBe(201);
    expect(keys).toEqual(['198.51.100.20']);
  });

  it('does not rate limit GET /rooms', async () => {
    const { env, keys } = makeEnv(() => false);

    const response = await worker.fetch(new Request('https://example/rooms'), env);

    expect(response.status).toBe(200);
    expect(keys).toEqual([]);
  });
});
