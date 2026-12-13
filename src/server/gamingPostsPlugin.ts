import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { handleGamingAvatarRequest } from './gamingAvatarProxy.ts';
import { handleGamingPostsRequest } from './gamingPostsProxy.ts';

export function gamingPostsPlugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (request, response, next) => {
      const path = request.url?.split('?')[0];
      if (path !== '/api/gaming/posts' && path !== '/api/gaming/avatar') {
        return next();
      }
      try {
        const input = new Request(new URL(request.url!, 'http://localhost'), {
          method: request.method,
        });
        const result =
          path === '/api/gaming/avatar'
            ? await handleGamingAvatarRequest(input)
            : await handleGamingPostsRequest(input);
        response.statusCode = result.status;
        result.headers.forEach((value, key) => response.setHeader(key, value));
        if (path === '/api/gaming/avatar') {
          response.end(Buffer.from(await result.arrayBuffer()));
        } else {
          response.end(await result.text());
        }
      } catch {
        response.statusCode = 502;
        response.setHeader('Content-Type', 'application/json');
        response.end(
          JSON.stringify({ error: 'Official game data is temporarily unavailable.' }),
        );
      }
    });
  };
  return { name: 'lifecalc-gaming-posts', configureServer: attach, configurePreviewServer: attach };
}
