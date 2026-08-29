import { mkdir, writeFile } from 'node:fs/promises';

const serverDirectory = new URL('../dist/server/', import.meta.url);
const workerPath = new URL('index.js', serverDirectory);

await mkdir(serverDirectory, { recursive: true });
await writeFile(workerPath, `export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    if (response.status !== 404 || request.method !== 'GET') return response;
    const acceptsHtml = request.headers.get('accept')?.includes('text/html');
    if (!acceptsHtml) return response;
    const fallbackUrl = new URL('/index.html', request.url);
    return env.ASSETS.fetch(new Request(fallbackUrl, request));
  },
};
`, 'utf8');
