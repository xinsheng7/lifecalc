import { useEffect, useRef, useState } from 'react';
import type { TravelBudgetState } from '@/src/types/travel';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import { fetchLatestRateToMyr } from '@/src/utils/exchangeRates';
import { getTravelDisplayCurrency, getTravelDisplayRate } from '@/src/utils/travelDisplayCurrency';

export function TravelRateControl({ budget, onChange }: { budget: TravelBudgetState; onChange: (update: LocalStorageUpdate<TravelBudgetState>) => void }) {
  const code = getTravelDisplayCurrency(budget);
  const [status, setStatus] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  if (code === 'MYR') return null;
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
    finally { if (!controller.signal.aborted) setRefreshing(false); }
  }}>{refreshing ? 'Updating…' : 'Refresh display rate'}</button><small role="status">{status || (!getTravelDisplayRate(budget) ? `Refresh to load a dated ${code} conversion rate.` : '')}</small></div>;
}
