import type { Fetcher } from '../../src/server/cf-types.js';

interface PagesContext {
  request: Request;
  env: { WORKER: Fetcher };
}

export async function onRequest({ request, env }: PagesContext): Promise<Response> {
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (!clientIp || request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
    return env.WORKER.fetch(request);
  }
  const headers = new Headers(request.headers);
  headers.set('X-Carioca-Client-IP', clientIp);
  return env.WORKER.fetch(new Request(request, { headers }));
}
