import { useEffect, useRef, useState } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { SelectInput } from '@/src/components/common/SelectInput';
import { TextInput } from '@/src/components/common/TextInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { CurrencyCode, TravelBudgetState, TripBudgetCalculation } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';
import { CURRENCY_PRESETS, convertTravelBudgetCurrency } from '@/src/utils/travelCalculator';
import { fetchLatestRateToMyr, getCachedExchangeRate } from '@/src/utils/exchangeRates';
import type { ExchangeRateSnapshot } from '@/src/utils/exchangeRates';

interface TripBudgetCardProps {
  budget: TravelBudgetState;
  calculation: TripBudgetCalculation;
  onChange: (update: LocalStorageUpdate<TravelBudgetState>) => void;
}

const AVAILABLE_CURRENCIES: CurrencyCode[] = [
  'JPY',
  'THB',
  'SGD',
  'KRW',
  'TWD',
  'EUR',
  'GBP',
  'USD',
  'CNY',
  'AUD',
  'IDR',
  'VND',
  'MYR',
];

function convertAmount(amount: number, fromRate: number, toRate: number): number {
  if (!amount || fromRate <= 0 || toRate <= 0) return 0;
  const val = (amount * fromRate) / toRate;
  return Math.round(val * 100) / 100;
}

export function TripBudgetCard({ budget, calculation, onChange }: TripBudgetCardProps) {
  const currentCurrency = CURRENCY_PRESETS[budget.currencyCode] || CURRENCY_PRESETS.MYR;
  const isForeign = budget.currencyCode !== 'MYR';
  const currencySymbol = budget.inputMode === 'FOREIGN' && isForeign ? currentCurrency.symbol : 'RM';
  const [isRefreshingRate, setIsRefreshingRate] = useState(false);
  const [rateStatus, setRateStatus] = useState<{ currencyCode: CurrencyCode; message: string } | null>(null);
  const rateRequestGeneration = useRef(0);
  const activeRateRequest = useRef<AbortController | null>(null);
  const cachedRate = isForeign ? getCachedExchangeRate(budget.currencyCode) : null;

  useEffect(() => () => {
    rateRequestGeneration.current += 1;
    activeRateRequest.current?.abort();
  }, []);

  const formatRateSourceLabel = () => {
    if (rateStatus?.currencyCode === budget.currencyCode && rateStatus.message) {
      return rateStatus.message;
    }
    if (budget.exchangeRateMode === 'manual') {
      return 'Manual entry';
    }
    const source = budget.exchangeRateSource?.includes('Bank Negara') || budget.exchangeRateSource?.includes('BNM')
      ? 'BNM'
      : budget.exchangeRateSource?.includes('Frankfurter')
        ? 'BNM'
        : (budget.exchangeRateSource ?? 'BNM');
    const dateStr = budget.exchangeRateUpdatedAt ? budget.exchangeRateUpdatedAt.slice(0, 10) : '';
    let formattedDate = dateStr;
    if (dateStr) {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        if (!Number.isNaN(d.getTime())) {
          formattedDate = d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
        }
      }
    }
    return `${cachedRate?.stale ? 'Cached' : source}${formattedDate ? ` · ${formattedDate}` : ''}`;
  };

  const exchangeRateHint = isForeign
    ? `1 ${currentCurrency.code} = RM${budget.exchangeRateToMyr.toFixed(4)} · ${formatRateSourceLabel()}`
    : undefined;

  const handleCurrencyChange = (newCode: CurrencyCode) => {
    onChange((currentBudget) => convertTravelBudgetCurrency(currentBudget, newCode));
  };

  const handleInputModeChange = (newMode: 'FOREIGN' | 'MYR') => {
    onChange((currentBudget) => {
      if (newMode === currentBudget.inputMode) return currentBudget;
      const rate = Math.max(0, currentBudget.exchangeRateToMyr);
      const toMyr = newMode === 'MYR';
      return {
        ...currentBudget,
        inputMode: newMode,
        expenses: {
          ...currentBudget.expenses,
          hotelPerNight: convertAmount(currentBudget.expenses.hotelPerNight, toMyr ? rate : 1, toMyr ? 1 : rate),
          foodDailyPerPax: convertAmount(currentBudget.expenses.foodDailyPerPax, toMyr ? rate : 1, toMyr ? 1 : rate),
          activities: convertAmount(currentBudget.expenses.activities, toMyr ? rate : 1, toMyr ? 1 : rate),
          shoppingMisc: convertAmount(currentBudget.expenses.shoppingMisc, toMyr ? rate : 1, toMyr ? 1 : rate),
        },
      };
    });
  };

  const handleCustomRateChange = (ratePerUnit: number) => {
    onChange((currentBudget) => ({
      ...currentBudget,
      exchangeRateToMyr: ratePerUnit / CURRENCY_PRESETS[currentBudget.currencyCode].rateUnitMultiplier,
      exchangeRateMode: 'manual',
      exchangeRateUpdatedAt: new Date().toISOString(),
      exchangeRateSource: 'Manual entry',
    }));
  };

  const applyRateSnapshot = (requestedCurrency: CurrencyCode, snapshot: ExchangeRateSnapshot) => {
    onChange((currentBudget) => {
      if (currentBudget.currencyCode !== requestedCurrency || snapshot.currencyCode !== requestedCurrency) {
        return currentBudget;
      }
      return {
        ...currentBudget,
        exchangeRateToMyr: snapshot.rateToMyr,
        exchangeRateMode: 'live',
        exchangeRateUpdatedAt: snapshot.rateDate,
        exchangeRateSource: snapshot.source,
      };
    });
    const d = new Date(snapshot.rateDate);
    const dateFormatted = !Number.isNaN(d.getTime())
      ? d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
      : snapshot.rateDate;
    setRateStatus({
      currencyCode: requestedCurrency,
      message: `${snapshot.stale ? 'Cached' : 'BNM'} · ${dateFormatted}`,
    });
  };

  const refreshExchangeRate = async () => {
    const requestedCurrency = budget.currencyCode;
    const requestGeneration = ++rateRequestGeneration.current;
    activeRateRequest.current?.abort();
    const requestController = new AbortController();
    activeRateRequest.current = requestController;
    setIsRefreshingRate(true);
    setRateStatus({ currencyCode: requestedCurrency, message: 'Checking…' });
    try {
      const snapshot = await fetchLatestRateToMyr(requestedCurrency, requestController.signal);
      if (requestGeneration !== rateRequestGeneration.current) return;
      applyRateSnapshot(requestedCurrency, snapshot);
    } catch {
      if (requestGeneration === rateRequestGeneration.current) {
        setRateStatus({ currencyCode: requestedCurrency, message: 'Offline · rate preserved' });
      }
    } finally {
      if (activeRateRequest.current === requestController) activeRateRequest.current = null;
      if (requestGeneration === rateRequestGeneration.current) setIsRefreshingRate(false);
    }
  };

  const ratePerUnitDisplay = budget.exchangeRateToMyr * currentCurrency.rateUnitMultiplier;

  return (
    <section className="card travel-budget-card" aria-labelledby="trip-budget-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Trip budget planner</p>
          <h2 id="trip-budget-title">Build your vacation budget</h2>
        </div>
        <div className="trip-budget-quick-pax">
          <span>{budget.durationDays}D{budget.durationNights}N</span>
          <span className="dot-divider">·</span>
          <span>{budget.paxCount} {budget.paxCount === 1 ? 'Traveler' : 'Travelers'}</span>
        </div>
      </div>

      <div className="travel-config-grid">
        <TextInput
          id="trip-destination"
          label="Destination"
          value={budget.destinationName}
          onChange={(destinationName) => onChange((current) => ({ ...current, destinationName }))}
          placeholder="e.g. Tokyo, Japan"
        />

        <SelectInput
          id="trip-currency-select"
          label="Destination currency"
          value={budget.currencyCode}
          onChange={(code) => handleCurrencyChange(code as CurrencyCode)}
          options={AVAILABLE_CURRENCIES.map((code) => {
            const cur = CURRENCY_PRESETS[code];
            return {
              value: code,
              label: `${cur.code} · ${cur.name} (${cur.symbol})`,
            };
          })}
        />

        {isForeign ? (
          <NumberInput
            id="trip-exchange-rate"
            label={`Exchange rate (${currentCurrency.rateUnitLabel} =)`}
            value={ratePerUnitDisplay}
            onChange={handleCustomRateChange}
            prefix="RM"
            step={0.01}
            min={0.0001}
            hint={exchangeRateHint}
            action={(
              <button
                type="button"
                className="rate-sync-btn"
                onClick={refreshExchangeRate}
                disabled={isRefreshingRate}
                title="Fetch latest BNM exchange rate"
                aria-label="Refresh exchange rate"
              >
                <span className={`sync-icon ${isRefreshingRate ? 'is-spinning' : ''}`} aria-hidden="true">↻</span>
                <span>{isRefreshingRate ? 'Updating…' : 'Live rate'}</span>
              </button>
            )}
          />
        ) : null}

        <div className="duration-inputs-row">
          <NumberInput
            id="trip-duration-days"
            label="Days"
            value={budget.durationDays}
            onChange={(durationDays) => onChange((current) => ({ ...current, durationDays, durationNights: Math.max(0, durationDays - 1) }))}
            integer
            min={1}
            step={1}
          />
          <NumberInput
            id="trip-duration-nights"
            label="Nights"
            value={budget.durationNights}
            onChange={(durationNights) => onChange((current) => ({ ...current, durationNights }))}
            integer
            min={0}
            step={1}
          />
          <NumberInput
            id="trip-pax-count"
            label="Pax count"
            value={budget.paxCount}
            onChange={(paxCount) => onChange((current) => ({ ...current, paxCount }))}
            integer
            min={1}
            step={1}
          />
        </div>
      </div>

      {isForeign ? (
        <div className="input-mode-toggle-row">
          <span className="input-mode-label">Expense Entry Mode:</span>
          <div className="input-mode-buttons" role="group" aria-label="Currency entry mode">
            <button
              type="button"
              className={budget.inputMode === 'FOREIGN' ? 'mode-button mode-button-active' : 'mode-button'}
              onClick={() => handleInputModeChange('FOREIGN')}
            >
              Enter in {currentCurrency.code} ({currentCurrency.symbol})
            </button>
            <button
              type="button"
              className={budget.inputMode === 'MYR' ? 'mode-button mode-button-active' : 'mode-button'}
              onClick={() => handleInputModeChange('MYR')}
            >
              Enter directly in Ringgit (RM)
            </button>
          </div>
        </div>
      ) : null}

      <div className="expenses-form-grid">
        <NumberInput
          id="expense-flights"
          label="Flights & long-distance transit (Total)"
          value={budget.expenses.flightsAndTransport}
          onChange={(flightsAndTransport) =>
            onChange((current) => ({
              ...current,
              expenses: { ...current.expenses, flightsAndTransport },
            }))
          }
          prefix="RM"
          step={50}
          hint="All travelers combined"
        />

        <NumberInput
          id="expense-hotel"
          label="Hotel / Accommodation (per night)"
          value={budget.expenses.hotelPerNight}
          onChange={(hotelPerNight) =>
            onChange((current) => ({
              ...current,
              expenses: { ...current.expenses, hotelPerNight },
            }))
          }
          prefix={currencySymbol}
          step={50}
          hint={`${budget.durationNights} nights total = ${formatCurrency(calculation.accommodationCostMyr)}`}
        />

        <NumberInput
          id="expense-food"
          label="Food & Dining (per day per person)"
          value={budget.expenses.foodDailyPerPax}
          onChange={(foodDailyPerPax) =>
            onChange((current) => ({
              ...current,
              expenses: { ...current.expenses, foodDailyPerPax },
            }))
          }
          prefix={currencySymbol}
          step={10}
          hint={`${budget.durationDays} days × ${budget.paxCount} pax = ${formatCurrency(calculation.foodCostMyr)}`}
        />

        <NumberInput
          id="expense-activities"
          label="Activities & Sightseeing (Total)"
          value={budget.expenses.activities}
          onChange={(activities) =>
            onChange((current) => ({
              ...current,
              expenses: { ...current.expenses, activities },
            }))
          }
          prefix={currencySymbol}
          step={50}
          hint={`Tickets, theme parks, passes = ${formatCurrency(calculation.activitiesCostMyr)}`}
        />

        <NumberInput
          id="expense-shopping"
          label="Shopping & Souvenirs (Total)"
          value={budget.expenses.shoppingMisc}
          onChange={(shoppingMisc) =>
            onChange((current) => ({
              ...current,
              expenses: { ...current.expenses, shoppingMisc },
            }))
          }
          prefix={currencySymbol}
          step={50}
          hint={`Personal shopping & gifts = ${formatCurrency(calculation.shoppingMiscCostMyr)}`}
        />

        <div className="input-group">
          <label className="input-label" htmlFor="expense-contingency">Safety buffer / Contingency</label>
          <div className="contingency-selector-row">
            {[0, 5, 10, 15].map((pct) => (
              <button
                key={pct}
                type="button"
                className={budget.expenses.contingencyPercent === pct ? 'preset-chip preset-chip-active' : 'preset-chip'}
                onClick={() =>
                  onChange((current) => ({
                    ...current,
                    expenses: { ...current.expenses, contingencyPercent: pct },
                  }))
                }
              >
                {pct === 0 ? 'None (0%)' : `+${pct}%`}
              </button>
            ))}
          </div>
          <span className="input-hint">
            {budget.expenses.contingencyPercent > 0
              ? `Adds ${formatCurrency(calculation.contingencyCostMyr)} for unexpected expenses`
              : 'No contingency added'}
          </span>
        </div>
      </div>

      <div className="travel-allocation-section">
        <div className="travel-allocation-heading">
          <span className="eyebrow">Cost distribution</span>
          <span className="allocation-total">{formatCurrency(calculation.totalTripCostMyr)}</span>
        </div>
        <div
          className="travel-progress-bar"
          role="img"
          aria-label={`Trip cost allocation: transport ${calculation.percentages.transport.toFixed(1)}%, stay ${calculation.percentages.stay.toFixed(1)}%, food ${calculation.percentages.food.toFixed(1)}%, activities ${calculation.percentages.activities.toFixed(1)}%, shopping ${calculation.percentages.shopping.toFixed(1)}%, contingency ${calculation.percentages.contingency.toFixed(1)}%`}
        >
          <div className="progress-seg seg-transport" style={{ width: `${calculation.percentages.transport}%` }} title={`Transport: ${calculation.percentages.transport.toFixed(1)}%`} />
          <div className="progress-seg seg-stay" style={{ width: `${calculation.percentages.stay}%` }} title={`Stay: ${calculation.percentages.stay.toFixed(1)}%`} />
          <div className="progress-seg seg-food" style={{ width: `${calculation.percentages.food}%` }} title={`Food: ${calculation.percentages.food.toFixed(1)}%`} />
          <div className="progress-seg seg-activities" style={{ width: `${calculation.percentages.activities}%` }} title={`Activities: ${calculation.percentages.activities.toFixed(1)}%`} />
          <div className="progress-seg seg-shopping" style={{ width: `${calculation.percentages.shopping}%` }} title={`Shopping: ${calculation.percentages.shopping.toFixed(1)}%`} />
          {calculation.percentages.contingency > 0 ? (
            <div className="progress-seg seg-contingency" style={{ width: `${calculation.percentages.contingency}%` }} title={`Buffer: ${calculation.percentages.contingency.toFixed(1)}%`} />
          ) : null}
        </div>
        <div className="travel-legend-grid">
          <div className="legend-item"><span className="legend-dot seg-transport" /><span>Transport: <strong>{formatCurrency(calculation.transportCostMyr)}</strong></span></div>
          <div className="legend-item"><span className="legend-dot seg-stay" /><span>Stay: <strong>{formatCurrency(calculation.accommodationCostMyr)}</strong></span></div>
          <div className="legend-item"><span className="legend-dot seg-food" /><span>Food: <strong>{formatCurrency(calculation.foodCostMyr)}</strong></span></div>
          <div className="legend-item"><span className="legend-dot seg-activities" /><span>Activities: <strong>{formatCurrency(calculation.activitiesCostMyr)}</strong></span></div>
          <div className="legend-item"><span className="legend-dot seg-shopping" /><span>Shopping: <strong>{formatCurrency(calculation.shoppingMiscCostMyr)}</strong></span></div>
          {calculation.contingencyCostMyr > 0 ? (
            <div className="legend-item"><span className="legend-dot seg-contingency" /><span>Buffer: <strong>{formatCurrency(calculation.contingencyCostMyr)}</strong></span></div>
          ) : null}
        </div>
      </div>

      <div className="travel-summary-metrics-grid">
        <div className="summary-metric-box">
          <span>Total trip estimate</span>
          <strong>{formatCurrency(calculation.totalTripCostMyr)}</strong>
          {isForeign && calculation.totalTripCostForeign > 0 ? (
            <small>≈ {currentCurrency.symbol}{Math.round(calculation.totalTripCostForeign).toLocaleString()} {currentCurrency.code}</small>
          ) : (
            <small>All expenses included</small>
          )}
        </div>
        <div className="summary-metric-box">
          <span>Cost per person</span>
          <strong>{formatCurrency(calculation.costPerPersonMyr)}</strong>
          <small>Split across {budget.paxCount} {budget.paxCount === 1 ? 'person' : 'people'}</small>
        </div>
        <div className="summary-metric-box">
          <span>Daily burn rate</span>
          <strong>{formatCurrency(calculation.costPerDayPerPersonMyr)}</strong>
          <small>Per person / day ({formatCurrency(calculation.costPerDayMyr)} total/day)</small>
        </div>
      </div>
    </section>
  );
}
