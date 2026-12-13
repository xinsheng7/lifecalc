import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBadmintonResultsService, parseBadmintonResultsPost } from '../../src/server/badmintonResults';
import { badmintonGameWinner, badmintonGamesWon, badmintonMatchDay, badmintonMatchStart, badmintonResultsValid, badmintonScheduleTime } from '../../src/utils/badmintonResults';
import type { BadmintonTournament } from '../../src/types/badminton';
import type { BadmintonResultsSnapshot } from '../../src/types/badmintonResults';

const now = Date.parse('2026-11-15T02:00:00Z');
const tournament: BadmintonTournament = { id: '5216', name: 'Kumamoto Masters Japan 2026', level: 'Super 500', startDate: '2026-11-10', endDate: '2026-11-15', location: 'Kumamoto, Japan', url: 'https://bwfworldtour.bwfbadminton.com/tournament/5216/kumamoto-masters-japan-2026/overview/', sourceUrl: 'https://www.badminton.or.jp/tournament', verifiedAt: new Date(now).toISOString() };
const sourceUrl = 'https://badmintonworldtour.com/kumamoto-japan-masters-2026-daily-schedule-order-of-play-and-results/';
function row(status = 'Final', scores = '12–21, 21–15, 11–21', winner = 1) {
  return `<tr><td class="bwt-match-no">1</td><td>09:00</td><td><span class="bwt-event-code">MS</span><span class="bwt-event-round">SF</span></td><td class="bwt-player-cell${winner === 0 ? ' bwt-winner' : ''}"><span class="bwt-player-name">Alwi Farhan</span><span class="bwt-player-country">INA · Seed 6</span></td><td class="bwt-player-cell${winner === 1 ? ' bwt-winner' : ''}"><span class="bwt-player-name">Lakshya Sen</span><span class="bwt-player-country">IND</span></td><td><span class="bwt-score-result">${scores}</span><span class="bwt-result-status">${status}</span></td><td>70 min</td></tr>`;
}
function post(rows = row()) {
  return { id: 29108, link: sourceUrl, title: { rendered: 'Kumamoto Japan Masters 2026 Daily Schedule, Order of Play and Results' }, modified_gmt: '2026-11-14T16:26:10', content: { rendered: `<details class="bwt-day-accordion"><span class="bwt-day-date">Saturday, 14 November 2026</span><span class="bwt-day-summary-meta">Semifinals · 1 Matches · Completed</span><section class="bwt-court-block"><h3>Court 1</h3><table class="bwt-match-table">${rows}</table></section></details>` } };
}
afterEach(() => vi.useRealTimers());

describe('reported badminton result validation', () => {
  it('counts only finished games, including deuce, without awarding the unfinished retirement game', () => {
    vi.useFakeTimers().setSystemTime(now);
    const match = parseBadmintonResultsPost(post(), tournament, new Date(now).toISOString()).matches[0];
    expect(badmintonGamesWon(match)).toEqual([1, 2]);
    expect(badmintonGamesWon({ ...match, games: [[21, 19], [23, 21]], winner: 0 })).toEqual([2, 0]);
    expect(badmintonGamesWon({ ...match, status: 'retired', games: [[18, 21], [21, 8], [11, 4]], winner: 0 })).toEqual([1, 1]);
    expect(badmintonGamesWon({ ...match, status: 'retired', games: [[6, 11]], winner: 1 })).toEqual([0, 0]);
    expect(badmintonGamesWon({ ...match, status: 'walkover', games: [] })).toEqual([0, 0]);
    expect(badmintonGameWinner([30, 29])).toBe(0);
    expect(badmintonGameWinner([28, 30])).toBe(1);
    for (const game of [[11, 4], [20, 20], [21, 20], [29, 28], [30, 27], [22, 10], [-1, 21], [21.5, 10]]) expect(badmintonGameWinner(game as [number, number])).toBeUndefined();
  });
  it('shows the tournament calendar weekday without using the execution host time zone', () => {
    expect(badmintonMatchDay('2026-11-15')).toBe('Sunday, 15 Nov 2026');
    expect(badmintonMatchDay('2026-11-14')).toBe('Saturday, 14 Nov 2026');
  });
  it('preserves score orientation, names, countries, round, date and explicit winner', () => {
    vi.useFakeTimers().setSystemTime(now);
    const data = parseBadmintonResultsPost(post(), tournament, new Date(now).toISOString());
    expect(data.matches[0]).toMatchObject({ date: '2026-11-14', round: 'SF', discipline: 'MS', games: [[12, 21], [21, 15], [11, 21]], winner: 1, sides: [{ names: ['Alwi Farhan'], country: 'INA' }, { names: ['Lakshya Sen'], country: 'IND' }] });
    expect(data.sourceUpdatedAt).toBe('2026-11-14T16:26:10Z');
    expect(badmintonResultsValid(data, '5216')).toBe(true);
  });
  it('keeps retirements and scheduled matches distinct from completed scores', () => {
    vi.useFakeTimers().setSystemTime(now);
    expect(parseBadmintonResultsPost(post(row('Retired', '6–11', 1)), tournament, new Date(now).toISOString()).matches[0]).toMatchObject({ status: 'retired', games: [[6, 11]], winner: 1 });
    const scheduled = parseBadmintonResultsPost(post(row('Upcoming', '', -1)), tournament, new Date(now).toISOString());
    expect(scheduled.matches[0]).toMatchObject({ status: 'scheduled', games: [] });
    expect(scheduled.matches[0].winner).toBeUndefined();
  });
  it('preserves court order and converts published local times to MYT with their qualifiers', () => {
    vi.useFakeTimers().setSystemTime(now);
    const timedPost = (clock: string, kind: string, note = 'Match times are shown in Japan Standard Time (JST).') => {
      const value = post(row('Upcoming', '', -1).replace('<td>09:00</td>', `<td><span class="bwt-match-local-time">${clock}</span><span class="bwt-match-time-type">${kind}</span></td>`));
      value.content.rendered = `<p>${note}</p>${value.content.rendered}`;
      return value;
    };
    const read = (clock: string, kind: string, note?: string) => parseBadmintonResultsPost(timedPost(clock, kind, note), tournament, new Date(now).toISOString()).matches[0];
    const start = read('11:00', 'Starts');
    expect(start).toMatchObject({ order: 1, scheduledTime: { local: '11:00', utcOffsetMinutes: 540, kind: 'starts' } });
    expect(badmintonScheduleTime(start)).toEqual({ label: '10:00 MYT', qualifier: 'Starts' });
    expect(badmintonMatchStart(start)).toBe(Date.parse('2026-11-14T02:00:00Z'));
    expect(badmintonScheduleTime(read('11:50', 'Followed by'))).toEqual({ label: '10:50 MYT', qualifier: 'Estimated · Followed by' });
    expect(badmintonScheduleTime(read('14:00', 'Not before')).qualifier).toBe('Not before');
    expect(badmintonScheduleTime(read('15:00', 'Subject to change')).qualifier).toBe('Estimated');
    expect(badmintonScheduleTime(read('00:30', 'Starts')).label).toBe('23:30 MYT · 13 Nov 2026');
    expect(badmintonScheduleTime(read('11:00', 'Starts', 'Times are listed in UTC+8.')).label).toBe('11:00 MYT');
    expect(badmintonScheduleTime(read('11:00', 'Starts', 'Times are listed in GMT+05:30.')).label).toBe('13:30 MYT');
    expect(read('11:00', 'Starts', 'Times are listed in Central European Time, with conversions to Japan Standard Time.').scheduledTime?.utcOffsetMinutes).toBeUndefined();
    expect(read('11:00', 'Starts', 'Times are listed in UTC+8unknown.').scheduledTime?.utcOffsetMinutes).toBeUndefined();
    const unknown = read('11:00', 'Starts', 'Time zone not published; selected conversion UTC+8 10:00.');
    expect(unknown.scheduledTime?.utcOffsetMinutes).toBeUndefined();
    expect(badmintonMatchStart(unknown)).toBeUndefined();
    expect(badmintonScheduleTime(unknown)).toEqual({ label: '11:00 local time', qualifier: 'Starts · Time zone unconfirmed' });
    expect(badmintonScheduleTime({ ...start, scheduledTime: undefined }).label).toBe('Time TBC');
    for (const clock of ['24:00', '11:99', '9:00', 'TBC']) expect(() => read(clock, 'Starts')).toThrow();
    for (const offset of [-721, 841, 8.5, NaN]) {
      const value = parseBadmintonResultsPost(timedPost('11:00', 'Starts'), tournament, new Date(now).toISOString());
      value.matches[0].scheduledTime!.utcOffsetMinutes = offset;
      expect(badmintonResultsValid(value, tournament.id)).toBe(false);
    }
  });
  it('rejects mismatched events, unknown hosts, incomplete match counts and impossible winners', () => {
    vi.useFakeTimers().setSystemTime(now);
    const wrong = post(); wrong.title.rendered = 'Hong Kong Open 2026 Results';
    expect(() => parseBadmintonResultsPost(wrong, tournament, new Date(now).toISOString())).toThrow();
    const unsafe = post(); unsafe.link = 'https://badmintonworldtour.com.evil.test/report';
    expect(() => parseBadmintonResultsPost(unsafe, tournament, new Date(now).toISOString())).toThrow();
    const incomplete = post(); incomplete.content.rendered = incomplete.content.rendered.replace('1 Matches', '10 Matches');
    expect(() => parseBadmintonResultsPost(incomplete, tournament, new Date(now).toISOString())).toThrow();
    expect(() => parseBadmintonResultsPost(post(row('Final', '21–19, 21–15', 1)), tournament, new Date(now).toISOString())).toThrow();
  });
  it('rejects invalid game endings, duplicate matches and a report for another tournament', () => {
    vi.useFakeTimers().setSystemTime(now);
    const good = parseBadmintonResultsPost(post(), tournament, new Date(now).toISOString());
    for (const games of [[[21, 20], [21, 19]], [[22, 10], [21, 19]], [[30, 27], [21, 19]], [[21, 19], [21, 19], [21, 19]]]) {
      const data = structuredClone(good) as BadmintonResultsSnapshot;
      data.matches[0].games = games as [number, number][]; data.matches[0].winner = 0;
      expect(badmintonResultsValid(data, '5216')).toBe(false);
    }
    expect(badmintonResultsValid({ ...good, matches: [good.matches[0], good.matches[0]] }, '5216')).toBe(false);
    expect(badmintonResultsValid(good, '5218')).toBe(false);
  });
});

describe('public result API', () => {
  function provider() { return vi.fn<typeof fetch>(async input => new Response(JSON.stringify(new URL(String(input)).pathname.endsWith('/posts') ? [{ id: 29108, link: sourceUrl, title: post().title }] : post()), { headers: { 'Content-Type': 'application/json' } })); }
  it('discovers a matching public report, deduplicates, caches and retains dated results on outage', async () => {
    vi.useFakeTimers().setSystemTime(now);
    const fetcher = provider(); let clock = now;
    const service = createBadmintonResultsService(fetcher, () => clock, async () => tournament);
    const request = () => new Request('https://local/api/badminton/results?id=5216');
    const values = await Promise.all([service(request()), service(request())]);
    expect(values[0].status).toBe(200); expect(fetcher).toHaveBeenCalledTimes(2);
    expect((await (await service(request())).json()).cached).toBe(true); expect(fetcher).toHaveBeenCalledTimes(2);
    clock += 6 * 60_000; vi.setSystemTime(clock); fetcher.mockRejectedValue(new Error('Offline'));
    const fallback = await service(request()), saved = await fallback.json();
    expect(saved.cached).toBe(true); expect(saved.fetchedAt).toBe(new Date(now).toISOString()); expect(saved.warning).toBeTruthy();
    expect(fallback.headers.get('Retry-After')).toBe('60');
  });
  it('rejects arbitrary URLs and unlisted IDs and never returns fabricated empty results', async () => {
    vi.useFakeTimers().setSystemTime(now);
    const fetcher = provider(), service = createBadmintonResultsService(fetcher, () => now, async id => id === '5216' ? tournament : undefined);
    expect((await service(new Request('https://local/api/badminton/results?id=5216&url=https://evil.test'))).status).toBe(400);
    expect((await service(new Request('https://local/api/badminton/results?id=unknown'))).status).toBe(400);
    expect((await service(new Request('https://local/api/badminton/results?id=5218'))).status).toBe(404);
    expect((await service(new Request('https://local/api/badminton/results?id=5216', { method: 'POST' }))).status).toBe(405);
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockResolvedValue(new Response('[]', { headers: { 'Content-Type': 'application/json' } }));
    const response = await service(new Request('https://local/api/badminton/results?id=5216'));
    expect(response.status).toBe(502); expect((await response.json()).matches).toBeUndefined();
  });
});
