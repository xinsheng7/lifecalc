import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { handleFootballRequest } from './footballProxy.ts';

export function footballPlugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (request, response, next) => {
      const url = request.url;
      if (!url || !/^\/api\/football(?:\/(?:teams|standings|players))?$/.test(url.split('?')[0])) return next();
      try {
        const result = await handleFootballRequest(new Request(new URL(url, 'http://localhost'), { method: request.method }));
        response.statusCode = result.status;
        result.headers.forEach((value, key) => response.setHeader(key, value));
        response.end(await result.text());
      } catch {
        response.statusCode = 502;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ error: 'Football schedules are temporarily unavailable.' }));
      }
    });
  };
  return { name: 'lifecalc-football', configureServer: attach, configurePreviewServer: attach };
}
