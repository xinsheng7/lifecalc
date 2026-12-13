import type { EarningsTiming, StockEarningsEvent, StockEarningsResponse } from '../types/stockCalendar.ts';

export interface StockEarningsDiagnostic {
  event: string;
  code: string;
  status?: number;
}

interface StockEarningsServiceOptions {
  fetcher?: typeof fetch;
  now?: () => number;
  log?: (entry: StockEarningsDiagnostic) => void;
}

const STOCK_EARNINGS_SCANNER_URL = 'https://scanner.tradingview.com/america/scan';
const STOCK_EARNINGS_TTL_MS = 15 * 60 * 1000;
const STOCK_EARNINGS_MIN_MCAP = 5_000_000_000;
const STOCK_EARNINGS_COLUMNS = [
  'name',
  'description',
  'market_cap_basic',
  'earnings_release_next_date',
  'earnings_release_next_trading_date_fq',
  'earnings_per_share_forecast_next_fq',
  'revenue_forecast_next_fq',
];

const US_EARNINGS_SYMBOL_PATTERN = /^(NASDAQ|NYSE|AMEX):[A-Z0-9][A-Z0-9.-]{0,19}$/;

function formatUtcIsoDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function getEasternDateAndMinutes(seconds: number): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(seconds * 1000));
  const lookup = (type: string) => parts.find(part => part.type === type)?.value ?? '00';
  const year = lookup('year');
  const month = lookup('month');
  const day = lookup('day');
  const hour = Number(lookup('hour'));
  const minute = Number(lookup('minute'));
  return {
    date: `${year}-${month}-${day}`,
    minutes: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
  };
}

export function classifyEarningsTiming(releaseSeconds: number): { timing: EarningsTiming; hasExactTime: boolean; easternDate: string } {
  const normalizedMod = ((Math.trunc(releaseSeconds) % 86400) + 86400) % 86400;
  const eastern = getEasternDateAndMinutes(releaseSeconds);
  // TradingView uses 00:00 UTC or 12:00 UTC as date-only placeholders when exact release timing is unconfirmed.
  if (normalizedMod === 0 || normalizedMod === 43200) {
    return { timing: 'tba', hasExactTime: false, easternDate: eastern.date };
  }
  if (eastern.minutes < 9 * 60 + 30) {
    return { timing: 'before-open', hasExactTime: true, easternDate: eastern.date };
  }
  if (eastern.minutes >= 16 * 60) {
    return { timing: 'after-close', hasExactTime: true, easternDate: eastern.date };
  }
  return { timing: 'during-market', hasExactTime: true, easternDate: eastern.date };
}

function parseFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseEarningsRow(row: unknown): StockEarningsEvent | null {
  if (!row || typeof row !== 'object') return null;
  const candidate = row as { s?: unknown; d?: unknown };
  if (typeof candidate.s !== 'string' || !US_EARNINGS_SYMBOL_PATTERN.test(candidate.s) || !Array.isArray(candidate.d)) {
    return null;
  }
  const [rawTicker, rawDescription, rawMarketCap, rawNextDate, rawTradingDate, rawEpsForecast, rawRevForecast] = candidate.d;
  const releaseSeconds = parseFiniteNumber(rawNextDate);
  if (releaseSeconds === null || releaseSeconds < Date.UTC(2020, 0, 1) / 1000) return null;

  const tradingSeconds = parseFiniteNumber(rawTradingDate);
  const { timing, hasExactTime, easternDate } = classifyEarningsTiming(releaseSeconds);
  const ticker = typeof rawTicker === 'string' && rawTicker.trim() ? rawTicker.trim().toUpperCase() : candidate.s.split(':')[1] ?? candidate.s;
  const name = typeof rawDescription === 'string' && rawDescription.trim() ? rawDescription.trim() : ticker;
  const marketCap = parseFiniteNumber(rawMarketCap);

  return {
    symbol: candidate.s,
    ticker,
    name,
    releaseAt: new Date(releaseSeconds * 1000).toISOString(),
    tradingDate: tradingSeconds !== null && tradingSeconds > 0 ? formatUtcIsoDate(tradingSeconds) : easternDate,
    timing,
    hasExactTime,
    epsForecast: parseFiniteNumber(rawEpsForecast),
    revenueForecast: parseFiniteNumber(rawRevForecast),
    marketCap: marketCap !== null && marketCap > 0 ? marketCap : null,
  };
}

function sortEarningsEvents(events: StockEarningsEvent[]): StockEarningsEvent[] {
  return [...events].sort((left, right) => {
    const dateCmp = left.tradingDate.localeCompare(right.tradingDate);
    if (dateCmp !== 0) return dateCmp;
    const timingOrder: Record<EarningsTiming, number> = {
      'before-open': 0,
      'during-market': 1,
      'after-close': 2,
      tba: 3,
    };
    const timingCmp = timingOrder[left.timing] - timingOrder[right.timing];
    if (timingCmp !== 0) return timingCmp;
    return (right.marketCap ?? 0) - (left.marketCap ?? 0);
  });
}

export function normalizeEarningsSymbols(rawSymbols: string | null): string[] {
  if (!rawSymbols) return [];
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const part of rawSymbols.split(',')) {
    const normalized = part.trim().toUpperCase();
    if (!US_EARNINGS_SYMBOL_PATTERN.test(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    valid.push(normalized);
    if (valid.length >= 24) break;
  }
  return valid.sort();
}

export function createStockEarningsService(options: StockEarningsServiceOptions = {}) {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now;
  const log = options.log ?? (entry => console.warn('[stock-earnings]', JSON.stringify(entry)));

  const upcomingCache = new Map<number, { events: StockEarningsEvent[]; fetchedAt: number }>();
  const trackedCache = new Map<string, { events: StockEarningsEvent[]; fetchedAt: number }>();

  async function scanTradingView(body: Record<string, unknown>): Promise<StockEarningsEvent[]> {
    const response = await fetcher(STOCK_EARNINGS_SCANNER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      log({ event: 'scanner_http_error', code: response.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_HTTP', status: response.status });
      throw new Error(`UPSTREAM_HTTP_${response.status}`);
    }
    if (!response.headers.get('content-type')?.includes('json')) {
      log({ event: 'scanner_non_json', code: 'NON_JSON_RESPONSE', status: response.status });
      throw new Error('NON_JSON_RESPONSE');
    }
    const payload = await response.json();
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    const parsed: StockEarningsEvent[] = [];
    for (const row of rows) {
      const item = parseEarningsRow(row);
      if (item) parsed.push(item);
    }
    return sortEarningsEvents(parsed);
  }

  async function loadUpcoming(windowDays: number, forceRefresh: boolean): Promise<{ events: StockEarningsEvent[]; fetchedAt: number; stale: boolean }> {
    const cached = upcomingCache.get(windowDays);
    if (!forceRefresh && cached && now() - cached.fetchedAt < STOCK_EARNINGS_TTL_MS) {
      return { ...cached, stale: false };
    }
    const nowSec = Math.floor(now() / 1000);
    const startSec = nowSec - 18 * 3600;
    const endSec = nowSec + windowDays * 86400;
    try {
      const events = await scanTradingView({
        filter: [
          { left: 'earnings_release_next_date', operation: 'in_range', right: [startSec, endSec] },
          { left: 'market_cap_basic', operation: 'greater', right: STOCK_EARNINGS_MIN_MCAP },
          { left: 'is_primary', operation: 'equal', right: true },
          { left: 'typespecs', operation: 'has_none_of', right: ['preferred', 'etf'] },
        ],
        markets: ['america'],
        columns: STOCK_EARNINGS_COLUMNS,
        sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
        range: [0, 30],
      });
      const fetchedAt = now();
      upcomingCache.set(windowDays, { events, fetchedAt });
      return { events, fetchedAt, stale: false };
    } catch (error) {
      log({ event: 'upcoming_fetch_failed', code: error instanceof Error ? error.message : 'FETCH_FAILED' });
      if (cached) return { ...cached, stale: true };
      throw error;
    }
  }

  async function loadTracked(symbols: string[], forceRefresh: boolean): Promise<{ events: StockEarningsEvent[]; fetchedAt: number; stale: boolean }> {
    if (!symbols.length) return { events: [], fetchedAt: now(), stale: false };
    const cacheKey = symbols.join(',');
    const cached = trackedCache.get(cacheKey);
    if (!forceRefresh && cached && now() - cached.fetchedAt < STOCK_EARNINGS_TTL_MS) {
      return { ...cached, stale: false };
    }
    try {
      const events = await scanTradingView({
        symbols: { tickers: symbols, query: { types: [] } },
        columns: STOCK_EARNINGS_COLUMNS,
      });
      const cutoff = now() - 24 * 3600 * 1000;
      const upcomingTracked = events.filter(event => Date.parse(event.releaseAt) >= cutoff);
      const fetchedAt = now();
      if (!trackedCache.has(cacheKey) && trackedCache.size >= 100) {
        const oldestKey = trackedCache.keys().next().value;
        if (oldestKey !== undefined) trackedCache.delete(oldestKey);
      }
      trackedCache.set(cacheKey, { events: upcomingTracked, fetchedAt });
      return { events: upcomingTracked, fetchedAt, stale: false };
    } catch (error) {
      log({ event: 'tracked_fetch_failed', code: error instanceof Error ? error.message : 'FETCH_FAILED' });
      if (cached) return { ...cached, stale: true };
      throw error;
    }
  }

  return async function handle(request: Request): Promise<Response> {
    const headers = { 'Cache-Control': 'no-store', 'X-LifeCalc-Earnings': '1' };
    if (request.method !== 'GET') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    }
    const url = new URL(request.url);
    const rawDays = Number(url.searchParams.get('days') ?? '14');
    const windowDays = Number.isFinite(rawDays) ? Math.min(30, Math.max(7, Math.trunc(rawDays))) : 14;
    const forceRefresh = url.searchParams.get('refresh') === '1';
    const symbols = normalizeEarningsSymbols(url.searchParams.get('symbols'));

    const [upcomingResult, trackedResult] = await Promise.allSettled([
      loadUpcoming(windowDays, forceRefresh),
      loadTracked(symbols, forceRefresh),
    ]);

    const upcomingOk = upcomingResult.status === 'fulfilled' ? upcomingResult.value : null;
    const trackedOk = symbols.length > 0 && trackedResult.status === 'fulfilled' ? trackedResult.value : null;

    if (!upcomingOk && (!symbols.length || !trackedOk)) {
      return Response.json(
        { error: 'Upcoming US earnings are temporarily unavailable.' },
        { status: 502, headers },
      );
    }

    const trackedMissing = symbols.length > 0 && !trackedOk;
    const stale = Boolean(upcomingOk?.stale || trackedOk?.stale || !upcomingOk || trackedMissing);
    const fetchedAtMs = Math.min(
      upcomingOk?.fetchedAt ?? now(),
      trackedOk?.fetchedAt ?? now(),
    );
    const payload: StockEarningsResponse = {
      upcoming: upcomingOk?.events ?? [],
      tracked: trackedOk?.events ?? [],
      fetchedAt: new Date(fetchedAtMs).toISOString(),
      source: 'TradingView US screener',
      windowDays,
      ...(stale ? { stale: true, warning: 'Showing cached or partial earnings schedule while upstream refreshes.' } : {}),
    };
    return Response.json(payload, { headers });
  };
}

export const handleStockEarningsRequest = createStockEarningsService();
