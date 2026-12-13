import badmintonResultsSeed from '../data/badmintonCalendar.json' with { type: 'json' };
import type { BadmintonTournament } from '../types/badminton.ts';
import type { BadmintonDiscipline, BadmintonMatch, BadmintonResultsSnapshot } from '../types/badmintonResults.ts';
import { BADMINTON_DISCIPLINES } from '../types/badmintonResults.ts';
import { BADMINTON_RESULTS_REFRESH_MS, badmintonResultsUrl, badmintonResultsValid } from '../utils/badmintonResults.ts';
import { badmintonValidDay, badmintonWindow } from '../utils/badminton.ts';
import { handleBadmintonRequest } from './badmintonProxy.ts';

function badmintonResultText(html: string) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&(?:amp|nbsp|ndash|mdash|rsquo|lsquo|quot|#8217);/g, entity => ({ '&amp;': '&', '&nbsp;': ' ', '&ndash;': '–', '&mdash;': '—', '&rsquo;': '’', '&lsquo;': '‘', '&quot;': '"', '&#8217;': '’' })[entity] ?? entity).replace(/\s+/g, ' ').trim();
}
function badmintonResultField(html: string, className: string) {
  return badmintonResultText(html.match(new RegExp(`<[^>]+class="[^"]*\\b${className}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/`))?.[1] ?? '');
}
function badmintonReportOffset(html: string): number | undefined {
  // Only use the publisher's stated time zone, never a conversion column or a player's country.
  const zone = badmintonResultText(html).match(/times?\s+(?:are\s+)?(?:shown|listed)\s+in\s+([^.]{1,100})/i)?.[1] ?? '';
  const zones: [RegExp, number][] = [[/^(?:Japan Standard Time|Korea Standard Time|JST\b|KST\b)/i, 540], [/^(?:Malaysia(?:n)? (?:Standard )?Time|China Standard Time|Singapore (?:Standard )?Time|MYT\b|SGT\b)/i, 480], [/^India(?:n)? Standard Time/i, 330], [/^(?:Indochina Time|ICT\b)/i, 420]];
  const named = zones.find(([pattern]) => pattern.test(zone));
  if (named) return named[1];
  const offset = zone.match(/^(?:UTC|GMT)(?:\s*([+−-])(\d{1,2})(?::([0-5]\d))?)?(?=\s|[,;()]|$)/i);
  return offset ? (Number(offset[2] ?? 0) * 60 + Number(offset[3] ?? 0)) * (offset[1] === '-' || offset[1] === '−' ? -1 : 1) : undefined;
}
function badmintonResultTerms(tournament: BadmintonTournament) {
  const known = ['kumamoto', 'hong kong', 'syed modi', 'arctic', 'denmark', 'french', 'hylo', 'korea', 'world tour finals', 'malaysia open', 'malaysia masters', 'indonesia open', 'indonesia masters', 'all england', 'china open', 'china masters', 'india open', 'singapore open', 'japan open', 'thailand open', 'thailand masters', 'swiss open', 'german open', 'orleans', 'canada open', 'us open', 'taipei open', 'macau open', 'australian open'];
  return known.find(term => tournament.name.toLowerCase().includes(term));
}

export function parseBadmintonResultsPost(value: unknown, tournament: BadmintonTournament, fetchedAt: string): BadmintonResultsSnapshot {
  const post = value as { link?: unknown; title?: { rendered?: unknown }; content?: { rendered?: unknown }; modified_gmt?: unknown };
  const term = badmintonResultTerms(tournament), year = tournament.startDate.slice(0, 4);
  const title = typeof post?.title?.rendered === 'string' ? badmintonResultText(post.title.rendered).toLowerCase() : '';
  if (!term || !title.includes(term) || !title.includes(year) || !/results/i.test(title) || !badmintonResultsUrl(post.link) || typeof post.content?.rendered !== 'string' || post.content.rendered.length > 2_000_000 || typeof post.modified_gmt !== 'string') throw new Error('The result report does not match this tournament.');
  const html = post.content.rendered;
  const days = [...html.matchAll(/<details\b[^>]*class="bwt-day-accordion"[^>]*>([\s\S]*?)<\/details>/g)];
  if (!days.length) throw new Error('No supported match report was published.');
  const matches: BadmintonMatch[] = [];
  for (const day of days) {
    const dateText = badmintonResultField(day[1], 'bwt-day-date');
    const date = dateText.match(/(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})/);
    if (!date) throw new Error('A match day has no valid date.');
    const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].indexOf(date[2]) + 1;
    const matchDate = `${date[3]}-${String(month).padStart(2, '0')}-${date[1].padStart(2, '0')}`;
    if (!badmintonValidDay(matchDate) || matchDate < tournament.startDate || matchDate > tournament.endDate) throw new Error('The report contains a match outside the tournament dates.');
    const before = matches.length;
    const utcOffsetMinutes = badmintonReportOffset(day[1]) ?? badmintonReportOffset(html.split('<details')[0]);
    const courts = [...day[1].matchAll(/<section\b[^>]*class="bwt-court-block"[^>]*>([\s\S]*?)<\/section>/g)];
    for (const courtBlock of courts) {
      const court = badmintonResultText(courtBlock[1].match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? '');
      const tables = [...courtBlock[1].matchAll(/<table\b[^>]*class="bwt-match-table"[^>]*>([\s\S]*?)<\/table>/g)];
      for (const table of tables) for (const row of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
        if (!row[1].includes('bwt-match-no')) continue;
        const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)];
        const sides = [...row[1].matchAll(/<td\b[^>]*class="([^"]*\bbwt-player-cell\b[^"]*)"[^>]*>([\s\S]*?)<\/td>/g)];
        const discipline = badmintonResultField(row[1], 'bwt-event-code') as BadmintonDiscipline;
        const round = badmintonResultField(row[1], 'bwt-event-round');
        const statusText = badmintonResultField(row[1], 'bwt-result-status').toLowerCase();
        const status = statusText === 'final' ? 'completed' : statusText === 'upcoming' ? 'scheduled' : statusText === 'retired' ? 'retired' : statusText === 'walkover' ? 'walkover' : undefined;
        if (cells.length !== 7 || sides.length !== 2 || !status || !Object.hasOwn(BADMINTON_DISCIPLINES, discipline)) throw new Error('An incomplete match was returned.');
        const games = [...badmintonResultField(row[1], 'bwt-score-result').matchAll(/(\d{1,2})\s*[–−-]\s*(\d{1,2})/g)].map(match => [Number(match[1]), Number(match[2])] as [number, number]);
        const winners = sides.map((side, index) => /\bbwt-winner\b/.test(side[1]) ? index : -1).filter(index => index >= 0);
        if (winners.length > 1) throw new Error('A match reported two winners.');
        const winner = winners[0] as 0 | 1 | undefined;
        const matchNo = badmintonResultField(row[1], 'bwt-match-no');
        const local = badmintonResultField(row[1], 'bwt-match-local-time');
        const timing = badmintonResultField(row[1], 'bwt-match-time-type').toLowerCase();
        const kind = timing === 'starts' ? 'starts' : timing === 'followed by' ? 'followed-by' : timing === 'not before' ? 'not-before' : 'estimated';
        matches.push({ id: `${matchDate}-${court}-${matchNo}`, date: matchDate, court, discipline, round, status, games, ...(winner !== undefined ? { winner } : {}),
          ...(/^\d+$/.test(matchNo) ? { order: Number(matchNo) } : {}),
          ...(local ? { scheduledTime: { local, kind, ...(utcOffsetMinutes !== undefined ? { utcOffsetMinutes } : {}) } } : {}),
          sides: sides.map(side => ({ names: [...side[2].matchAll(/<span\b[^>]*class="bwt-player-name"[^>]*>([\s\S]*?)<\/span>/g)].map(match => badmintonResultText(match[1])), country: badmintonResultField(side[2], 'bwt-player-country').match(/^[A-Z]{3}\b/)?.[0] ?? '' })) as BadmintonMatch['sides'] });
      }
    }
    const count = badmintonResultField(day[1], 'bwt-day-summary-meta').match(/\b(\d+) Matches\b/);
    if (!count || matches.length - before !== Number(count[1])) throw new Error('The match report is incomplete.');
  }
  const snapshot: BadmintonResultsSnapshot = { version: 1, tournamentId: tournament.id, source: 'Badminton World Tour', sourceUrl: post.link, sourceUpdatedAt: `${post.modified_gmt}Z`, fetchedAt, cached: false, matches };
  if (!badmintonResultsValid(snapshot, tournament.id)) throw new Error('The published scores could not be validated.');
  return snapshot;
}

export function createBadmintonResultsService(provider: typeof fetch = fetch, clock = Date.now, resolveTournament: (id: string) => Promise<BadmintonTournament | undefined> = async id => {
  const seeded = badmintonResultsSeed.tournaments.find(event => event.id === id);
  if (seeded) return seeded as BadmintonTournament;
  const response = await handleBadmintonRequest(new Request('https://lifecalc.local/api/badminton'));
  if (!response.ok) return undefined;
  const snapshot = await response.json() as { tournaments: BadmintonTournament[] };
  return snapshot.tournaments?.find(event => event.id === id);
}) {
  const saved = new Map<string, BadmintonResultsSnapshot>();
  const pending = new Map<string, Promise<BadmintonResultsSnapshot>>();
  const retry = new Map<string, number>();
  const load = async (tournament: BadmintonTournament, force: boolean): Promise<BadmintonResultsSnapshot> => {
    const now = clock(), previous = saved.get(tournament.id);
    if (!force && previous && now - Date.parse(previous.fetchedAt) < BADMINTON_RESULTS_REFRESH_MS) return { ...previous, cached: true };
    if (pending.has(tournament.id)) return pending.get(tournament.id)!;
    const task = (async () => {
      const term = badmintonResultTerms(tournament);
      if (!term) throw new Error('This tournament is not covered by the result source yet.');
      const base = 'https://badmintonworldtour.com/wp-json/wp/v2/posts';
      const response = await provider(`${base}?search=${encodeURIComponent(`${term} ${tournament.startDate.slice(0, 4)}`)}&per_page=10&_fields=id,link,title`, { signal: AbortSignal.timeout(12_000) });
      if (!response.ok) throw new Error('The result source is unavailable.');
      const posts: unknown = await response.json();
      if (!Array.isArray(posts)) throw new Error('Invalid result search response.');
      const post = posts.find(item => item && typeof item.id === 'number' && Number.isSafeInteger(item.id) && item.id > 0 && typeof item.title?.rendered === 'string' && item.title.rendered.toLowerCase().includes(term) && item.title.rendered.includes(tournament.startDate.slice(0, 4)) && /daily.*(?:schedule|results)/i.test(item.title.rendered) && badmintonResultsUrl(item.link));
      if (!post) throw new Error('No supported match report has been published for this tournament yet.');
      const detail = await provider(`${base}/${post.id}?_fields=link,title,modified_gmt,content`, { signal: AbortSignal.timeout(12_000) });
      if (!detail.ok) throw new Error('The published match report is unavailable.');
      const snapshot = parseBadmintonResultsPost(await detail.json(), tournament, new Date(clock()).toISOString());
      if (previous && (Date.parse(snapshot.sourceUpdatedAt) < Date.parse(previous.sourceUpdatedAt) || previous.matches.some(match => !snapshot.matches.some(current => current.id === match.id)))) throw new Error('An older or incomplete report was returned.');
      saved.set(tournament.id, snapshot);
      for (const key of saved.keys()) if (saved.size > 12 && key !== tournament.id) saved.delete(key);
      return snapshot;
    })().finally(() => pending.delete(tournament.id));
    pending.set(tournament.id, task); return task;
  };
  return async (request: Request) => {
    const headers = { 'Cache-Control': 'no-store' };
    const url = new URL(request.url), id = url.searchParams.get('id') ?? '';
    if (url.pathname !== '/api/badminton/results') return new Response('Not found', { status: 404 });
    if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    if (!/^(?:\d{1,10}|finals-\d{4})$/.test(id) || [...url.searchParams].some(([key, value]) => key !== 'id' && (key !== 'refresh' || value !== '1'))) return Response.json({ error: 'Invalid result request.' }, { status: 400, headers });
    const tournament = await resolveTournament(id), window = badmintonWindow(clock());
    if (!tournament || tournament.endDate < window.start || tournament.startDate > window.end) return Response.json({ error: 'Tournament is outside the main-event coverage window.' }, { status: 404, headers });
    try {
      if ((retry.get(id) ?? 0) > clock()) throw new Error('Please try results again shortly.');
      return Response.json(await load(tournament, url.searchParams.has('refresh')), { headers });
    } catch (error) {
      retry.set(id, clock() + 60_000);
      const snapshot = saved.get(id);
      const warning = error instanceof Error ? error.message : 'Results are temporarily unavailable.';
      return Response.json(snapshot ? { ...snapshot, cached: true, warning } : { error: warning }, { status: snapshot ? 200 : 502, headers: { ...headers, 'Retry-After': '60' } });
    }
  };
}
export const handleBadmintonResultsRequest = createBadmintonResultsService();
