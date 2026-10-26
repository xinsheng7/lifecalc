import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCircuitWinners } from '../../src/server/f1CircuitHistory';

const race = (season: string, round = '1', circuitId = 'marina_bay') => ({ season, round, date: `${season}-09-20`, time: '12:00:00Z', raceName: 'Singapore Grand Prix', Circuit: { circuitId }, Results: [{ position: '1', positionText: '1', Driver: { driverId: 'norris', givenName: 'Lando', familyName: 'Norris' }, Constructor: { constructorId: 'mclaren', name: 'McLaren' } }] });
const page = (total: number, races: ReturnType<typeof race>[]) => ({ MRData: { total: String(total), RaceTable: { Races: races } } });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('recent circuit winners', () => {
  it('uses the circuit, returns the newest five and preserves two events in the same year', () => {
    const races = [race('2020'), race('2021'), race('2022'), race('2023'), race('2024'), race('2024', '2'), race('2025', '1', 'sepang')];
    const winners = parseCircuitWinners(page(races.length, races), 'marina_bay', Date.parse('2026-10-11'));
    expect(winners.map(row => `${row.season}-${row.round}`)).toEqual(['2024-2', '2024-1', '2023-1', '2022-1', '2021-1']);
    expect(winners[0]).toMatchObject({ driver: { id: 'norris', name: 'Lando Norris' }, team: { id: 'mclaren', name: 'McLaren' } });
  });
  it('rejects future, disqualified, duplicate and ambiguous results', () => {
    const disqualified = race('2024'); disqualified.Results[0].positionText = 'D';
    const ambiguous = race('2023'); ambiguous.Results.push(ambiguous.Results[0]);
    expect(parseCircuitWinners(page(5, [race('2027'), disqualified, ambiguous, race('2022'), race('2022')]), 'marina_bay', Date.parse('2026-10-11'))).toHaveLength(1);
    expect(() => parseCircuitWinners({}, 'marina_bay')).toThrow('Invalid circuit');
  });
  it('jumps to the last results page and shares/cache requests', async () => {
    vi.resetModules();
    const { getCircuitHistory } = await import('../../src/server/f1CircuitHistory');
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(page(16, [race('2008')]))).mockResolvedValueOnce(Response.json(page(16, [race('2021'), race('2022'), race('2023'), race('2024'), race('2025')])));
    vi.stubGlobal('fetch', fetcher);
    const [first, second] = await Promise.all([getCircuitHistory('marina_bay'), getCircuitHistory('marina_bay')]);
    expect(first).toEqual(second);
    expect(first.winners[0].season).toBe('2025');
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toContain('offset=11');
    await getCircuitHistory('marina_bay');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('handles a new circuit and retries provider failures without caching them', async () => {
    vi.resetModules();
    const { getCircuitHistory } = await import('../../src/server/f1CircuitHistory');
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(Response.json(page(0, [])));
    vi.stubGlobal('fetch', fetcher);
    await expect(getCircuitHistory('madring')).rejects.toThrow('temporarily unavailable');
    await expect(getCircuitHistory('madring')).resolves.toMatchObject({ circuitId: 'madring', winners: [] });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(getCircuitHistory('../other')).rejects.toThrow('Invalid circuit');
  });
  it('exposes history through the shared API with method and path validation', async () => {
    vi.resetModules();
    const { handleF1Request } = await import('../../src/server/f1Proxy');
    const fetcher = vi.fn().mockResolvedValue(Response.json(page(0, [])));
    vi.stubGlobal('fetch', fetcher);
    const response = await handleF1Request(new Request('http://localhost/api/f1/circuits/madring/winners'));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ circuitId: 'madring', winners: [] });
    expect((await handleF1Request(new Request('http://localhost/api/f1/circuits/madring/winners', { method: 'POST' }))).status).toBe(405);
    expect((await handleF1Request(new Request('http://localhost/api/f1/circuits/invalid-id/winners'))).status).toBe(400);
  });
});
