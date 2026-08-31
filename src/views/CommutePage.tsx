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
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import { DEFAULT_COMMUTE_STATE, normalizeCommuteState } from '@/src/state/defaults';
import {
  cloneScenarioState,
  createCommuteScenarioCollection,
  createScenarioId,
  normalizeCommuteScenarioCollection,
} from '@/src/state/scenarios';
import type { CommuteState } from '@/src/types/commute';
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
  const [legacyCommute] = useLocalStorage<CommuteState>('lifecalc.commute', DEFAULT_COMMUTE_STATE, normalizeCommuteState);
  const initialScenarios = useMemo(() => createCommuteScenarioCollection(legacyCommute), [legacyCommute]);
  const [scenarios, setScenarios] = useLocalStorage(
    'lifecalc.commuteScenarios',
    initialScenarios,
    normalizeCommuteScenarioCollection,
  );
  const [selectedScenarioId, setSelectedScenarioId] = useState(() => {
    const requestedId = new URL(window.location.href).searchParams.get('scenario');
    return requestedId && scenarios.items.some((item) => item.id === requestedId)
      ? requestedId
      : scenarios.activeId;
  });
  const activeScenarioId = scenarios.items.some((item) => item.id === selectedScenarioId)
    ? selectedScenarioId
    : scenarios.activeId;
  const [removedScenario, setRemovedScenario] = useState<{ record: ScenarioRecord<CommuteState>; index: number } | null>(null);
  const commute = scenarios.items.find((item) => item.id === activeScenarioId)?.state
    ?? scenarios.items[0]?.state
    ?? legacyCommute;
  const { routeA, routeB, settings } = commute;
  const comparison = useMemo(() => calculateCommuteComparison(routeA, routeB, settings), [routeA, routeB, settings]);
  const routeACalculation = useMemo(() => calculateRouteCashCost(routeA, settings.fuelPricePerLiter), [routeA, settings.fuelPricePerLiter]);
  const routeBCalculation = useMemo(() => calculateRouteCashCost(routeB, settings.fuelPricePerLiter), [routeB, settings.fuelPricePerLiter]);

  const setScenarioQuery = (id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('scenario', id);
    window.history.replaceState({}, '', url);
  };

  const updateCommute = (update: LocalStorageUpdate<CommuteState>) => {
    const updatedAt = new Date().toISOString();
    setScenarios((currentScenarios) => ({
      ...currentScenarios,
      activeId: currentScenarios.items.some((item) => item.id === activeScenarioId)
        ? activeScenarioId
        : currentScenarios.activeId,
      items: currentScenarios.items.map((item) => {
        if (item.id !== activeScenarioId) return item;
        const nextCommute = typeof update === 'function' ? update(item.state) : update;
        return { ...item, updatedAt, state: cloneScenarioState(nextCommute) };
      }),
    }));
  };

  const selectScenario = (id: string) => {
    if (!scenarios.items.some((item) => item.id === id)) return;
    setSelectedScenarioId(id);
    setScenarios((currentScenarios) => currentScenarios.items.some((item) => item.id === id)
      ? { ...currentScenarios, activeId: id }
      : currentScenarios);
    setScenarioQuery(id);
  };

  useEffect(() => {
    if (!scenarios.items.some((item) => item.id === selectedScenarioId)) {
      setScenarioQuery(scenarios.activeId);
    }
  }, [scenarios.activeId, scenarios.items, selectedScenarioId]);

  useEffect(() => {
    if (!removedScenario) return;
    const timeout = window.setTimeout(() => setRemovedScenario(null), 8_000);
    return () => window.clearTimeout(timeout);
  }, [removedScenario]);

  const createScenario = (duplicate: boolean) => {
    const id = createScenarioId('commute');
    setScenarios((currentScenarios) => {
      const current = currentScenarios.items.find((item) => item.id === currentScenarios.activeId);
      const nextState = duplicate && current
        ? cloneScenarioState(current.state)
        : cloneScenarioState(DEFAULT_COMMUTE_STATE);
      const nextRecord: ScenarioRecord<CommuteState> = {
        id,
        name: duplicate ? `${current?.name ?? 'Commute'} copy` : `Commute ${currentScenarios.items.length + 1}`,
        updatedAt: new Date().toISOString(),
        state: nextState,
      };
      return { activeId: id, items: [...currentScenarios.items, nextRecord] };
    });
    setSelectedScenarioId(id);
    setScenarioQuery(id);
  };

  const renameScenario = (name: string) => {
    setScenarios((currentScenarios) => ({
      ...currentScenarios,
      items: currentScenarios.items.map((item) => item.id === activeScenarioId ? { ...item, name } : item),
    }));
  };

  const deleteScenario = async () => {
    let removed: { record: ScenarioRecord<CommuteState>; index: number } | null = null;
    let nextActiveId: string | null = null;
    await setScenarios((currentScenarios) => {
      if (currentScenarios.items.length <= 1) return currentScenarios;
      const index = currentScenarios.items.findIndex((item) => item.id === activeScenarioId);
      if (index < 0) return currentScenarios;
      const items = currentScenarios.items.filter((item) => item.id !== activeScenarioId);
      const nextActive = items[Math.min(index, items.length - 1)];
      removed = { record: currentScenarios.items[index], index };
      nextActiveId = nextActive.id;
      return { activeId: nextActive.id, items };
    });
    if (!removed || !nextActiveId) return;
    setRemovedScenario(removed);
    setSelectedScenarioId(nextActiveId);
    setScenarioQuery(nextActiveId);
  };

  const undoDeleteScenario = () => {
    if (!removedScenario) return;
    setScenarios((currentScenarios) => {
      if (currentScenarios.items.some((item) => item.id === removedScenario.record.id)) return currentScenarios;
      const items = [...currentScenarios.items];
      items.splice(Math.min(removedScenario.index, items.length), 0, removedScenario.record);
      return { activeId: removedScenario.record.id, items };
    });
    setSelectedScenarioId(removedScenario.record.id);
    setScenarioQuery(removedScenario.record.id);
    setRemovedScenario(null);
  };

  const swapRoutes = () => {
    updateCommute((current) => ({
      ...current,
      routeA: { ...current.routeB, name: current.routeB.name || 'Route A' },
      routeB: { ...current.routeA, name: current.routeA.name || 'Route B' },
    }));
  };

  const copyRouteAToB = () => {
    updateCommute((current) => ({
      ...current,
      routeB: { ...current.routeA, name: `${current.routeA.name.trim() || 'Route A'} (Copy)` },
    }));
  };

  const copyRouteBToA = () => {
    updateCommute((current) => ({
      ...current,
      routeA: { ...current.routeB, name: `${current.routeB.name.trim() || 'Route B'} (Copy)` },
    }));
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
              onChange={(fuelPricePerLiter) => updateCommute((current) => ({ ...current, settings: { ...current.settings, fuelPricePerLiter } }))}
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
                  onClick={() => updateCommute((current) => ({ ...current, settings: { ...current.settings, fuelPricePerLiter: preset.price } }))}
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
        items={scenarios.items}
        activeId={activeScenarioId}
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
        <RouteCard route={routeA} routeKey="route-a" calculation={routeACalculation} onChange={(nextRoute) => updateCommute((current) => ({
          ...current,
          routeA: typeof nextRoute === 'function' ? nextRoute(current.routeA) : nextRoute,
        }))} />
        <RouteCard route={routeB} routeKey="route-b" calculation={routeBCalculation} onChange={(nextRoute) => updateCommute((current) => ({
          ...current,
          routeB: typeof nextRoute === 'function' ? nextRoute(current.routeB) : nextRoute,
        }))} />
      </section>

      <div className="commute-detail-grid">
        <ComparisonTable routeA={routeA} routeB={routeB} routeACalculation={routeACalculation} routeBCalculation={routeBCalculation} />
        <MonthlyImpact comparison={comparison} settings={settings} onChange={(nextSettings) => updateCommute((current) => ({
          ...current,
          settings: typeof nextSettings === 'function' ? nextSettings(current.settings) : nextSettings,
        }))} />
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
