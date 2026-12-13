import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { handleBadmintonRequest } from './badmintonProxy.ts';
import { handleBadmintonResultsRequest } from './badmintonResults.ts';

export function badmintonPlugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (request, response, next) => {
      const path = request.url?.split('?')[0];
      if (path !== '/api/badminton' && path !== '/api/badminton/results') return next();
      try {
        const input = new Request(new URL(request.url!, 'http://localhost'), { method: request.method });
        const result = await (path === '/api/badminton/results' ? handleBadmintonResultsRequest(input) : handleBadmintonRequest(input));
        response.statusCode = result.status;
        result.headers.forEach((value, key) => response.setHeader(key, value));
        response.end(await result.text());
      } catch {
        response.statusCode = 502;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ error: 'The badminton calendar is temporarily unavailable.' }));
      }
    });
  };
  return { name: 'lifecalc-badminton', configureServer: attach, configurePreviewServer: attach };
}
