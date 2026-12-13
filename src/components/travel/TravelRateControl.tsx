import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { TravelBudgetState } from '@/src/types/travel';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import { ensureDailyExchangeRate, fetchLatestRateToMyr } from '@/src/utils/exchangeRates';
import { getTravelDisplayCurrency, getTravelDisplayRate } from '@/src/utils/travelDisplayCurrency';

function msUntilNextLocalMidnight(now = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0);
  return Math.max(1_000, next.getTime() - now.getTime());
}

export function TravelRateControl({ budget, onChange }: { budget: TravelBudgetState; onChange: (update: LocalStorageUpdate<TravelBudgetState>) => void }) {
  const code = getTravelDisplayCurrency(budget);
  const skipAutoUpdate = budget.exchangeRateMode === 'manual' && !budget.displayCurrencyCode;
  const [status, setStatus] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef<AbortController | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (code === 'MYR' || skipAutoUpdate) return;
    let disposed = false;
    let autoController: AbortController | null = null;
    let midnightTimer: number | undefined;

    const runDailyUpdate = async () => {
      if (disposed || request.current) return;
      autoController?.abort();
      const controller = new AbortController();
      autoController = controller;
      try {
        const snapshot = await ensureDailyExchangeRate(code, controller.signal);
        if (disposed || controller.signal.aborted || !snapshot) return;
        onChangeRef.current(current => getTravelDisplayCurrency(current) === code ? { ...current, displayCurrencyCode: code } : current);
      } catch {
        // Offline or transient failure: preserve existing cached/preset rate quietly.
      } finally {
        if (autoController === controller) autoController = null;
      }
    };

    const scheduleMidnightCheck = () => {
      window.clearTimeout(midnightTimer);
      midnightTimer = window.setTimeout(() => {
        void runDailyUpdate();
        if (!disposed) scheduleMidnightCheck();
      }, msUntilNextLocalMidnight());
    };

    const handleVisible = () => {
      if (document.visibilityState === 'visible') void runDailyUpdate();
    };
    const handleFocus = () => {
      void runDailyUpdate();
    };

    void runDailyUpdate();
    scheduleMidnightCheck();
    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleFocus);

    return () => {
      disposed = true;
      autoController?.abort();
      window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleFocus);
    };
  }, [code, skipAutoUpdate]);

  if (code === 'MYR') return null;
  const hasRate = Boolean(getTravelDisplayRate(budget));
  const defaultHint = !hasRate
    ? `Refresh to load a dated ${code} conversion rate.`
    : skipAutoUpdate
      ? ''
      : 'Auto-updates daily.';
  return <div className="travel-rate-control"><button type="button" disabled={refreshing} aria-busy={refreshing} title={`Refresh the ${code} equivalent without changing expenses`} onClick={async () => {
    const controller = new AbortController();
    request.current?.abort(); request.current = controller;
    setRefreshing(true); setStatus('Checking…');
    try {
      await fetchLatestRateToMyr(code, controller.signal);
      if (controller.signal.aborted) return;
      onChange(current => getTravelDisplayCurrency(current) === code ? { ...current, displayCurrencyCode: code } : current);
      setStatus('Display rate updated.');
    } catch { if (!controller.signal.aborted) setStatus('Offline · display rate preserved'); }
    finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setRefreshing(false);
    }
  }}><RefreshCw size={14} aria-hidden="true" className={refreshing ? 'travel-rate-spin' : undefined} /><span>{refreshing ? 'Updating…' : 'Refresh display rate'}</span></button><small role="status">{status || defaultHint}</small></div>;
}
