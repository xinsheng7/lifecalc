import { useEffect, useRef, useState } from 'react';
import type { StockEarningsEvent, StockEarningsResponse } from '@/src/types/stockCalendar';

const VALID_TIMINGS = new Set(['before-open', 'after-close', 'during-market', 'tba']);

function isEarningsEvent(value: unknown): value is StockEarningsEvent {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<StockEarningsEvent>;
  return (
    typeof item.symbol === 'string' &&
    typeof item.ticker === 'string' &&
    typeof item.name === 'string' &&
    typeof item.releaseAt === 'string' &&
    Number.isFinite(Date.parse(item.releaseAt)) &&
    typeof item.tradingDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.tradingDate) &&
    typeof item.timing === 'string' &&
    VALID_TIMINGS.has(item.timing) &&
    typeof item.hasExactTime === 'boolean' &&
    (item.epsForecast === null || typeof item.epsForecast === 'number') &&
    (item.revenueForecast === null || typeof item.revenueForecast === 'number') &&
    (item.marketCap === null || typeof item.marketCap === 'number')
  );
}

export function useStockEarnings(symbols: string, days = 14) {
  const [data, setData] = useState<StockEarningsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const forceNext = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const force = forceNext.current;
    forceNext.current = false;

    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams({ days: String(days) });
        if (symbols) params.set('symbols', symbols);
        if (force) params.set('refresh', '1');
        const response = await fetch(`/api/stocks/earnings?${params.toString()}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        });
        const contentType = response.headers.get('content-type') ?? '';
        if (response.ok && contentType.includes('text/html')) {
          throw new Error('API_NOT_JSON');
        }
        if (!response.ok) {
          throw new Error(`API_HTTP_${response.status}`);
        }
        if (!contentType.includes('application/json')) {
          throw new Error('API_NOT_JSON');
        }
        const json = await response.json();
        if (!Array.isArray(json?.upcoming) || !Array.isArray(json?.tracked) || typeof json?.fetchedAt !== 'string') {
          throw new Error('INVALID_RESPONSE');
        }
        const parsed: StockEarningsResponse = {
          upcoming: json.upcoming.filter(isEarningsEvent),
          tracked: json.tracked.filter(isEarningsEvent),
          fetchedAt: json.fetchedAt,
          source: typeof json.source === 'string' ? json.source : 'TradingView US screener',
          windowDays: typeof json.windowDays === 'number' ? json.windowDays : days,
          stale: Boolean(json.stale),
          warning: typeof json.warning === 'string' ? json.warning : undefined,
        };
        if (active) {
          setData(parsed);
          setError(null);
        }
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        const code = err instanceof Error ? err.message : 'REQUEST_FAILED';
        setError(
          code === 'API_NOT_JSON'
            ? 'Earnings calendar API returned HTML. Restart the LifeCalc server.'
            : 'Unable to load upcoming US earnings right now. Retry or open the full calendar links below.',
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [symbols, days, revision]);

  return {
    data,
    loading,
    error,
    refresh: () => {
      forceNext.current = true;
      setRevision(v => v + 1);
    },
  };
}
