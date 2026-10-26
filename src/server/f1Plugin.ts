import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { handleF1Request } from './f1Proxy.ts';

export function f1Plugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (request, response, next) => {
      if (!request.url?.startsWith('/api/f1/')) return next();
      try {
        const result = await handleF1Request(new Request(new URL(request.url, 'http://localhost'), { method: request.method }));
        response.statusCode = result.status;
        result.headers.forEach((value, key) => response.setHeader(key, value));
        response.end(await result.text());
      } catch {
        response.statusCode = 500;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ error: 'Unable to load F1 data.' }));
      }
    });
  };
  return { name: 'lifecalc-f1', configureServer: attach, configurePreviewServer: attach };
}
