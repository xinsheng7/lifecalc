import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('F1 refresh request sharing', () => {
  it('shares simultaneous OpenF1 calls without caching a later manual check', async () => {
    vi.resetModules(); vi.useFakeTimers();
    const { openF1 } = await import('../../src/server/f1Championship');
    const fetcher = vi.fn().mockImplementation(async () => Response.json([{ session_key: 1 }]));
    vi.stubGlobal('fetch', fetcher);
    const first = openF1('sessions?year=2026&session_name=Race');
    const second = openF1('sessions?year=2026&session_name=Race');
    await expect(Promise.all([first, second])).resolves.toEqual([[{ session_key: 1 }], [{ session_key: 1 }]]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const later = openF1('sessions?year=2026&session_name=Race');
    await vi.runAllTimersAsync(); await later;
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('reuses the GP already verified during a sprint refresh, then rechecks on the next refresh', async () => {
    vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-11T00:00:00Z'));
    const { getChampionshipSnapshot } = await import('../../src/server/f1Championship');
    const race = { session_key: 100, meeting_key: 700, year: 2026, session_name: 'Race', date_start: '2026-10-04T07:00:00Z', date_end: '2026-10-04T09:00:00Z', circuit_short_name: 'Kuala Lumpur' };
    const sprint = { ...race, session_key: 101, meeting_key: 701, session_name: 'Sprint', date_start: '2026-10-10T07:00:00Z', date_end: '2026-10-10T08:00:00Z', circuit_short_name: 'Singapore' };
    const fetcher = vi.fn().mockImplementation(async (input: string) => {
      const url = new URL(input), endpoint = url.pathname.split('/').at(-1), session_key = Number(url.searchParams.get('session_key'));
      const row = { session_key, points_start: 100, points_current: 108, position_current: 1 };
      const data = endpoint === 'sessions' ? url.searchParams.has('session_name') ? [race] : [race, sprint]
        : endpoint === 'championship_drivers' ? [{ ...row, driver_number: 3 }]
        : endpoint === 'championship_teams' ? [{ ...row, team_name: 'Red Bull Racing' }]
        : endpoint === 'drivers' ? [{ driver_number: 3, first_name: 'Max', last_name: 'Verstappen', name_acronym: 'VER', team_name: 'Red Bull Racing' }]
        : endpoint === 'session_result' ? [{ driver_number: 3, position: 1 }]
        : [{ meeting_name: 'Grand Prix' }];
      return Response.json(data);
    });
    vi.stubGlobal('fetch', fetcher);
    const both = Promise.all([getChampionshipSnapshot('2026', true, 'race'), getChampionshipSnapshot('2026', true)]);
    await vi.runAllTimersAsync();
    const [gp, latest] = await both;
    expect(latest.previousRace).toBe(gp);
    expect(fetcher).toHaveBeenCalledTimes(12);
    const later = getChampionshipSnapshot('2026', true, 'race');
    await vi.runAllTimersAsync(); await later;
    expect(fetcher).toHaveBeenCalledTimes(18);
  });

  it('starts archived GP and sprint result requests together', async () => {
    vi.resetModules();
    const { addCalendarWinners } = await import('../../src/server/f1Calendar');
    const releases: (() => void)[] = [];
    const fetcher = vi.fn().mockImplementation(() => new Promise(resolve => releases.push(() => resolve(Response.json({ MRData: { RaceTable: { season: '2002', Races: [] } } })))));
    vi.stubGlobal('fetch', fetcher);
    const task = addCalendarWinners({ MRData: { RaceTable: { season: '2002', Races: [{ round: '1', date: '2002-03-03', Sprint: { date: '2002-03-02' }, Circuit: { circuitId: 'albert_park', circuitName: 'Albert Park', Location: { country: 'Australia' } } }] } } }, '2002', true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    releases.forEach(release => release());
    await expect(task).resolves.toHaveProperty('MRData.RaceTable.season', '2002');
  });
});
