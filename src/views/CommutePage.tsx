'use client';

import { useEffect, useMemo, useState } from 'react';
import { ComparisonTable } from '@/src/components/commute/ComparisonTable';
import { CommuteResultCard } from '@/src/components/commute/CommuteResultCard';
import { MonthlyImpact } from '@/src/components/commute/MonthlyImpact';
import { RouteCard } from '@/src/components/commute/RouteCard';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { ScenarioBar } from '@/src/components/common/ScenarioBar';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_COMMUTE_STATE, normalizeCommuteState } from '@/src/state/defaults';
import {
  cloneScenarioState,
  createCommuteScenarioCollection,
  createScenarioId,
  normalizeCommuteScenarioCollection,
} from '@/src/state/scenarios';
import type { CommuteState, Route } from '@/src/types/commute';
import type { ScenarioRecord } from '@/src/types/scenarios';
import { calculateCommuteComparison, calculateRouteCashCost } from '@/src/utils/commuteCalculator';

const FUEL_PRESETS = [
  { label: 'BUDI95', price: 1.99 },
  { label: 'RON95', price: 3.82 },
  { label: 'RON97', price: 4.30 },
  { label: 'BUDI Diesel', price: 2.10 },
  { label: 'Diesel', price: 4.72 },
];

export function CommutePage() {
  const [commute, setCommute] = useLocalStorage<CommuteState>('lifecalc.commute', DEFAULT_COMMUTE_STATE, normalizeCommuteState);
  const [scenarios, setScenarios] = useLocalStorage(
    'lifecalc.commuteScenarios',
    createCommuteScenarioCollection(commute),
    normalizeCommuteScenarioCollection,
  );
  const [removedScenario, setRemovedScenario] = useState<{ record: ScenarioRecord<CommuteState>; index: number } | null>(null);
  const { routeA, routeB, settings } = commute;
  const comparison = useMemo(() => calculateCommuteComparison(routeA, routeB, settings), [routeA, routeB, settings]);
  const routeACalculation = useMemo(() => calculateRouteCashCost(routeA, settings.fuelPricePerLiter), [routeA, settings.fuelPricePerLiter]);
  const routeBCalculation = useMemo(() => calculateRouteCashCost(routeB, settings.fuelPricePerLiter), [routeB, settings.fuelPricePerLiter]);

  const setScenarioQuery = (id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('scenario', id);
    window.history.replaceState({}, '', url);
  };

  const updateCommute = (nextCommute: CommuteState) => {
    const updatedAt = new Date().toISOString();
    setCommute(nextCommute);
    setScenarios({
      ...scenarios,
      items: scenarios.items.map((item) => item.id === scenarios.activeId
        ? { ...item, updatedAt, state: cloneScenarioState(nextCommute) }
        : item),
    });
  };

  const selectScenario = (id: string) => {
    const selected = scenarios.items.find((item) => item.id === id);
    if (!selected) return;
    setScenarios({ ...scenarios, activeId: id });
    setCommute(cloneScenarioState(selected.state));
    setScenarioQuery(id);
  };

  useEffect(() => {
    const requestedId = new URL(window.location.href).searchParams.get('scenario');
    if (requestedId && requestedId !== scenarios.activeId && scenarios.items.some((item) => item.id === requestedId)) {
      selectScenario(requestedId);
    } else if (!requestedId) {
      setScenarioQuery(scenarios.activeId);
    }
    // Scenario query initialization should only run when the stored collection is first resolved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenarios.items.length]);

  useEffect(() => {
    if (!removedScenario) return;
    const timeout = window.setTimeout(() => setRemovedScenario(null), 8_000);
    return () => window.clearTimeout(timeout);
  }, [removedScenario]);

  const createScenario = (duplicate: boolean) => {
    const id = createScenarioId('commute');
    const nextState = duplicate ? cloneScenarioState(commute) : cloneScenarioState(DEFAULT_COMMUTE_STATE);
    const nextRecord: ScenarioRecord<CommuteState> = {
      id,
      name: duplicate ? `${scenarios.items.find((item) => item.id === scenarios.activeId)?.name ?? 'Commute'} copy` : `Commute ${scenarios.items.length + 1}`,
      updatedAt: new Date().toISOString(),
      state: nextState,
    };
    setScenarios({ activeId: id, items: [...scenarios.items, nextRecord] });
    setCommute(nextState);
    setScenarioQuery(id);
  };

  const renameScenario = (name: string) => {
    setScenarios({
      ...scenarios,
      items: scenarios.items.map((item) => item.id === scenarios.activeId ? { ...item, name } : item),
    });
  };

  const deleteScenario = () => {
    if (scenarios.items.length <= 1) return;
    const index = scenarios.items.findIndex((item) => item.id === scenarios.activeId);
    if (index < 0) return;
    const items = scenarios.items.filter((item) => item.id !== scenarios.activeId);
    const nextActive = items[Math.min(index, items.length - 1)];
    setRemovedScenario({ record: scenarios.items[index], index });
    setScenarios({ activeId: nextActive.id, items });
    setCommute(cloneScenarioState(nextActive.state));
    setScenarioQuery(nextActive.id);
  };

  const undoDeleteScenario = () => {
    if (!removedScenario) return;
    const items = [...scenarios.items];
    items.splice(Math.min(removedScenario.index, items.length), 0, removedScenario.record);
    setScenarios({ activeId: removedScenario.record.id, items });
    setCommute(cloneScenarioState(removedScenario.record.state));
    setScenarioQuery(removedScenario.record.id);
    setRemovedScenario(null);
  };

  const swapRoutes = () => {
    updateCommute({
      ...commute,
      routeA: { ...routeB, name: routeB.name || 'Route A' },
      routeB: { ...routeA, name: routeA.name || 'Route B' },
    });
  };

  const copyRouteAToB = () => {
    updateCommute({
      ...commute,
      routeB: { ...routeA, name: `${routeA.name.trim() || 'Route A'} (Copy)` },
    });
  };

  const copyRouteBToA = () => {
    updateCommute({
      ...commute,
      routeA: { ...routeB, name: `${routeB.name.trim() || 'Route B'} (Copy)` },
    });
  };

  return (
    <div className="page-shell commute-page">
      <PageHeader
        eyebrow="Commute optimizer"
        title="What is your time worth today?"
        description="Compare the cash cost of two routes and see the real trade-off at a glance."
        control={(
          <div className="commute-header-controls">
            <NumberInput
              id="fuel-price"
              label="Fuel price"
              value={settings.fuelPricePerLiter}
              onChange={(fuelPricePerLiter) => updateCommute({ ...commute, settings: { ...settings, fuelPricePerLiter } })}
              prefix="RM"
              suffix="/ L"
              step={0.01}
            />
            <div className="fuel-presets-row" role="group" aria-label="Fuel presets">
              {FUEL_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={settings.fuelPricePerLiter === preset.price ? 'preset-chip preset-chip-active' : 'preset-chip'}
                  onClick={() => updateCommute({ ...commute, settings: { ...settings, fuelPricePerLiter: preset.price } })}
                >
                  {preset.label} RM{preset.price.toFixed(2)}
                </button>
              ))}
            </div>
            <p className="fuel-preset-note">
              Malaysia reference prices for 27 Aug–2 Sep 2026. Eligibility varies.{' '}
              <a href="https://www.mof.gov.my/portal/en/news/press-citations/ron97-unsubsidised-ron95-and-diesel-up-5-sen-for-aug-27-sept-2-mof" target="_blank" rel="noreferrer">MOF source</a>
            </p>
          </div>
        )}
      />

      <ScenarioBar
        label="Commute"
        icon="🚗"
        items={scenarios.items}
        activeId={scenarios.activeId}
        onSelect={selectScenario}
        onNew={() => createScenario(false)}
        onDuplicate={() => createScenario(true)}
        onRename={renameScenario}
        onDelete={deleteScenario}
      />

      <CommuteResultCard comparison={comparison} hourlyTimeValue={settings.hourlyTimeValue} />

      <div className="section-heading">
        <div>
          <p className="eyebrow">Your routes</p>
          <h2>Adjust the details</h2>
        </div>
        <div className="route-quick-actions">
          <button type="button" className="route-action-button" onClick={swapRoutes} title="Swap Route A and Route B">
            ⇄ Swap routes
          </button>
          <button type="button" className="route-action-button" onClick={copyRouteAToB} title="Copy Route A settings to Route B">
            Copy A → B
          </button>
          <button type="button" className="route-action-button" onClick={copyRouteBToA} title="Copy Route B settings to Route A">
            Copy B → A
          </button>
        </div>
      </div>

      <section className="route-grid" aria-label="Route inputs">
        <RouteCard route={routeA} routeKey="route-a" calculation={routeACalculation} onChange={(nextRoute: Route) => updateCommute({ ...commute, routeA: nextRoute })} />
        <RouteCard route={routeB} routeKey="route-b" calculation={routeBCalculation} onChange={(nextRoute: Route) => updateCommute({ ...commute, routeB: nextRoute })} />
      </section>

      <div className="commute-detail-grid">
        <ComparisonTable routeA={routeA} routeB={routeB} routeACalculation={routeACalculation} routeBCalculation={routeBCalculation} />
        <MonthlyImpact comparison={comparison} settings={settings} onChange={(nextSettings) => updateCommute({ ...commute, settings: nextSettings })} />
      </div>
      {removedScenario ? (
        <UndoNotice
          message={`Deleted ${removedScenario.record.name}.`}
          onUndo={undoDeleteScenario}
          onDismiss={() => setRemovedScenario(null)}
        />
      ) : null}
    </div>
  );
}
