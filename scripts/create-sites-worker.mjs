import { mkdir, writeFile } from 'node:fs/promises';

const serverDirectory = new URL('../dist/server/', import.meta.url);
const workerPath = new URL('index.js', serverDirectory);

await mkdir(serverDirectory, { recursive: true });
await writeFile(workerPath, `export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
`, 'utf8');
