import { mkdir, readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';

const serverDirectory = new URL('../dist/server/', import.meta.url);
const workerPath = new URL('index.js', serverDirectory);
const stockQuotesSource = await readFile(new URL('../src/server/stockQuotes.ts', import.meta.url), 'utf8');
const stockQuotes = ts.transpileModule(stockQuotesSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const stockEarningsSource = await readFile(new URL('../src/server/stockEarnings.ts', import.meta.url), 'utf8');
const stockEarnings = ts.transpileModule(stockEarningsSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const badmintonSeed = await readFile(new URL('../src/data/badmintonCalendar.json', import.meta.url), 'utf8');
const badmintonSources = await Promise.all(['src/types/badminton.ts', 'src/types/badmintonResults.ts', 'src/utils/badminton.ts', 'src/utils/badmintonResults.ts', 'src/server/badmintonProxy.ts', 'src/server/badmintonResults.ts'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
const badminton = `const badmintonResultsSeed = ${badmintonSeed};\n` + badmintonSources.map(source => ts.transpileModule(source.replace(/^import .*\r?\n/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).join('\n');
const pokemonGoSources = await Promise.all(['src/types/pokemonGoRotations.ts', 'src/utils/pokemonGoRotations.ts', 'src/server/pokemonGoProxy.ts'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
const pokemonGo = pokemonGoSources.map(source => ts.transpileModule(source.replace(/^import .*\r?\n/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).join('\n');
const gamingPostsSources = await Promise.all(['src/types/gamingPosts.ts', 'src/utils/gamingPosts.ts', 'src/server/gamingPostsProxy.ts', 'src/server/gamingAvatarProxy.ts'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
const gamingPosts = gamingPostsSources.map(source => ts.transpileModule(source.replace(/^import .*\r?\n/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).join('\n');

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
const nbaSources = await Promise.all(['src/data/nbaTeams.ts', 'src/utils/nba.ts', 'src/server/nbaProxy.ts', 'src/utils/nbaStandings.ts', 'src/server/nbaStandings.ts', 'src/server/nbaRecentGames.ts', 'src/server/nbaPlayers.ts'].map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')));
const nba = nbaSources.map(source => ts.transpileModule(source.replace(/^import .*\r?\n/gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).join('\n');
const proxy = [resultSource, championshipSource, calendarSource.replace(/^import .*f1(?:Championship|Result).*\r?\n/gm, ''), circuitHistorySource.replace(/^import .*\r?\n/gm, ''), proxySource.replace(/^import .*f1(?:Championship|Calendar|CircuitHistory).*\r?\n/gm, '')].map((source) =>
  ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText).join('\n');
await writeFile(workerPath, `${proxy}\n${football}\n${nba}\n${badminton}\n${pokemonGo}\n${gamingPosts}\n${stockQuotes}\n${stockEarnings}\nlet deployedStockQuoteService;
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/api/gaming/posts') return handleGamingPostsRequest(request);
    if (new URL(request.url).pathname === '/api/gaming/avatar') return handleGamingAvatarRequest(request);
    if (new URL(request.url).pathname === '/api/pokemon-go/rotations') return handlePokemonGoRotationsRequest(request);
    if (new URL(request.url).pathname === '/api/badminton') return handleBadmintonRequest(request);
    if (new URL(request.url).pathname === '/api/badminton/results') return handleBadmintonResultsRequest(request);
    if (new URL(request.url).pathname === '/api/stocks/quotes') {
      if (!deployedStockQuoteService) deployedStockQuoteService = createStockQuoteService({
        usProvider: 'tradingview',
        alphaVantageApiKey: env.ALPHA_VANTAGE_API_KEY,
        store: {
          async get(symbol) { const result = await caches.default.match('https://lifecalc-quotes.internal/tradingview/' + encodeURIComponent(symbol)); return result ? result.json() : null; },
          async set(symbol, quote) { await caches.default.put('https://lifecalc-quotes.internal/tradingview/' + encodeURIComponent(symbol), Response.json(quote, {headers: {'Cache-Control': 'public, max-age=2592000'}})); }
        }
      });
      return deployedStockQuoteService(request);
    }
    if (new URL(request.url).pathname === '/api/stocks/earnings') return handleStockEarningsRequest(request);
    if (new URL(request.url).pathname.startsWith('/api/stocks/')) return Response.json({error:'Unknown stocks API route'}, {status:404});
    if (new URL(request.url).pathname === '/api/nba/players') return handleNbaPlayersRequest(request);
    if (new URL(request.url).pathname === '/api/nba/standings') return handleNbaStandingsRequest(request);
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
