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
  createScenarioId,
  createTravelScenarioCollection,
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

export function TravelPage({ routeTab, onRouteTabChange }: TravelPageProps = {}) {
  const [travel, setTravel] = useLocalStorage<TravelState>(
    'lifecalc.travel',
    DEFAULT_TRAVEL_STATE,
    normalizeTravelState,
  );
  const [commute] = useLocalStorage<CommuteState>(
    'lifecalc.commute',
    DEFAULT_COMMUTE_STATE,
    normalizeCommuteState,
  );
  const [finance] = useLocalStorage<FinanceState>(
    'lifecalc.finance',
    DEFAULT_FINANCE_STATE,
    normalizeFinanceState,
  );
  const [scenarios, setScenarios] = useLocalStorage(
    'lifecalc.travelScenarios',
    createTravelScenarioCollection(travel),
    normalizeTravelScenarioCollection,
  );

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

  const updateTravel = (nextTravel: TravelState) => {
    const updatedAt = new Date().toISOString();
    setTravel(nextTravel);
    setScenarios({
      ...scenarios,
      items: scenarios.items.map((item) => item.id === scenarios.activeId
        ? { ...item, updatedAt, state: cloneScenarioState(nextTravel) }
        : item),
    });
  };

  const selectScenario = (id: string) => {
    const selected = scenarios.items.find((item) => item.id === id);
    if (!selected) return;
    setScenarios({ ...scenarios, activeId: id });
    setTravel(cloneScenarioState(selected.state));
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
    const id = createScenarioId('travel');
    const nextState = duplicate ? cloneScenarioState(travel) : cloneScenarioState(DEFAULT_TRAVEL_STATE);
    const nextRecord: ScenarioRecord<TravelState> = {
      id,
      name: duplicate ? `${scenarios.items.find((item) => item.id === scenarios.activeId)?.name ?? 'Trip'} copy` : `Trip ${scenarios.items.length + 1}`,
      updatedAt: new Date().toISOString(),
      state: nextState,
    };
    setScenarios({ activeId: id, items: [...scenarios.items, nextRecord] });
    setTravel(nextState);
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
    setTravel(cloneScenarioState(nextActive.state));
    setScenarioQuery(nextActive.id);
  };

  const undoDeleteScenario = () => {
    if (!removedScenario) return;
    const items = [...scenarios.items];
    items.splice(Math.min(removedScenario.index, items.length), 0, removedScenario.record);
    setScenarios({ activeId: removedScenario.record.id, items });
    setTravel(cloneScenarioState(removedScenario.record.state));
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
    updateTravel({
      ...travel,
      budget: presetState,
    });
  };

  const handleSelectTransportPreset = (nextTransport: TravelState['transport']) => {
    setReplacedState({ kind: 'transport', transport });
    updateTravel({ ...travel, transport: nextTransport });
  };

  const undoPresetReplacement = () => {
    if (!replacedState) return;
    updateTravel(replacedState.kind === 'budget' && replacedState.budget
      ? { ...travel, budget: replacedState.budget }
      : replacedState.transport
        ? { ...travel, transport: replacedState.transport }
        : travel);
    setReplacedState(null);
  };

  const handleTabChange = (tab: TravelTab) => {
    updateTravel({
      ...travel,
      activeTab: tab,
    });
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
        icon="✈️"
        items={scenarios.items}
        activeId={scenarios.activeId}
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
            budget={budget}
            calculation={budgetCalculation}
            onChange={(nextBudget) => updateTravel({ ...travel, budget: nextBudget })}
          />
          <TravelTradeOffCard
            tradeOffs={tradeOffs}
            tripCostMyr={budgetCalculation.totalTripCostMyr}
            dailyEarnings={dailyEarnings}
            hourlyTimeValue={hourlyTimeValue}
            weightedYield={weightedYield}
            monthsUntilTrip={budget.monthsUntilTrip}
            onMonthsChange={(monthsUntilTrip) =>
              updateTravel({
                ...travel,
                budget: { ...budget, monthsUntilTrip },
              })
            }
          />
        </div>
      ) : (
        <div id="travel-panel-transport" role="tabpanel" aria-labelledby="travel-tab-transport" tabIndex={0}>
          <GettingThereCard
            transport={transport}
            comparison={transportComparison}
            fuelPrice={commute.settings.fuelPricePerLiter}
            onChange={(nextTransport) => updateTravel({ ...travel, transport: nextTransport })}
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
