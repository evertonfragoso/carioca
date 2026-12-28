import type { Env } from './cf-types.js';
import { LobbyDO } from './lobby-do.js';
import { RoomDO } from './room-do.js';

export { LobbyDO, RoomDO };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/rooms' && request.method === 'GET') {
      const lobbyId = env.LOBBY_DO.idFromName('global');
      return env.LOBBY_DO.get(lobbyId).fetch(new Request('https://lobby/rooms'));
    }

    if (url.pathname === '/rooms' && request.method === 'POST') {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
      return Response.json({ code }, { status: 201 });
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
