'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Plane, Car, Map, ChevronDown, ClipboardCheck } from 'lucide-react';
import { TripManager } from '@/src/components/travel/TripManager';
import '@/src/components/travel/travel.css';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { GeneralItineraryPlanner } from '@/src/components/travel/GeneralItineraryPlanner';
import { GettingThereCard } from '@/src/components/travel/GettingThereCard';
import { TravelTradeOffCard } from '@/src/components/travel/TravelTradeOffCard';
import { TripBudgetCard } from '@/src/components/travel/TripBudgetCard';
import { TripLeaveCard } from '@/src/components/travel/TripLeaveCard';
import { TripPresetsBar } from '@/src/components/travel/TripPresetsBar';
import { TripAirportCard } from '@/src/components/travel/TripAirportCard';
import { TripTrackerPanel } from '@/src/components/travel/TripTrackerPanel';
import { BudgetCurrencyEquivalent, BudgetRateProvenance } from '@/src/components/travel/BudgetCurrencyEquivalent';
import { TravelRateControl } from '@/src/components/travel/TravelRateControl';
import { getTravelDisplayCurrency, getTravelDisplayRate } from '@/src/utils/travelDisplayCurrency';
import { JapanItineraryPlanner } from '@/src/components/travel/JapanItineraryPlanner';
import { isJapanDestination, japanPlaceName } from '@/src/data/japanPlaceNames';
import { EMPTY_JAPAN_ITINERARY } from '@/src/data/japanTravel';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_TRAVEL_STATE,
  normalizeFinanceState,
  normalizeTravelState,
} from '@/src/state/defaults';
import {
  cloneScenarioState,
  createScenarioId,
  createTravelScenarioCollection,
  normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import type { FinanceState } from '@/src/types/finance';
import type { ScenarioRecord } from '@/src/types/scenarios';
import type { JapanItinerary, TravelBudgetState, TravelState, TravelTab } from '@/src/types/travel';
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
  quickActions?: ReactNode;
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

export function TravelPage({ quickActions, routeTab, onRouteTabChange }: TravelPageProps = {}) {
  const [legacyTravel] = useLocalStorage<TravelState>(
    'lifecalc.travel',
    DEFAULT_TRAVEL_STATE,
    normalizeTravelState,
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
  const defaultFuelPrice = DEFAULT_COMMUTE_STATE.settings.fuelPricePerLiter;

  const { budget, transport, activeTab: savedActiveTab } = travel;
  const activeTab = routeTab ?? savedActiveTab;
  const miniTotalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (activeTab !== 'budget') return;
    const mini = miniTotalRef.current;
    const header = document.querySelector<HTMLElement>('.mobile-header');
    if (!mini || !header) return;
    const measure = () => {
      mini.closest<HTMLElement>('.travel-budget-page')?.style.setProperty('--budget-sticky-top', `${header.getBoundingClientRect().height}px`);
      mini.closest<HTMLElement>('.travel-budget-page')?.style.setProperty('--budget-mini-height', `${mini.getBoundingClientRect().height}px`);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(mini);
    return () => observer.disconnect();
  }, [activeTab]);
  const itinerary = travel.itinerary ?? EMPTY_JAPAN_ITINERARY;
  const updateItinerary = (update: LocalStorageUpdate<JapanItinerary>) => updateTravel(current => ({
    ...current,
    itinerary: typeof update === 'function' ? update(current.itinerary ?? EMPTY_JAPAN_ITINERARY) : update,
  }));
  const [replacedState, setReplacedState] = useState<{
    kind: 'budget' | 'transport';
    budget?: TravelBudgetState;
    transport?: TravelState['transport'];
  } | null>(null);
  const [removedScenario, setRemovedScenario] = useState<{ record: ScenarioRecord<TravelState>; index: number } | null>(null);
  const [itineraryModeOverride, setItineraryModeOverride] = useState<'japan' | 'general' | null>(null);
  const isJapanTrip = isJapanDestination(budget.destinationName);
  const defaultItineraryMode: 'japan' | 'general' = isJapanTrip || itinerary.stops.length > 0 ? 'japan' : 'general';
  const itineraryMode = itineraryModeOverride ?? defaultItineraryMode;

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
    () => calculateRegionalTransport(transport, defaultFuelPrice),
    [transport, defaultFuelPrice],
  );

  const liquidHoldings = getLiquidHoldings(finance.holdings);
  const dailyEarnings = calculatePortfolioDailyInterest(liquidHoldings);
  const weightedYield = calculateWeightedAnnualRate(liquidHoldings);
  const hourlyTimeValue = DEFAULT_COMMUTE_STATE.settings.hourlyTimeValue ?? 30;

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
    <div className={`page-shell travel-page${activeTab === 'budget' ? ' travel-budget-page' : ''}`}>
      <header className="travel-dashboard-header">
        <div className="travel-title-row">
          <div className="travel-heading">
            <h1>{budget.destinationName || 'Plan your next trip'}</h1>
          </div>
          <TripManager
            items={scenarios.items}
            activeId={activeScenarioId}
            onSelect={selectScenario}
            onNew={() => createScenario(false)}
            onDuplicate={() => createScenario(true)}
            onRename={renameScenario}
            onDelete={deleteScenario}
          />
        </div>
        <p className="travel-trip-meta">{budget.durationDays} days / {budget.durationNights} nights <span aria-hidden="true">·</span> {budget.paxCount} {budget.paxCount === 1 ? "traveler" : "travelers"}</p>
        <div className="travel-trip-metrics" aria-label="Trip overview">
          <div className={`travel-primary-budget travel-header-metric${formatCurrency(budgetCalculation.totalTripCostMyr).length > 14 ? ' has-long-value' : ''}`}>
            <span>Total trip estimate · MYR</span>
            <strong style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(budgetCalculation.totalTripCostMyr).length)} * 1.7), 34px)` }}>{formatCurrency(budgetCalculation.totalTripCostMyr)}</strong>
            <small>Includes {budget.expenses.contingencyPercent}% safety buffer</small>
          </div>
          <div className={`travel-header-metric travel-header-per-person${formatCurrency(budgetCalculation.costPerPersonMyr).length > 14 ? ' has-long-value' : ''}`}><span>Per person</span><strong style={{ fontSize: `clamp(15px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(budgetCalculation.costPerPersonMyr).length)} * 1.7), 24px)` }}>{formatCurrency(budgetCalculation.costPerPersonMyr)}</strong></div>
        </div>
        {getTravelDisplayCurrency(budget) !== 'MYR' ? <details className="travel-header-exchange"><summary><BudgetCurrencyEquivalent amount={budgetCalculation.totalTripCostMyr} rate={getTravelDisplayRate(budget)} /><span className="travel-exchange-summary-label"><span>Rate details</span><ChevronDown size={14} aria-hidden="true" className="travel-exchange-chevron" /></span></summary><div className="travel-exchange-details-body">
          <BudgetRateProvenance rate={getTravelDisplayRate(budget)} />
          <TravelRateControl key={`${activeScenarioId}:${getTravelDisplayCurrency(budget)}`} budget={budget} onChange={update => updateTravel(current => ({ ...current, budget: typeof update === 'function' ? update(current.budget) : update }))} />
        </div></details> : null}
        <div className="travel-header-actions">{quickActions}</div>
      </header>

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
          <Plane className="travel-tab-icon" aria-hidden="true" size={17} />
          <span>Trip budget</span>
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
          <Car className="travel-tab-icon" aria-hidden="true" size={17} />
          <span>Compare transport</span>
        </button>
        <button
          type="button" role="tab" id="travel-tab-itinerary" aria-controls="travel-panel-itinerary"
          aria-selected={activeTab === 'itinerary'} tabIndex={activeTab === 'itinerary' ? 0 : -1}
          className={activeTab === 'itinerary' ? 'travel-tab-btn travel-tab-active' : 'travel-tab-btn'}
          onClick={() => handleTabChange('itinerary')}
        ><Map className="travel-tab-icon" aria-hidden="true" size={17} /><span>{isJapanTrip ? 'Japan itinerary' : 'Itinerary'}</span></button>
        <button
          type="button" role="tab" id="travel-tab-tracker" aria-controls="travel-panel-tracker"
          aria-selected={activeTab === 'tracker'} tabIndex={activeTab === 'tracker' ? 0 : -1}
          className={activeTab === 'tracker' ? 'travel-tab-btn travel-tab-active' : 'travel-tab-btn'}
          onClick={() => handleTabChange('tracker')}
        ><ClipboardCheck className="travel-tab-icon" aria-hidden="true" size={17} /><span>Checklist &amp; spend</span></button>
      </div>

      {activeTab === 'budget' ? (
        <div id="travel-panel-budget" role="tabpanel" aria-labelledby="travel-tab-budget" tabIndex={0}>
          <div ref={miniTotalRef} className="budget-mini-total" aria-label="Current trip estimate"><span>Trip estimate</span><strong>{formatCurrency(budgetCalculation.totalTripCostMyr)}</strong><BudgetCurrencyEquivalent amount={budgetCalculation.totalTripCostMyr} rate={getTravelDisplayRate(budget)} /></div>

          <TripPresetsBar onSelectPreset={handleSelectPreset} activeDestination={budget.destinationName} />
          <TripBudgetCard
            key={`budget-${activeScenarioId}`}
            budget={budget}
            calculation={budgetCalculation}
            onChange={(nextBudget) => updateTravel((current) => ({
              ...current,
              budget: typeof nextBudget === 'function' ? nextBudget(current.budget) : nextBudget,
            }))}
            afterPlanner={
              <>
                <TripLeaveCard
                  key={`leave-${activeScenarioId}`}
                  budget={budget}
                  onChangeBudget={update => updateTravel(current => ({ ...current, budget: update(current.budget) }))}
                />
                <TripAirportCard key={`route-${activeScenarioId}`} itinerary={itinerary} onChange={updateItinerary} />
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
              </>
            }
          />
        </div>
      ) : activeTab === 'itinerary' ? (
        <div id="travel-panel-itinerary" role="tabpanel" aria-labelledby="travel-tab-itinerary" tabIndex={0}>
          <div className="travel-itinerary-mode-bar" role="group" aria-label="Itinerary planner type">
            <button
              type="button"
              className={`ui-button ${itineraryMode === 'japan' ? 'ui-primary' : 'ui-secondary'}`}
              aria-pressed={itineraryMode === 'japan'}
              onClick={() => setItineraryModeOverride('japan')}
            >
              Japan rail &amp; map planner
            </button>
            <button
              type="button"
              className={`ui-button ${itineraryMode === 'general' ? 'ui-primary' : 'ui-secondary'}`}
              aria-pressed={itineraryMode === 'general'}
              onClick={() => setItineraryModeOverride('general')}
            >
              Any destination planner
            </button>
          </div>
          {itineraryMode === 'japan' ? (
            <>
              {itinerary.stops.length > 0 ? <p className="travel-itinerary-journey"><span>Your journey</span> {japanPlaceName(itinerary.stops[0].cityId)}{itinerary.stops.length > 1 ? ` → ${japanPlaceName(itinerary.stops.at(-1)!.cityId)}` : ''} · {itinerary.stops.length} {itinerary.stops.length === 1 ? 'stop' : 'stops'}</p> : null}
              <JapanItineraryPlanner key={activeScenarioId} itinerary={itinerary} budgetNights={budget.durationNights} destinationName={budget.destinationName} nightlyStayCostMyr={budget.expenses.hotelPerNight * (budget.inputMode === 'FOREIGN' && budget.currencyCode !== 'MYR' ? budget.exchangeRateToMyr : 1)} onChange={updateItinerary}
                onSyncBudgetNights={durationNights => updateTravel(current => ({ ...current, budget: { ...current.budget, durationNights } }))} />
            </>
          ) : (
            <GeneralItineraryPlanner
              key={`gen-${activeScenarioId}`}
              destinationName={budget.destinationName}
              budgetNights={budget.durationNights}
              stops={travel.customStops ?? []}
              onChange={customStops => updateTravel(current => ({ ...current, customStops }))}
              onSyncBudgetNights={durationNights => updateTravel(current => ({ ...current, budget: { ...current.budget, durationNights } }))}
            />
          )}
        </div>
      ) : activeTab === 'tracker' ? (
        <div id="travel-panel-tracker" role="tabpanel" aria-labelledby="travel-tab-tracker" tabIndex={0}>
          <TripTrackerPanel
            key={`tracker-${activeScenarioId}`}
            budget={budget}
            calculation={budgetCalculation}
            checklist={travel.checklist ?? []}
            actualExpenses={travel.actualExpenses ?? []}
            onChangeChecklist={checklist => updateTravel(current => ({ ...current, checklist }))}
            onChangeActualExpenses={actualExpenses => updateTravel(current => ({ ...current, actualExpenses }))}
          />
        </div>
      ) : (
        <div id="travel-panel-transport" role="tabpanel" aria-labelledby="travel-tab-transport" tabIndex={0}>
          <GettingThereCard
            transport={transport}
            comparison={transportComparison}
            fuelPrice={defaultFuelPrice}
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
