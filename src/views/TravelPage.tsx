'use client';

import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { ScenarioBar } from '@/src/components/common/ScenarioBar';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { GettingThereCard } from '@/src/components/travel/GettingThereCard';
import { TravelTradeOffCard } from '@/src/components/travel/TravelTradeOffCard';
import { TripBudgetCard } from '@/src/components/travel/TripBudgetCard';
import { TripPresetsBar } from '@/src/components/travel/TripPresetsBar';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_TRAVEL_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
  normalizeTravelState,
} from '@/src/state/defaults';
import {
  cloneScenarioState,
  createCommuteScenarioCollection,
  createScenarioId,
  createTravelScenarioCollection,
  normalizeCommuteScenarioCollection,
  normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import type { CommuteState } from '@/src/types/commute';
import type { FinanceState } from '@/src/types/finance';
import type { ScenarioRecord } from '@/src/types/scenarios';
import type { TravelBudgetState, TravelState, TravelTab } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import {
  calculateRegionalTransport,
  calculateTravelTradeOffs,
  calculateTripBudget,
} from '@/src/utils/travelCalculator';
import {
  calculatePortfolioDailyInterest,
  calculateWeightedAnnualRate,
  getLiquidHoldings,
} from '@/src/utils/yieldCalculator';

interface TravelPageProps {
  routeTab?: TravelTab;
  onRouteTabChange?: (tab: TravelTab) => void;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeChangedFields<T extends object>(displayed: T, current: T, next: T): T {
  const mergeRecord = (
    displayedRecord: Record<string, unknown>,
    currentRecord: Record<string, unknown>,
    nextRecord: Record<string, unknown>,
  ): Record<string, unknown> => {
    const result = { ...currentRecord };
    Object.keys(nextRecord).forEach((key) => {
      if (Object.is(nextRecord[key], displayedRecord[key])) return;
      result[key] = isPlainRecord(nextRecord[key])
        && isPlainRecord(displayedRecord[key])
        && isPlainRecord(currentRecord[key])
        ? mergeRecord(displayedRecord[key], currentRecord[key], nextRecord[key])
        : nextRecord[key];
    });
    return result;
  };

  return mergeRecord(
    displayed as Record<string, unknown>,
    current as Record<string, unknown>,
    next as Record<string, unknown>,
  ) as T;
}

export function TravelPage({ routeTab, onRouteTabChange }: TravelPageProps = {}) {
  const [legacyTravel] = useLocalStorage<TravelState>(
    'lifecalc.travel',
    DEFAULT_TRAVEL_STATE,
    normalizeTravelState,
  );
  const [legacyCommute] = useLocalStorage<CommuteState>(
    'lifecalc.commute',
    DEFAULT_COMMUTE_STATE,
    normalizeCommuteState,
  );
  const initialCommuteScenarios = useMemo(() => createCommuteScenarioCollection(legacyCommute), [legacyCommute]);
  const [commuteScenarios] = useLocalStorage(
    'lifecalc.commuteScenarios',
    initialCommuteScenarios,
    normalizeCommuteScenarioCollection,
  );
  const [finance] = useLocalStorage<FinanceState>(
    'lifecalc.finance',
    DEFAULT_FINANCE_STATE,
    normalizeFinanceState,
  );
  const initialTravelScenarios = useMemo(() => createTravelScenarioCollection(legacyTravel), [legacyTravel]);
  const [scenarios, setScenarios] = useLocalStorage(
    'lifecalc.travelScenarios',
    initialTravelScenarios,
    normalizeTravelScenarioCollection,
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
  const travel = scenarios.items.find((item) => item.id === activeScenarioId)?.state
    ?? scenarios.items[0]?.state
    ?? legacyTravel;
  const commute = commuteScenarios.items.find((item) => item.id === commuteScenarios.activeId)?.state
    ?? commuteScenarios.items[0]?.state
    ?? legacyCommute;

  const { budget, transport, activeTab: savedActiveTab } = travel;
  const activeTab = routeTab ?? savedActiveTab;
  const [replacedState, setReplacedState] = useState<{
    kind: 'budget' | 'transport';
    budget?: TravelBudgetState;
    transport?: TravelState['transport'];
  } | null>(null);
  const [removedScenario, setRemovedScenario] = useState<{ record: ScenarioRecord<TravelState>; index: number } | null>(null);

  const setScenarioQuery = (id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('scenario', id);
    window.history.replaceState({}, '', url);
  };

  const updateTravel = (update: LocalStorageUpdate<TravelState>) => {
    const updatedAt = new Date().toISOString();
    setScenarios((currentScenarios) => ({
      ...currentScenarios,
      activeId: currentScenarios.items.some((item) => item.id === activeScenarioId)
        ? activeScenarioId
        : currentScenarios.activeId,
      items: currentScenarios.items.map((item) => {
        if (item.id !== activeScenarioId) return item;
        const nextTravel = typeof update === 'function' ? update(item.state) : update;
        return { ...item, updatedAt, state: cloneScenarioState(nextTravel) };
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
    const id = createScenarioId('travel');
    setScenarios((currentScenarios) => {
      const current = currentScenarios.items.find((item) => item.id === currentScenarios.activeId);
      const nextState = duplicate && current
        ? cloneScenarioState(current.state)
        : cloneScenarioState(DEFAULT_TRAVEL_STATE);
      const nextRecord: ScenarioRecord<TravelState> = {
        id,
        name: duplicate ? `${current?.name ?? 'Trip'} copy` : `Trip ${currentScenarios.items.length + 1}`,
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
    let removed: { record: ScenarioRecord<TravelState>; index: number } | null = null;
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

  useEffect(() => {
    if (!replacedState) return;
    const timeout = window.setTimeout(() => setReplacedState(null), 8_000);
    return () => window.clearTimeout(timeout);
  }, [replacedState]);

  const budgetCalculation = useMemo(() => calculateTripBudget(budget), [budget]);
  const transportComparison = useMemo(
    () => calculateRegionalTransport(transport, commute.settings.fuelPricePerLiter),
    [transport, commute.settings.fuelPricePerLiter],
  );

  const liquidHoldings = getLiquidHoldings(finance.holdings);
  const dailyEarnings = calculatePortfolioDailyInterest(liquidHoldings);
  const weightedYield = calculateWeightedAnnualRate(liquidHoldings);
  const hourlyTimeValue = commute.settings.hourlyTimeValue ?? 30;

  const tradeOffs = useMemo(
    () =>
      calculateTravelTradeOffs(
        budgetCalculation.totalTripCostMyr,
        dailyEarnings,
        hourlyTimeValue,
        budget.monthsUntilTrip,
        weightedYield,
      ),
    [budgetCalculation.totalTripCostMyr, dailyEarnings, hourlyTimeValue, budget.monthsUntilTrip, weightedYield],
  );

  const handleSelectPreset = (presetState: TravelBudgetState) => {
    setReplacedState({ kind: 'budget', budget });
    updateTravel((current) => ({ ...current, budget: presetState }));
  };

  const handleSelectTransportPreset = (nextTransport: TravelState['transport']) => {
    setReplacedState({ kind: 'transport', transport });
    updateTravel((current) => ({ ...current, transport: nextTransport }));
  };

  const undoPresetReplacement = () => {
    if (!replacedState) return;
    updateTravel((current) => replacedState.kind === 'budget' && replacedState.budget
      ? { ...current, budget: replacedState.budget }
      : replacedState.transport
        ? { ...current, transport: replacedState.transport }
        : current);
    setReplacedState(null);
  };

  const handleTabChange = (tab: TravelTab) => {
    updateTravel((current) => ({ ...current, activeTab: tab }));
    onRouteTabChange?.(tab);
  };

  return (
    <div className="page-shell travel-page">
      <PageHeader
        eyebrow="Travel & trip optimizer"
        title="Plan vacations without guessing the trade-offs."
        description="Estimate international vacation budgets with dated, editable reference rates, compare regional transit options, and see how your trips are funded by your cash yield."
        accent="blue"
        control={(
          <div className="travel-header-summary">
            <span>Current trip target</span>
            <strong>{formatCurrency(budgetCalculation.totalTripCostMyr)}</strong>
            <small>
              {budget.destinationName || 'Vacation'} · {formatCurrency(budgetCalculation.costPerPersonMyr)}/pax ({budget.paxCount} {budget.paxCount === 1 ? 'pax' : 'pax'})
            </small>
          </div>
        )}
      />

      <ScenarioBar
        label="Travel"
        items={scenarios.items}
        activeId={activeScenarioId}
        onSelect={selectScenario}
        onNew={() => createScenario(false)}
        onDuplicate={() => createScenario(true)}
        onRename={renameScenario}
        onDelete={deleteScenario}
      />

      <div className="travel-tab-bar" role="tablist" aria-label="Travel views" onKeyDown={handleTabListKeyDown}>
        <button
          type="button"
          role="tab"
          id="travel-tab-budget"
          aria-controls="travel-panel-budget"
          aria-selected={activeTab === 'budget'}
          tabIndex={activeTab === 'budget' ? 0 : -1}
          className={activeTab === 'budget' ? 'travel-tab-btn travel-tab-active' : 'travel-tab-btn'}
          onClick={() => handleTabChange('budget')}
        >
          <span className="travel-tab-icon" aria-hidden="true">✈️</span>
          <span>Vacation Budget & Currency</span>
        </button>
        <button
          type="button"
          role="tab"
          id="travel-tab-transport"
          aria-controls="travel-panel-transport"
          aria-selected={activeTab === 'transport'}
          tabIndex={activeTab === 'transport' ? 0 : -1}
          className={activeTab === 'transport' ? 'travel-tab-btn travel-tab-active' : 'travel-tab-btn'}
          onClick={() => handleTabChange('transport')}
        >
          <span className="travel-tab-icon" aria-hidden="true">🚗</span>
          <span>Regional Transport (Drive vs. Fly vs. Train)</span>
        </button>
      </div>

      {activeTab === 'budget' ? (
        <div id="travel-panel-budget" role="tabpanel" aria-labelledby="travel-tab-budget" tabIndex={0}>
          <TripPresetsBar onSelectPreset={handleSelectPreset} activeDestination={budget.destinationName} />
          <TripBudgetCard
            key={`${activeScenarioId}:${budget.currencyCode}`}
            budget={budget}
            calculation={budgetCalculation}
            onChange={(nextBudget) => updateTravel((current) => ({
              ...current,
              budget: typeof nextBudget === 'function' ? nextBudget(current.budget) : nextBudget,
            }))}
          />
          <TravelTradeOffCard
            tradeOffs={tradeOffs}
            tripCostMyr={budgetCalculation.totalTripCostMyr}
            dailyEarnings={dailyEarnings}
            hourlyTimeValue={hourlyTimeValue}
            weightedYield={weightedYield}
            monthsUntilTrip={budget.monthsUntilTrip}
            onMonthsChange={(monthsUntilTrip) =>
              updateTravel((current) => ({
                ...current,
                budget: { ...current.budget, monthsUntilTrip },
              }))
            }
          />
        </div>
      ) : (
        <div id="travel-panel-transport" role="tabpanel" aria-labelledby="travel-tab-transport" tabIndex={0}>
          <GettingThereCard
            transport={transport}
            comparison={transportComparison}
            fuelPrice={commute.settings.fuelPricePerLiter}
            onChange={(nextTransport) => updateTravel((current) => ({
              ...current,
              transport: mergeChangedFields(transport, current.transport, nextTransport),
            }))}
            onSelectPreset={handleSelectTransportPreset}
          />
        </div>
      )}
      {replacedState ? (
        <UndoNotice
          message={`${replacedState.kind === 'budget' ? 'Trip' : 'Route'} preset applied.`}
          onUndo={undoPresetReplacement}
          onDismiss={() => setReplacedState(null)}
        />
      ) : null}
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
