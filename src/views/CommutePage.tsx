'use client';

import { useMemo } from 'react';
import { ComparisonTable } from '@/src/components/commute/ComparisonTable';
import { CommuteResultCard } from '@/src/components/commute/CommuteResultCard';
import { MonthlyImpact } from '@/src/components/commute/MonthlyImpact';
import { RouteCard } from '@/src/components/commute/RouteCard';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_COMMUTE_STATE, normalizeCommuteState } from '@/src/state/defaults';
import type { CommuteState } from '@/src/types/commute';
import { calculateCommuteComparison, calculateRouteCashCost } from '@/src/utils/commuteCalculator';

export function CommutePage() {
  const [commute, setCommute] = useLocalStorage<CommuteState>('lifecalc.commute', DEFAULT_COMMUTE_STATE, normalizeCommuteState);
  const { routeA, routeB, settings } = commute;
  const comparison = useMemo(() => calculateCommuteComparison(routeA, routeB, settings), [routeA, routeB, settings]);
  const routeACalculation = useMemo(() => calculateRouteCashCost(routeA, settings.fuelPricePerLiter), [routeA, settings.fuelPricePerLiter]);
  const routeBCalculation = useMemo(() => calculateRouteCashCost(routeB, settings.fuelPricePerLiter), [routeB, settings.fuelPricePerLiter]);

  return (
    <div className="page-shell">
      <PageHeader
        eyebrow="Commute optimizer"
        title="What is your time worth today?"
        description="Compare the cash cost of two routes and see the real trade-off at a glance."
        control={<NumberInput id="fuel-price" label="Fuel price" value={settings.fuelPricePerLiter} onChange={(fuelPricePerLiter) => setCommute({ ...commute, settings: { ...settings, fuelPricePerLiter } })} prefix="RM" suffix="/ L" step={0.01} />}
      />

      <CommuteResultCard comparison={comparison} />

      <div className="section-heading"><div><p className="eyebrow">Your routes</p><h2>Adjust the details</h2></div><p>Results update as you type.</p></div>
      <section className="route-grid" aria-label="Route inputs">
        <RouteCard route={routeA} routeKey="route-a" calculation={routeACalculation} onChange={(nextRoute) => setCommute({ ...commute, routeA: nextRoute })} />
        <RouteCard route={routeB} routeKey="route-b" calculation={routeBCalculation} onChange={(nextRoute) => setCommute({ ...commute, routeB: nextRoute })} />
      </section>

      <div className="commute-detail-grid">
        <ComparisonTable routeA={routeA} routeB={routeB} routeACalculation={routeACalculation} routeBCalculation={routeBCalculation} />
        <MonthlyImpact comparison={comparison} settings={settings} onChange={(nextSettings) => setCommute({ ...commute, settings: nextSettings })} />
      </div>
    </div>
  );
}
