import { mkdir, readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';

const serverDirectory = new URL('../dist/server/', import.meta.url);
const workerPath = new URL('index.js', serverDirectory);

await mkdir(serverDirectory, { recursive: true });
const proxySource = await readFile(new URL('../src/server/f1Proxy.ts', import.meta.url), 'utf8');
const championshipSource = await readFile(new URL('../src/server/f1Championship.ts', import.meta.url), 'utf8');
const calendarSource = await readFile(new URL('../src/server/f1Calendar.ts', import.meta.url), 'utf8');
const resultSource = await readFile(new URL('../src/utils/f1Result.ts', import.meta.url), 'utf8');
const circuitHistorySource = await readFile(new URL('../src/server/f1CircuitHistory.ts', import.meta.url), 'utf8');
const footballSources = await Promise.all(['src/data/footballCompetitions.ts', 'src/utils/footballPolicy.ts', 'src/utils/footballPlayerUrl.ts', 'src/server/footballProvider.ts', 'src/server/footballTeams.ts', 'src/server/footballStandings.ts', 'src/server/footballPlayers.ts', 'src/server/footballProxy.ts'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
const football = footballSources.map(source => ts.transpileModule(source.replace(/^import .*\r?\n/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).join('\n');
const nbaSources = await Promise.all(['src/data/nbaTeams.ts', 'src/utils/nba.ts', 'src/server/nbaProxy.ts'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
const nba = nbaSources.map(source => ts.transpileModule(source.replace(/^import .*\r?\n/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).join('\n');
const proxy = [resultSource, championshipSource, calendarSource.replace(/^import .*f1(?:Championship|Result).*\r?\n/gm, ''), circuitHistorySource.replace(/^import .*\r?\n/gm, ''), proxySource.replace(/^import .*f1(?:Championship|Calendar|CircuitHistory).*\r?\n/gm, '')].map((source) =>
  ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText).join('\n');
await writeFile(workerPath, `${proxy}\n${football}\n${nba}\nexport default {
  async fetch(request, env) {
    if (['/api/nba', '/api/nba/game'].includes(new URL(request.url).pathname)) return handleNbaRequest(request);
    if (['/api/football', '/api/football/teams', '/api/football/standings', '/api/football/players'].includes(new URL(request.url).pathname)) return handleFootballRequest(request);
    if (new URL(request.url).pathname.startsWith('/api/f1/')) return handleF1Request(request);
    const response = await env.ASSETS.fetch(request);
    if (response.status !== 404 || request.method !== 'GET') return response;
    const acceptsHtml = request.headers.get('accept')?.includes('text/html');
    if (!acceptsHtml) return response;
    const fallbackUrl = new URL('/index.html', request.url);
    return env.ASSETS.fetch(new Request(fallbackUrl, request));
  },
};
`, 'utf8');
