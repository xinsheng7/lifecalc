import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { handlePokemonGoRotationsRequest } from './pokemonGoProxy.ts';

export function pokemonGoPlugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (request, response, next) => {
      const path = request.url?.split('?')[0];
      if (path !== '/api/pokemon-go/rotations') return next();
      try {
        const input = new Request(new URL(request.url!, 'http://localhost'), { method: request.method });
        const result = await handlePokemonGoRotationsRequest(input);
        response.statusCode = result.status;
        result.headers.forEach((value, key) => response.setHeader(key, value));
        response.end(await result.text());
      } catch {
        response.statusCode = 502;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ error: 'The Pokémon GO rotation schedule is temporarily unavailable.' }));
      }
    });
  };
  return { name: 'lifecalc-pokemon-go', configureServer: attach, configurePreviewServer: attach };
}
