import { fileURLToPath, URL } from 'node:url';
import { sites } from '@openai/sites-vite-plugin';
import tailwindcss from '@tailwindcss/postcss';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { localSqlitePlugin } from './src/server/localSqlitePlugin.ts';
import { f1Plugin } from './src/server/f1Plugin.ts';
import { footballPlugin } from './src/server/footballPlugin.ts';
import { nbaPlugin } from './src/server/nbaPlugin.ts';
import { badmintonPlugin } from './src/server/badmintonPlugin.ts';
import { stockQuotesPlugin } from './src/server/stockQuotesPlugin.ts';
import { pokemonGoPlugin } from './src/server/pokemonGoPlugin.ts';
import { gamingPostsPlugin } from './src/server/gamingPostsPlugin.ts';

export default defineConfig({
  build: { outDir: 'dist/client' },
  optimizeDeps: { entries: ['index.html'] },
  css: { postcss: { plugins: [tailwindcss()] } },
  plugins: [f1Plugin(), footballPlugin(), nbaPlugin(), badmintonPlugin(), stockQuotesPlugin(), pokemonGoPlugin(), gamingPostsPlugin(), localSqlitePlugin(), react(), sites()],
  server: { host: '127.0.0.1', port: 3000, strictPort: true },
  preview: { host: '127.0.0.1', port: 3000, strictPort: true },
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
});
