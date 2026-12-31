import { describe, expect, it } from 'vitest';
import { onRequest } from '../../functions/rooms/[[path]].js';

describe('Pages /rooms function', () => {
  it('forwards HTTP requests with the real client IP header', async () => {
    let forwarded: Request | null = null;
    const response = await onRequest({
      request: new Request('https://example.pages.dev/rooms', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': '203.0.113.7', 'Content-Type': 'text/plain' },
        body: 'hello',
      }),
      env: {
        WORKER: {
          fetch: async (input: Request | string) => {
            forwarded = input as Request;
            return Response.json({ code: 'ABC123' }, { status: 201 });
          },
        },
      },
    });

    expect(response.status).toBe(201);
    expect(forwarded).not.toBeNull();
    expect(forwarded!.url).toBe('https://example.pages.dev/rooms');
    expect(forwarded!.method).toBe('POST');
    expect(forwarded!.headers.get('CF-Connecting-IP')).toBe('203.0.113.7');
    expect(forwarded!.headers.get('X-Carioca-Client-IP')).toBe('203.0.113.7');
    expect(await forwarded!.text()).toBe('hello');
  });

  it('forwards WebSocket upgrade requests unchanged', async () => {
    const incoming = new Request('https://example.pages.dev/rooms/ABC123/ws', {
      headers: { Upgrade: 'websocket', 'CF-Connecting-IP': '203.0.113.7' },
    });
    let forwarded: Request | string | null = null;
    await onRequest({
      request: incoming,
      env: {
        WORKER: {
          fetch: async (input: Request | string) => {
            forwarded = input;
            return new Response(null, { status: 200 });
          },
        },
      },
    });

    expect(forwarded).toBe(incoming);
  });

  it('forwards /rooms/live WebSocket upgrade requests unchanged', async () => {
    const incoming = new Request('https://example.pages.dev/rooms/live', {
      headers: { Upgrade: 'websocket', 'CF-Connecting-IP': '203.0.113.7' },
    });
    let forwarded: Request | string | null = null;
    await onRequest({
      request: incoming,
      env: {
        WORKER: {
          fetch: async (input: Request | string) => {
            forwarded = input;
            return new Response(null, { status: 200 });
          },
        },
      },
    });
    expect(forwarded).toBe(incoming);
  });
});
