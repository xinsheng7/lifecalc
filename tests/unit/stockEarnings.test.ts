import { describe, expect, it, vi } from 'vitest';
import {
  classifyEarningsTiming,
  createStockEarningsService,
  normalizeEarningsSymbols,
} from '../../src/server/stockEarnings';

const NOW = Date.parse('2026-12-11T03:00:00Z');

function scannerRow(
  symbol: string,
  name: string,
  marketCap: number,
  releaseIso: string,
  tradingDateIso: string,
  epsForecast: number | null,
  revForecast: number | null,
) {
  return {
    s: symbol,
    d: [
      symbol.split(':')[1],
      name,
      marketCap,
      Math.floor(Date.parse(releaseIso) / 1000),
      Math.floor(Date.parse(`${tradingDateIso}T00:00:00Z`) / 1000),
      epsForecast,
      revForecast,
    ],
  };
}

describe('stock earnings classification & validation', () => {
  it('classifies before-open, after-close, intraday, and UTC placeholder timestamps honestly', () => {
    expect(classifyEarningsTiming(Date.parse('2026-12-17T11:39:00Z') / 1000)).toMatchObject({
      timing: 'before-open',
      hasExactTime: true,
      easternDate: '2026-12-17',
    });
    expect(classifyEarningsTiming(Date.parse('2026-12-17T21:01:00Z') / 1000)).toMatchObject({
      timing: 'after-close',
      hasExactTime: true,
      easternDate: '2026-12-17',
    });
    expect(classifyEarningsTiming(Date.parse('2026-12-17T16:00:00Z') / 1000)).toMatchObject({
      timing: 'during-market',
      hasExactTime: true,
    });
    expect(classifyEarningsTiming(Date.parse('2027-02-04T12:00:00Z') / 1000)).toMatchObject({
      timing: 'tba',
      hasExactTime: false,
    });
    expect(classifyEarningsTiming(Date.parse('2027-02-04T00:00:00Z') / 1000)).toMatchObject({
      timing: 'tba',
      hasExactTime: false,
    });
  });

  it('normalizes valid US earnings symbols, ignores MYX/invalid symbols, and deduplicates', () => {
    expect(
      normalizeEarningsSymbols(' nasdaq:mu, MYX:1155, BAD:XYZ, NYSE:ORCL, NASDAQ:MU, SP:SPX '),
    ).toEqual(['NASDAQ:MU', 'NYSE:ORCL']);
    expect(normalizeEarningsSymbols(null)).toEqual([]);
  });
});

describe('stock earnings service', () => {
  it('fetches, sorts, and caches upcoming and tracked earnings', async () => {
    const upcomingRows = [
      scannerRow('NASDAQ:MU', 'Micron Technology, Inc.', 900e9, '2026-12-17T21:01:00Z', '2026-12-17', 38.28, 61.8e9),
      scannerRow('NYSE:ACN', 'Accenture Plc', 160e9, '2026-12-17T11:39:00Z', '2026-12-17', 3.94, 19.3e9),
      scannerRow('NYSE:ORCL', 'Oracle Corporation', 300e9, '2026-12-14T12:00:00Z', '2026-12-14', 1.89, 21.3e9),
    ];
    const trackedRows = [
      scannerRow('NASDAQ:AAPL', 'Apple Inc.', 3500e9, '2027-02-04T12:00:00Z', '2027-02-04', 2.9, 130e9),
      scannerRow('NASDAQ:MU', 'Micron Technology, Inc.', 900e9, '2026-12-17T21:01:00Z', '2026-12-17', 38.28, 61.8e9),
    ];

    const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (Array.isArray(body?.symbols?.tickers)) {
        return Response.json({ totalCount: trackedRows.length, data: trackedRows });
      }
      return Response.json({ totalCount: upcomingRows.length, data: upcomingRows });
    });

    let tick = NOW;
    const handler = createStockEarningsService({ fetcher, now: () => tick, log: () => {} });

    const first = await handler(new Request('https://local/api/stocks/earnings?days=14&symbols=NASDAQ:MU,NASDAQ:AAPL'));
    expect(first.status).toBe(200);
    const data = await first.json();
    expect(data.upcoming.map((e: { symbol: string }) => e.symbol)).toEqual(['NYSE:ORCL', 'NYSE:ACN', 'NASDAQ:MU']);
    expect(data.upcoming[0]).toMatchObject({ symbol: 'NYSE:ORCL', timing: 'tba', hasExactTime: false });
    expect(data.upcoming[1]).toMatchObject({ symbol: 'NYSE:ACN', timing: 'before-open', hasExactTime: true });
    expect(data.upcoming[2]).toMatchObject({ symbol: 'NASDAQ:MU', timing: 'after-close', hasExactTime: true });
    expect(data.tracked.map((e: { symbol: string }) => e.symbol)).toEqual(['NASDAQ:MU', 'NASDAQ:AAPL']);
    expect(fetcher).toHaveBeenCalledTimes(2);

    // Subsequent call within TTL reuses cache without hitting upstream again.
    tick += 5 * 60 * 1000;
    const second = await handler(new Request('https://local/api/stocks/earnings?days=14&symbols=NASDAQ:AAPL,NASDAQ:MU'));
    expect(second.status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);

    // Force refresh after failure retains stale cached data with an explicit warning.
    fetcher.mockImplementation(async () => new Response('', { status: 503 }));
    const staleResp = await handler(
      new Request('https://local/api/stocks/earnings?days=14&symbols=NASDAQ:MU,NASDAQ:AAPL&refresh=1'),
    );
    expect(staleResp.status).toBe(200);
    const staleData = await staleResp.json();
    expect(staleData.stale).toBe(true);
    expect(staleData.warning).toBeTruthy();
    expect(staleData.upcoming).toHaveLength(3);
  });

  it('rejects non-GET requests and returns 502 when upstream fails with no cache', async () => {
    const fetcher = vi.fn(async () => new Response('<html>blocked</html>', { headers: { 'content-type': 'text/html' } }));
    const handler = createStockEarningsService({ fetcher, now: () => NOW, log: () => {} });

    expect((await handler(new Request('https://local/api/stocks/earnings', { method: 'POST' }))).status).toBe(405);
    expect((await handler(new Request('https://local/api/stocks/earnings'))).status).toBe(502);
  });
});
