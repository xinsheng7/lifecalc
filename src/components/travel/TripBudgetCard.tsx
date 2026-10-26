import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { useEffect, useId, useRef, useState } from 'react';
import { BudgetSection } from '@/src/components/travel/BudgetSection';
import { NumberInput } from '@/src/components/common/NumberInput';
import { SelectInput } from '@/src/components/common/SelectInput';
import { TravelMoneyInput } from '@/src/components/travel/TravelMoneyInput';
import { TripCostPieChart } from '@/src/components/travel/TripCostPieChart';
import type { TripCostCategory } from '@/src/components/travel/TripCostPieChart';
import { BudgetCurrencyEquivalent } from '@/src/components/travel/BudgetCurrencyEquivalent';
import { getPlannedExpenseBreakdown } from '@/src/utils/travelBudgetBreakdown';
import { formatTravelEquivalent, getTravelDisplayCurrency, getTravelDisplayRate } from '@/src/utils/travelDisplayCurrency';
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
  const [hoveredCategory, setHoveredCategory] = useState<TripCostCategory | null>(null);
  const [focusedCategory, setFocusedCategory] = useState<TripCostCategory | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<TripCostCategory | null>(null);
  const categoryId = useId();
  const selectionIsTouch = useRef(false);
  const categoryPointerType = useRef('mouse');
  const selectCategory = (category: TripCostCategory | null, touch = false) => {
    selectionIsTouch.current = touch;
    setHoveredCategory(null); setFocusedCategory(null);
    setSelectedCategory(current => current === category ? null : category);
  };
  const clearCategory = () => { selectionIsTouch.current = false; setHoveredCategory(null); setFocusedCategory(null); setSelectedCategory(null); };
  const hoverCategory = (category: TripCostCategory | null) => {
    setHoveredCategory(category);
    setFocusedCategory(null);
    if (category !== null || !selectionIsTouch.current) {
      selectionIsTouch.current = false;
      setSelectedCategory(null);
    }
  };
  const displayRate = getTravelDisplayRate(budget);
  const displayCurrency = getTravelDisplayCurrency(budget);
  const currentCurrency = CURRENCY_PRESETS[budget.currencyCode] || CURRENCY_PRESETS.MYR;
  const isForeign = budget.currencyCode !== 'MYR';
  const [isRefreshingRate, setIsRefreshingRate] = useState(false);
  const [rateStatus, setRateStatus] = useState<{ currencyCode: CurrencyCode; message: string } | null>(null);
  const rateRequestGeneration = useRef(0);
  const activeRateRequest = useRef<AbortController | null>(null);
  const cachedRate = isForeign ? getCachedExchangeRate(budget.currencyCode) : null;

  useEffect(() => () => {
    rateRequestGeneration.current += 1;
    activeRateRequest.current?.abort();
  }, [budget.currencyCode]);

  const formatRateSourceLabel = () => {
    if (rateStatus?.currencyCode === budget.currencyCode && rateStatus.message) {
      return rateStatus.message;
    }
    if (budget.exchangeRateMode === 'manual') {
      return 'Manual entry';
    }
    if ((!budget.exchangeRateMode || budget.exchangeRateMode === 'preset') && !budget.exchangeRateUpdatedAt) {
      return 'Preset reference · editable';
    }
    const source = budget.exchangeRateSource?.includes('Bank Negara') || budget.exchangeRateSource?.includes('BNM')
      ? 'BNM'
      : budget.exchangeRateSource?.includes('Frankfurter')
        ? 'Frankfurter'
        : (budget.exchangeRateSource ?? 'Reference rate');
    return cachedRate?.stale ? `Cached · ${source}` : source;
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
    setRateStatus({ currencyCode: requestedCurrency, message: snapshot.stale ? 'Cached rate' : snapshot.source });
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
      if (activeRateRequest.current === requestController) {
        activeRateRequest.current = null;
        setIsRefreshingRate(false);
      }
    }
  };

  const ratePerUnitDisplay = budget.exchangeRateToMyr * currentCurrency.rateUnitMultiplier;

  const entryCurrency = budget.inputMode === 'FOREIGN' && isForeign ? currentCurrency.code : 'MYR';
  const categories = getPlannedExpenseBreakdown(calculation);
  const requestedCategory = hoveredCategory ?? focusedCategory ?? selectedCategory;
  const activeCategory = categories.some(({ key, amount }) => key === requestedCategory && amount > 0) ? requestedCategory : null;
  const longMetric = (amount: number) => formatCurrency(amount).length > 14 || Boolean(displayRate && formatTravelEquivalent(amount, displayRate).length > 20);
  const metricSize = (amount: number, max = 20) => ({ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(amount).length)} * 1.7), ${max}px)` });
  const groupBreakdown = (keys: TripCostCategory[], label: string) => (
    <dl className="budget-group-breakdown" aria-label={label}>
      {categories.filter(category => keys.includes(category.key)).map(category => <div key={category.key}>
        <dt><span className={`legend-dot seg-${category.key}`} aria-hidden="true" />{category.name}</dt><dd>{formatCurrency(category.amount)}</dd>
      </div>)}
    </dl>
  );
  const moneyField = (field: 'flightsAndTransport' | 'hotelPerNight' | 'foodDailyPerPax' | 'activities' | 'shoppingMisc', id: string, label: string, hint: string) => (
    <TravelMoneyInput id={id} label={label} value={budget.expenses[field]}
      currency={field === 'flightsAndTransport' ? 'MYR' : entryCurrency} hint={hint}
      onChange={value => onChange(current => ({ ...current, expenses: { ...current.expenses, [field]: value } }))} />
  );

  return (
    <div className="travel-planner-layout">
      <section className="card travel-budget-card" aria-labelledby="trip-budget-title">
        <div className="card-header">
          <div><p className="eyebrow">Plan & adjust</p><h2 id="trip-budget-title">Budget planner</h2></div>
        </div>
        <BudgetSection title="Trip details" icon="details" description={`${budget.destinationName} · ${budget.durationDays} days · ${budget.durationNights} nights · ${budget.paxCount} people`} defaultOpen>
        <fieldset className="travel-fieldset">
          <legend>Trip details</legend>
          <div className="travel-details-grid">
            <TextInput id="trip-destination" label="Destination" value={budget.destinationName}
              onChange={destinationName => onChange(current => ({ ...current, destinationName }))} placeholder="e.g. Tokyo, Japan" />
            <div className="travel-duration-row">
              <NumberInput id="trip-duration-days" label="Days" value={budget.durationDays}
                onChange={durationDays => onChange(current => ({ ...current, durationDays, durationNights: Math.max(0, durationDays - 1) }))} integer min={1} step={1} suffix="days" />
              <NumberInput id="trip-duration-nights" label="Nights" value={budget.durationNights}
                onChange={durationNights => onChange(current => ({ ...current, durationNights }))} integer min={0} step={1} suffix="nights" />
              <NumberInput id="trip-pax-count" label="Travelers" value={budget.paxCount}
                onChange={paxCount => onChange(current => ({ ...current, paxCount }))} integer min={1} step={1} suffix="people" />
            </div>
          </div>
        </fieldset>
        </BudgetSection>
        <BudgetSection title="Currency settings" icon="currency" description={displayCurrency === 'MYR' ? 'MYR · No second currency' : `MYR · ${displayCurrency} display`}>
        <fieldset className="travel-fieldset">
          <legend>Currency settings</legend>
          <div className="budget-currency-help"><span>Currency roles</span><InfoTooltip label="About currency settings" explanation="Main currency: budget totals are in Malaysian ringgit. Also show in: adds an approximate conversion beside totals without changing expenses. Expense currency: chooses the foreign currency available for expense inputs; changing it converts those inputs to keep their ringgit value. Expense-entry currency chooses whether you enter those expenses in that foreign currency or ringgit. Flights always use ringgit." /></div>
          <div className="travel-currency-grid budget-display-currencies">
            <div className="input-group"><span id="trip-main-currency-label" className="input-label">Main currency</span><output className="budget-main-currency" aria-labelledby="trip-main-currency-label">MYR (RM)</output></div>
            <SelectInput id="trip-display-currency" label="Also show in" value={displayCurrency}
              onChange={code => onChange(current => ({ ...current, displayCurrencyCode: code as CurrencyCode }))}
              options={AVAILABLE_CURRENCIES.map(code => ({ value: code, label: code === 'MYR' ? 'No second currency' : `${code} ${CURRENCY_PRESETS[code].symbol}` }))}
 />
          </div>

          <div className="travel-currency-grid">
            <SelectInput id="trip-currency-select" label="Expense currency" value={budget.currencyCode}
              onChange={code => handleCurrencyChange(code as CurrencyCode)}
              options={AVAILABLE_CURRENCIES.map(code => ({ value: code, label: `${code === 'MYR' ? 'RM' : code} · ${CURRENCY_PRESETS[code].name}` }))}
 />
            {isForeign ? (
              <NumberInput id="trip-exchange-rate" label={`Exchange rate (${currentCurrency.rateUnitLabel} =)`}
                value={ratePerUnitDisplay} onChange={handleCustomRateChange} prefix="RM" step={0.01} min={0.0001}
                hint={exchangeRateHint} action={(
                  <button type="button" className="rate-sync-btn" onClick={refreshExchangeRate} disabled={isRefreshingRate} aria-busy={isRefreshingRate} aria-label="Refresh exchange rate">
                    <span className={`sync-icon ${isRefreshingRate ? 'is-spinning' : ''}`} aria-hidden="true">↻</span>
                    {isRefreshingRate ? 'Updating…' : 'Live rate'}
                  </button>
                )} />
            ) : null}
          </div>
          {isForeign ? (
            <div className="travel-entry-mode">
              <span className="input-label">Expense-entry currency</span>
              <div className="input-mode-buttons" role="group" aria-label="Currency entry mode">
                <button type="button" className={budget.inputMode === 'FOREIGN' ? 'mode-button mode-button-active' : 'mode-button'}
                  aria-pressed={budget.inputMode === 'FOREIGN'} onClick={() => handleInputModeChange('FOREIGN')}>{currentCurrency.code} ({currentCurrency.symbol})</button>
                <button type="button" className={budget.inputMode === 'MYR' ? 'mode-button mode-button-active' : 'mode-button'}
                  aria-pressed={budget.inputMode === 'MYR'} onClick={() => handleInputModeChange('MYR')}>Ringgit (RM)</button>
              </div>
              <small>Flights and long-distance transit always use ringgit.</small>
            </div>
          ) : null}
        </fieldset>
        </BudgetSection>
        <div className="budget-expense-sections">
        <h3>Expenses</h3>
        <BudgetSection title="Flights & accommodation" icon="flights" summary={formatCurrency(calculation.transportCostMyr + calculation.accommodationCostMyr)}>
        <fieldset className="travel-fieldset">
          <legend>Transportation & accommodation</legend>
          {groupBreakdown(['transport', 'stay'], 'Flights & accommodation breakdown')}
          {moneyField('flightsAndTransport', 'expense-flights', 'Flights & long-distance transit', 'Per trip · all travelers combined')}
          <div className="travel-field-pair">
            {moneyField('hotelPerNight', 'expense-hotel', 'Hotel / Accommodation (per night)', 'All rooms combined')}
            <div className="budget-computed-subtotal"><span className="input-label">Accommodation subtotal</span><output aria-label="Accommodation subtotal" style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(calculation.accommodationCostMyr).length + 2)} * 1.7), 14px)` }}>= {formatCurrency(calculation.accommodationCostMyr)}</output><span className="input-hint">{Math.abs(budget.expenses.hotelPerNight * 100 - Math.round(budget.expenses.hotelPerNight * 100)) > 1e-8 ? '≈ ' : ''}{entryCurrency === 'MYR' ? 'RM' : currentCurrency.symbol}{budget.expenses.hotelPerNight.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} × {budget.durationNights} nights{entryCurrency !== 'MYR' ? ` × RM${String(budget.exchangeRateToMyr)}/${currentCurrency.code}` : ''}</span></div>
          </div>
        </fieldset>
        </BudgetSection>
        <BudgetSection title="Daily expenses" icon="daily" summary={formatCurrency(calculation.foodCostMyr)}>
        <fieldset className="travel-fieldset">
          <legend>Food & daily expenses</legend>
          {groupBreakdown(['food'], 'Daily expenses breakdown')}
          <div className="travel-field-pair">
            {moneyField('foodDailyPerPax', 'expense-food', 'Food & Dining (per day per person)', '')}
            <div className="budget-computed-subtotal"><span className="input-label">Food subtotal</span><output aria-label="Food subtotal" style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, formatCurrency(calculation.foodCostMyr).length + 2)} * 1.7), 14px)` }}>= {formatCurrency(calculation.foodCostMyr)}</output><span className="input-hint">{Math.abs(budget.expenses.foodDailyPerPax * 100 - Math.round(budget.expenses.foodDailyPerPax * 100)) > 1e-8 ? '≈ ' : ''}{entryCurrency === 'MYR' ? 'RM' : currentCurrency.symbol}{budget.expenses.foodDailyPerPax.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} × {budget.durationDays} days × {budget.paxCount} {budget.paxCount === 1 ? 'traveler' : 'travelers'}{entryCurrency !== 'MYR' ? ` × RM${String(budget.exchangeRateToMyr)}/${currentCurrency.code}` : ''}</span></div>
          </div>
        </fieldset>
        </BudgetSection>
        <BudgetSection title="Activities & shopping" icon="shopping" summary={formatCurrency(calculation.activitiesCostMyr + calculation.shoppingMiscCostMyr)}>
        <fieldset className="travel-fieldset">
          <legend>Activities, shopping & other costs</legend>
          {groupBreakdown(['activities', 'shopping'], 'Activities & shopping breakdown')}
          <p className="budget-section-unit">Per trip · all travelers combined</p>
          <div className="travel-field-pair">
            {moneyField('activities', 'expense-activities', 'Activities & sightseeing', '')}
            {moneyField('shoppingMisc', 'expense-shopping', 'Shopping & other costs', '')}
          </div>
        </fieldset>
        </BudgetSection>
        <BudgetSection title="Safety buffer" icon="buffer" summary={`${budget.expenses.contingencyPercent}% · ${formatCurrency(calculation.contingencyCostMyr)}`}>
        <fieldset className="travel-fieldset travel-buffer-fieldset">
          <legend>Contingency / safety buffer</legend>
          <div className="contingency-selector-row" role="group" aria-label="Safety buffer percentage">
            {[0, 5, 10, 15].map(pct => (
              <button key={pct} type="button" className={budget.expenses.contingencyPercent === pct ? 'preset-chip preset-chip-active' : 'preset-chip'}
                aria-pressed={budget.expenses.contingencyPercent === pct}
                onClick={() => onChange(current => ({ ...current, expenses: { ...current.expenses, contingencyPercent: pct } }))}>
                {pct === 0 ? 'None' : `${pct}%`}
              </button>
            ))}
          </div>
          <p className="input-hint">{budget.expenses.contingencyPercent}% of the subtotal for unexpected expenses. Included in your estimate.</p>
        </fieldset>
        </BudgetSection>
        </div>
        <div className="budget-planner-total">
          <div><span>Estimated total</span><strong style={metricSize(calculation.totalTripCostMyr, 22)}>{formatCurrency(calculation.totalTripCostMyr)}</strong></div>
          <small>Includes {budget.expenses.contingencyPercent}% buffer</small>
        </div>
      </section>
      <aside className="card travel-budget-overview" aria-label="Budget breakdown">
        <div className="budget-summary-content" onKeyDown={event => { if (event.key === 'Escape') clearCategory(); }}>
        <div className="card-header"><div><p className="eyebrow">Keep your trip on track</p><h2>Budget summary</h2></div></div>

        <div className="budget-target-panel">
          <div className="budget-target-heading"><div className="budget-target-label"><h3>Budget target</h3>{budget.targetBudgetMyr === undefined ? <small>Not set</small> : null}</div><button id="budget-target-action" type="button" className="budget-target-action" aria-label={budget.targetBudgetMyr === undefined ? 'Set budget target' : 'Remove budget target'} onClick={() => {
            const enabled = budget.targetBudgetMyr === undefined;
            onChange(current => ({ ...current, targetBudgetMyr: enabled ? calculation.totalTripCostMyr : undefined }));
            requestAnimationFrame(() => document.getElementById(enabled ? 'trip-budget-target' : 'budget-target-action')?.focus());
          }}>{budget.targetBudgetMyr === undefined ? '+ Set target' : 'Remove target'}</button></div>
          {budget.targetBudgetMyr !== undefined ? <>
            <TravelMoneyInput id="trip-budget-target" label="Budget target" currency="MYR" value={budget.targetBudgetMyr}
              onChange={targetBudgetMyr => onChange(current => ({ ...current, targetBudgetMyr }))} hint="Per trip · all travelers. Includes your safety buffer; changing this target does not change expenses." />
            <div className="budget-target-usage"><span>{budget.targetBudgetMyr > 0 && Number.isFinite(calculation.totalTripCostMyr / budget.targetBudgetMyr * 100) ? `${(calculation.totalTripCostMyr / budget.targetBudgetMyr * 100).toFixed(0)}% of target` : budget.targetBudgetMyr === 0 ? 'Zero target' : 'Over target'}</span><progress aria-label="Budget target used" max="100" value={budget.targetBudgetMyr > 0 ? Math.min(100, calculation.totalTripCostMyr / budget.targetBudgetMyr * 100) : calculation.totalTripCostMyr > 0 ? 100 : 0} /></div>
            <dl className={`budget-target-result${calculation.totalTripCostMyr > budget.targetBudgetMyr ? ' is-over-target' : ''}`}>
              <div><dt>{calculation.totalTripCostMyr > budget.targetBudgetMyr ? 'Over target' : 'Remaining budget'}</dt><dd>{formatCurrency(Math.abs(budget.targetBudgetMyr - calculation.totalTripCostMyr))}</dd></div>
            </dl>
            <p className="input-hint">{calculation.totalTripCostMyr > budget.targetBudgetMyr ? 'Your estimate is above your target.' : 'Your estimate fits within your target.'}</p>
          </> : null}
        </div>
        <div className="budget-breakdown-heading"><h3 className="budget-largest-heading">Spending breakdown</h3><span>Excluding buffer</span></div>
        <TripCostPieChart calculation={calculation} activeCategory={activeCategory} onHoverCategory={hoverCategory} onSelectCategory={selectCategory} />
        <dl className="travel-cost-legend">
          {categories.map(({ key, name, amount, percentage }) =>
            <div key={key} className="budget-category-row" data-category={key} data-emphasis={activeCategory ? key === activeCategory ? 'active' : 'dimmed' : undefined}
              onPointerEnter={event => { if (event.pointerType !== 'touch' && amount > 0) hoverCategory(key); }} onPointerLeave={event => { if (event.pointerType !== 'touch') hoverCategory(null); }}>
              <dt><button type="button" className="budget-category-highlight" disabled={amount <= 0} aria-pressed={selectedCategory === key} aria-describedby={`${categoryId}-${key}`}
                onFocus={event => { if (event.currentTarget.matches(':focus-visible')) { setHoveredCategory(null); setFocusedCategory(key); } }} onBlur={() => setFocusedCategory(null)} onPointerDown={event => { categoryPointerType.current = event.pointerType; }} onClick={event => selectCategory(key, event.detail !== 0 && categoryPointerType.current === 'touch')}>
                <span className={`legend-dot seg-${key}`} aria-hidden="true" />{name}
              </button></dt><dd id={`${categoryId}-${key}`}><span>{formatCurrency(amount)}</span><small>{percentage.toFixed(1)}%</small></dd>
            </div>
          )}
        </dl>
        <dl className="budget-estimate-totals">
          <div className="budget-subtotal-row"><dt>Planned expenses</dt><dd style={metricSize(calculation.subtotalCostMyr, 14)}>{formatCurrency(calculation.subtotalCostMyr)}</dd></div>
          <div className="budget-buffer-row"><dt>Safety buffer ({budget.expenses.contingencyPercent}%)</dt><dd style={metricSize(calculation.contingencyCostMyr, 14)}>+ {formatCurrency(calculation.contingencyCostMyr)}</dd></div>
          <div className="budget-total-row"><dt>Total estimate</dt><dd style={metricSize(calculation.totalTripCostMyr)}>{formatCurrency(calculation.totalTripCostMyr)}</dd></div>
        </dl>
        <dl className={`travel-secondary-metrics${longMetric(calculation.costPerPersonMyr) || longMetric(calculation.costPerDayPerPersonMyr) ? ' has-long-values' : ''}`}>
          <div className="budget-per-person"><dt>Per person</dt><dd style={metricSize(calculation.costPerPersonMyr)}>{formatCurrency(calculation.costPerPersonMyr)}<BudgetCurrencyEquivalent amount={calculation.costPerPersonMyr} rate={displayRate} /></dd></div>
          <div><dt><span>Per person / day</span><InfoTooltip label="About daily trip costs" explanation={`Per day (everyone): ${formatCurrency(calculation.costPerDayMyr)}${displayRate ? ' · ' + formatTravelEquivalent(calculation.costPerDayMyr, displayRate) : ''}. Total estimate ÷ ${budget.durationDays} days. Per person / day divides this by ${budget.paxCount} ${budget.paxCount === 1 ? 'person' : 'people'}. These totals include the safety buffer.`} /></dt><dd style={metricSize(calculation.costPerDayPerPersonMyr)}>{formatCurrency(calculation.costPerDayPerPersonMyr)}<BudgetCurrencyEquivalent amount={calculation.costPerDayPerPersonMyr} rate={displayRate} /></dd></div>
        </dl>
        <p className="travel-estimate-note">Planning estimates. Actual prices, exchange rates and payment fees may vary.</p>
        </div>
      </aside>
    </div>
  );
}
