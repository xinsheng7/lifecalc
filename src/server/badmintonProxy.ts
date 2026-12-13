import type { BadmintonLevel, BadmintonSnapshot, BadmintonTournament } from '../types/badminton.ts';
import { BADMINTON_REFRESH_MS, BADMINTON_SOURCE, badmintonSafeUrl, badmintonSnapshotValid, badmintonValidDay, badmintonWindow } from '../utils/badminton.ts';

function badmintonPlain(html: string) {
  return html.replace(/<[^>]*>/g, ' ').replace(/&(?:amp|quot|apos|nbsp|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, entity => {
    const named: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ', '&lt;': '<', '&gt;': '>' };
    if (named[entity]) return named[entity];
    const code = parseInt(entity.slice(entity[2] === 'x' ? 3 : 2, -1), entity[2] === 'x' ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/\s+/g, ' ').trim();
}

function badmintonField(chunk: string, name: string) {
  return badmintonPlain(chunk.match(new RegExp(`class="[^"]*\\b${name}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/`))?.[1] ?? '');
}

const badmintonLocations: Record<string, string> = {
  '熊本県 熊本市': 'Kumamoto, Japan', '中国 香港': 'Hong Kong, China', 'インド ラクナウ': 'Lucknow, India',
  '韓国 麗水市': 'Yeosu, South Korea', '韓国 ヨス市': 'Yeosu, South Korea', 'フィンランド ヴァンター': 'Vantaa, Finland',
  'デンマーク オーデンセ': 'Odense, Denmark', 'フランス パリ': 'Paris, France', 'ドイツ ザールブリュッケン': 'Saarbrücken, Germany',
  'フィンランド ヴァンター市': 'Vantaa, Finland', 'デンマーク オーデンセ市': 'Odense, Denmark', 'フランス トランブレ・アン・フランス': 'Tremblay-en-France, France',
};

/** Only parse dated, explicitly classified senior BWF events with official event links.
 * Delegation travel dates (e.g. an unlinked Finals entry) are deliberately excluded. */
export function parseBadmintonCalendar(html: string, month: string, sourceUrl: string, verifiedAt: string) {
  const selected = (name: string) => html.match(new RegExp(`<select\\b[^>]*name="${name}"[^>]*>([\\s\\S]*?)<\\/select>`))?.[1].match(/<option\b[^>]*value="([^"]+)"[^>]*\bselected\b/)?.[1];
  if (html.length > 2_000_000 || !html.includes('v-tournament__list') || selected('year') !== month.slice(0, 4) || Number(selected('month')) !== Number(month.slice(5))) throw new Error('The association calendar format or requested month changed.');
  const body = html.split('class="v-tournament__list"')[1].split('class="p-pagination"')[0];
  const chunks = body.split(/<li\b[^>]*class="v-tournament__item"[^>]*>/).slice(1);
  if (!chunks.length) throw new Error('No dated calendar entries were returned.');
  const tournaments: BadmintonTournament[] = [];
  for (const chunk of chunks) {
    const head = badmintonPlain(chunk.split('v-tournament__name')[0]);
    const name = badmintonField(chunk, 'v-tournament__ttl');
    if (/junior|para|senior|ジュニア|シニア|パラ/i.test(name + head)) continue;
    const superLevel = head.match(/\bBWF World Tour Super (1000|750|500|300)\b/);
    let level: BadmintonLevel | undefined = superLevel ? `Super ${superLevel[1]}` as BadmintonLevel : undefined;
    if (/BWF World Tour Finals/i.test(head)) level = 'World Tour Finals';
    if (/BWF World Championships/i.test(head)) level = 'World Championships';
    if (/BWF (?:Thomas|Uber|Sudirman)|BWF World Team Championships/i.test(head)) level = 'World Team Championships';
    if (!level || /cancelled|canceled|postponed|中止|延期/i.test(head + name)) continue;
    const dates = badmintonField(chunk, 'v-tournament__date').match(/(\d{4})\.(\d{1,2})\.(\d{1,2})\s*-\s*(\d{4})\.(\d{1,2})\.(\d{1,2})/);
    const links = [...chunk.matchAll(/href="([^"]+)"/g)].map(match => match[1].replace(/&amp;/g, '&'));
    const official = links.find(link => {
      if (!badmintonSafeUrl(link) || !/\/tournament\/\d+\//.test(link)) return false;
      const host = new URL(link).hostname;
      return host === 'bwfbadminton.com' || host.endsWith('.bwfbadminton.com');
    });
    if (!dates || !official) throw new Error('A major tournament is missing its dates or official link.');
    const day = (offset: number) => `${dates[offset]}-${dates[offset + 1].padStart(2, '0')}-${dates[offset + 2].padStart(2, '0')}`;
    const startDate = day(1), endDate = day(4);
    if (!badmintonValidDay(startDate) || !badmintonValidDay(endDate) || startDate > endDate || endDate.slice(0, 7) < month || startDate.slice(0, 7) > month) throw new Error('Invalid tournament dates.');
    const url = new URL(official);
    const [, id, slug] = url.pathname.match(/\/tournament\/(\d+)\/([^/]+)/)!;
    const englishName = decodeURIComponent(slug).split('-').map(word => /^(bwf|hsbc|hylo|yonex|victor|rsl|us)$/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    const rawPlace = badmintonField(chunk, 'v-tournament__place');
    tournaments.push({ id, name: englishName, level, startDate, endDate, location: badmintonLocations[rawPlace] ?? (rawPlace || 'Location to be confirmed'), url: `${url.origin}/tournament/${id}/${slug}/overview/`, sourceUrl, verifiedAt });
  }
  const pages = Math.max(1, ...[...html.matchAll(/class="p-pagination__link"[^>]*href="[^"]*[?&](?:amp;)?page=(\d+)/g)].map(match => Number(match[1])));
  if (pages > 8) throw new Error('The calendar returned too many pages.');
  return { tournaments, pages };
}

export const BADMINTON_FINALS_SOURCE = 'https://www.yonexifb.com/uk/the-event/the-hsbc-bwf-world-tour';

export function parseBadmintonFinals(html: string, verifiedAt: string): BadmintonTournament {
  const text = badmintonPlain(html);
  const calendar = text.match(/(\d{4}) Calendar ([\s\S]*?)December (\d{1,2})\s*[-–]\s*(\d{1,2}) HSBC BWF World Tour Finals \(([^)]+)\)\s*-\s*FINALS/);
  if (!calendar) throw new Error('The official Finals calendar format changed.');
  return { id: `finals-${calendar[1]}`, name: `HSBC BWF World Tour Finals ${calendar[1]}`, level: 'World Tour Finals', startDate: `${calendar[1]}-12-${calendar[3].padStart(2, '0')}`, endDate: `${calendar[1]}-12-${calendar[4].padStart(2, '0')}`, location: calendar[5], url: 'https://bwfworldtourfinals.bwfbadminton.com/', sourceUrl: BADMINTON_FINALS_SOURCE, verifiedAt };
}

export function createBadmintonService(provider: typeof fetch = fetch, clock = Date.now) {
  const saved = new Map<string, BadmintonSnapshot>();
  const pending = new Map<string, Promise<BadmintonSnapshot>>();
  let retryAt = 0;
  const load = (now: number, force: boolean) => {
    const window = badmintonWindow(now), key = window.months.join(',');
    const previous = saved.get(key);
    if (previous && !force && now - Date.parse(previous.fetchedAt) < BADMINTON_REFRESH_MS) return Promise.resolve({ ...previous, cached: true });
    if (pending.has(key)) return pending.get(key)!;
    const task = (async () => {
      const fetchedAt = new Date(now).toISOString();
      const months = await Promise.all(window.months.map(async month => {
        const events: BadmintonTournament[] = [];
        let pages = 1;
        for (let page = 1; page <= pages; page++) {
          const url = `${BADMINTON_SOURCE}?category%5B0%5D=all&year=${month.slice(0, 4)}&month=${Number(month.slice(5))}&page=${page}`;
          const response = await provider(url, { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(12_000) });
          if (!response.ok) throw new Error('The official association calendar could not be reached.');
          const parsed = parseBadmintonCalendar(await response.text(), month, url, fetchedAt);
          pages = parsed.pages;
          events.push(...parsed.tournaments);
        }
        return events;
      }));
      const events = months.flat();
      if (window.months.some(month => month.endsWith('-12'))) {
        const response = await provider(BADMINTON_FINALS_SOURCE, { signal: AbortSignal.timeout(12_000) });
        if (!response.ok) throw new Error('The official Finals calendar could not be reached.');
        const finals = parseBadmintonFinals(await response.text(), fetchedAt);
        if (finals.startDate >= window.start && finals.endDate <= window.end && !events.some(event => event.level === 'World Tour Finals')) events.push(finals);
      }
      const tournaments = [...new Map(events.map(item => [item.id, item])).values()].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name));
      if (previous?.tournaments.some(event => !tournaments.some(current => current.id === event.id))) throw new Error('The refreshed calendar omitted previously listed tournaments.');
      const snapshot: BadmintonSnapshot = { version: 1, fetchedAt, windowStart: window.start, windowEnd: window.end, tournaments, cached: false };
      if (!badmintonSnapshotValid(snapshot)) throw new Error('The tournament calendar could not be validated.');
      saved.set(key, snapshot);
      for (const old of saved.keys()) if (saved.size > 3 && old !== key) saved.delete(old);
      return snapshot;
    })().finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  };
  return async (request: Request) => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    const url = new URL(request.url), now = clock();
    if (url.pathname !== '/api/badminton') return new Response('Not found', { status: 404 });
    if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    if ([...url.searchParams].some(([key, value]) => key !== 'refresh' || value !== '1')) return Response.json({ error: 'Invalid calendar request.' }, { status: 400, headers });
    const fallback = () => saved.get(badmintonWindow(now).months.join(','));
    try {
      if (now < retryAt) throw new Error('The calendar is temporarily unavailable.');
      return Response.json(await load(now, url.searchParams.has('refresh')), { headers });
    } catch {
      retryAt = Math.max(retryAt, now + 60_000);
      const snapshot = fallback();
      const warning = 'Calendar refresh unavailable. Check the official event site for changes.';
      return Response.json(snapshot ? { ...snapshot, cached: true, warning } : { error: warning }, { status: snapshot ? 200 : 502, headers: { ...headers, 'Retry-After': '60' } });
    }
  };
}

export const handleBadmintonRequest = createBadmintonService();
