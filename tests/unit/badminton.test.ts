import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBadmintonService, parseBadmintonCalendar, parseBadmintonFinals } from '../../src/server/badmintonProxy';
import { badmintonDay, badmintonSnapshotValid, badmintonStatus, badmintonWindow } from '../../src/utils/badminton';
import seed from '../../src/data/badmintonCalendar.json';
import type { BadmintonSnapshot } from '../../src/types/badminton';

const now = Date.parse('2026-11-15T02:00:00Z');
const checked = new Date(now).toISOString();
const source = 'https://www.badminton.or.jp/tournament?year=2026&month=11';
function card(level = 'HSBC BWF World Tour Super 500', slug = 'kumamoto-masters-japan-2026', dates = '2026.11.10 - 2026.11.15', id = '5216') {
  return `<li class="v-tournament__item"><div class="v-tournament__head"><span>${level}</span><span class="v-tournament__date">${dates}</span></div><div class="v-tournament__name"><h3 class="v-tournament__ttl">${slug}</h3><p class="v-tournament__place">熊本県 熊本市</p></div><a href="https://bwfworldtour.bwfbadminton.com/tournament/${id}/${slug}/results/2026-11-10">Event</a></li>`;
}
function html(cards = card(), pages = 1, month = '11') { return `<select name="year"><option value="2026" selected>2026</option></select><select name="month"><option value="${month}" selected>${month}</option></select><ul class="v-tournament__list">${cards}</ul><div class="p-pagination"><a class="p-pagination__link" href="?month=11&amp;page=${pages}">${pages}</a></div>`; }
const finalsHtml = '<h3>2026 Calendar</h3><p>December<br>09-13 HSBC BWF World Tour Finals (Hangzhou, China) - FINALS</p>';
afterEach(() => vi.useRealTimers());

describe('badminton calendar dates and validation', () => {
  it('uses the Malaysia date across UTC midnight and inclusive first/last days', () => {
    expect(badmintonDay('2026-11-14T16:01:00Z')).toBe('2026-11-15');
    const event = seed.tournaments.find(event => event.id === '5216')!;
    expect(badmintonStatus(event, '2026-11-09')).toBe('upcoming');
    expect(badmintonStatus(event, '2026-11-10')).toBe('ongoing');
    expect(badmintonStatus(event, '2026-11-15')).toBe('ongoing');
    expect(badmintonStatus(event, '2026-11-16')).toBe('recent');
    expect(badmintonWindow(Date.parse('2027-01-01T00:00Z'))).toEqual({ months: ['2026-12', '2027-01', '2027-02'], start: '2026-12-01', end: '2027-02-28' });
  });

  it('rejects corrupt, lower-tier, duplicate and unsafe saved data', () => {
    vi.useFakeTimers().setSystemTime(now);
    expect(badmintonSnapshotValid(seed)).toBe(true);
    const copy = () => structuredClone(seed) as BadmintonSnapshot;
    const unsafe = copy(); unsafe.tournaments[0].url = 'https://bwfbadminton.com.evil.test/tournament/1/a/';
    expect(badmintonSnapshotValid(unsafe)).toBe(false);
    const credentials = copy(); credentials.tournaments[0].sourceUrl = 'https://user:secret@www.badminton.or.jp/';
    expect(badmintonSnapshotValid(credentials)).toBe(false);
    const invalid = copy(); invalid.tournaments[0].startDate = '2026-10-32';
    expect(badmintonSnapshotValid(invalid)).toBe(false);
    const lower = copy(); (lower.tournaments[0] as unknown as { level: string }).level = 'Super 100';
    expect(badmintonSnapshotValid(lower)).toBe(false);
    const duplicate = copy(); duplicate.tournaments.push(duplicate.tournaments[0]);
    expect(badmintonSnapshotValid(duplicate)).toBe(false);
  });
});

describe('official association parsing', () => {
  it('extracts official dates, English names, location and pagination while excluding lower tiers and juniors', () => {
    const parsed = parseBadmintonCalendar(html(card() + card('HSBC BWF World Tour Super 100', 'kaohsiung-2026') + card('HSBC BWF World Tour Super 500', 'junior-open-2026'), 3), '2026-11', source, checked);
    expect(parsed.pages).toBe(3);
    expect(parsed.tournaments).toHaveLength(1);
    expect(parsed.tournaments[0]).toMatchObject({ name: 'Kumamoto Masters Japan 2026', level: 'Super 500', startDate: '2026-11-10', endDate: '2026-11-15', location: 'Kumamoto, Japan', url: 'https://bwfworldtour.bwfbadminton.com/tournament/5216/kumamoto-masters-japan-2026/overview/' });
  });

  it('ignores unclassified delegation travel dates and reads actual Finals competition dates from the organiser', () => {
    const travel = '<li class="v-tournament__item"><div class="v-tournament__head"><span class="v-tournament__date">2026.12.6 - 2026.12.14</span></div><div class="v-tournament__name"><h3 class="v-tournament__ttl">ワールドツアーファイナルズ2026</h3></div></li>';
    expect(parseBadmintonCalendar(html(travel, 1, '12'), '2026-12', source, checked).tournaments).toEqual([]);
    expect(parseBadmintonFinals(finalsHtml, checked)).toMatchObject({ startDate: '2026-12-09', endDate: '2026-12-13', location: 'Hangzhou, China' });
  });

  it('fails closed on challenge pages, wrong months, impossible dates and incomplete major events', () => {
    expect(() => parseBadmintonCalendar('<html>Just a moment</html>', '2026-11', source, checked)).toThrow();
    expect(() => parseBadmintonCalendar(html(), '2026-10', source, checked)).toThrow();
    expect(() => parseBadmintonCalendar(html(card(undefined, undefined, '2026.11.31 - 2026.12.2')), '2026-11', source, checked)).toThrow();
    expect(() => parseBadmintonCalendar(html().replace(/href="https:[^"]+"/, 'href="https://evil.test/"'), '2026-11', source, checked)).toThrow();
    expect(() => parseBadmintonCalendar(html(card(), 99), '2026-11', source, checked)).toThrow();
  });
});

describe('badminton API', () => {
  function provider() {
    return vi.fn<typeof fetch>(async input => {
      const url = new URL(String(input));
      if (url.hostname === 'www.yonexifb.com') return new Response(finalsHtml);
      const month = url.searchParams.get('month');
      return new Response(html(month === '11' ? card() : card('International Series', 'minor-2026', `2026.${month}.1 - 2026.${month}.5`), 1, month ?? '11'));
    });
  }
  it('deduplicates concurrent reads, caches, refreshes explicitly and retains original timestamps after failure', async () => {
    vi.useFakeTimers().setSystemTime(now);
    const fetcher = provider(); let clock = now;
    const service = createBadmintonService(fetcher, () => clock);
    const request = () => new Request('https://lifecalc.local/api/badminton');
    const responses = await Promise.all([service(request()), service(request())]);
    const first = await responses[0].json();
    expect(first.tournaments).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect((await (await service(request())).json()).cached).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(4);
    clock += 1000;
    await service(new Request('https://lifecalc.local/api/badminton?refresh=1'));
    expect(fetcher).toHaveBeenCalledTimes(8);
    fetcher.mockRejectedValue(new Error('Offline'));
    clock += 16 * 60_000;
    const fallback = await service(request()); const data = await fallback.json();
    expect(data.fetchedAt).toBe(new Date(now + 1000).toISOString());
    expect(data.cached).toBe(true); expect(data.warning).toContain('unavailable');
    expect(fallback.headers.get('Retry-After')).toBe('60');
  });

  it('validates route, query and method without fetching; a cold outage is unavailable, never an empty calendar', async () => {
    const fetcher = provider(), service = createBadmintonService(fetcher, () => now);
    expect((await service(new Request('https://local/api/badminton?url=https://evil.test'))).status).toBe(400);
    expect((await service(new Request('https://local/api/badminton', { method: 'POST' }))).status).toBe(405);
    expect((await service(new Request('https://local/api/other'))).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockRejectedValue(new Error('Offline'));
    const response = await service(new Request('https://local/api/badminton'));
    expect(response.status).toBe(502);
    expect((await response.json()).tournaments).toBeUndefined();
  });
});
