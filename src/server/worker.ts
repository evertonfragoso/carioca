import type { Env } from './cf-types.js';
import { LobbyDO } from './lobby-do.js';
import { RoomDO } from './room-do.js';

export { LobbyDO, RoomDO };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/rooms/live') {
      const lobbyId = env.LOBBY_DO.idFromName('global');
      return env.LOBBY_DO.get(lobbyId).fetch(request);
    }

    if (url.pathname === '/rooms' && request.method === 'GET') {
      const lobbyId = env.LOBBY_DO.idFromName('global');
      return env.LOBBY_DO.get(lobbyId).fetch(new Request('https://lobby/rooms'));
    }

    if (url.pathname === '/rooms' && request.method === 'POST') {
      const clientIp =
        request.headers.get('CF-Connecting-IP') ||
        request.headers.get('X-Carioca-Client-IP') ||
        'unknown';
      const { success } = await env.ROOM_RATE_LIMIT.limit({ key: clientIp });
      if (!success) {
        return Response.json({ error: 'rateLimited' }, { status: 429, headers: { 'Retry-After': '60' } });
      }

      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      for (let attempt = 0; attempt < 5; attempt++) {
        const bytes = new Uint8Array(6);
        crypto.getRandomValues(bytes);
        const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
        const roomId = env.ROOM_DO.idFromName(code);
        const issued = await env.ROOM_DO.get(roomId).fetch(`https://room/issue?code=${code}`, {
          method: 'POST',
        });
        if (issued.ok) return Response.json({ code }, { status: 201 });
        if (issued.status !== 409) return new Response('Could not issue room code', { status: 502 });
      }
      return new Response('Could not issue room code', { status: 503 });
    }

    const wsMatch = /^\/rooms\/([A-Za-z0-9_-]{4,16})\/ws$/.exec(url.pathname);
    if (wsMatch) {
      const code = wsMatch[1].toUpperCase();
      const roomId = env.ROOM_DO.idFromName(code);
      const target = new URL(request.url);
      target.searchParams.set('code', code);
      return env.ROOM_DO.get(roomId).fetch(new Request(target.toString(), request));
    }

    return new Response('Not Found', { status: 404 });
  },
};
