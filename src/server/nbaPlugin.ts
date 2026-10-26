import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { handleNbaRequest } from './nbaProxy.ts';

export function nbaPlugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (request, response, next) => {
      if (!['/api/nba', '/api/nba/game'].includes(request.url?.split('?')[0] ?? '')) return next();
      try {
        const result = await handleNbaRequest(new Request(new URL(request.url!, 'http://localhost'), { method: request.method }));
        response.statusCode = result.status;
        result.headers.forEach((value, key) => response.setHeader(key, value));
        response.end(await result.text());
      } catch {
        response.statusCode = 502;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ error: 'NBA scores and schedules are temporarily unavailable.' }));
      }
    });
  };
  return { name: 'lifecalc-nba', configureServer: attach, configurePreviewServer: attach };
}
