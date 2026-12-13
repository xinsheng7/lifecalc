import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { createFinanceForecast } from '@/src/utils/financeForecast';
import { PlannedPurchases } from './PlannedPurchases';
import { PlannedTrips } from './PlannedTrips';
import {PurchaseComparison} from './PurchaseComparison';
import { ListsPage } from '@/src/views/ListsPage';
import { PurchaseHistory } from '@/src/views/PurchaseHistory';
import { PurchasePaymentTimeline } from './PurchasePaymentTimeline';
import { PaymentChoices } from './PaymentChoices';
import { BucketListPanel } from './BucketListPanel';
import { BUCKET_LIST_KEY, DEFAULT_BUCKET_LIST_STATE, normalizeBucketListState } from '@/src/utils/bucketList';
import { monthKey } from '@/src/utils/plannedPurchaseForecast';
import {
  BILLING_CYCLES_KEY,
  buildPaymentTimeline,
  DEFAULT_BILLING_CYCLE_SETTINGS,
  EMPTY_PAYMENT_CHECKER_ENTRIES,
  normalizeBillingCycleSettings,
  normalizePaymentCheckerEntries,
  PAYMENT_CHECKER_KEY,
} from '@/src/utils/purchasePaymentTimeline';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';
import { formatCurrency } from '@/src/utils/formatters';
import { subscriptionMonthlyTotalForMonth, subscriptionsActiveInMonth } from '@/src/utils/subscriptionCalculator';
import { applyTimelineRules } from '@/src/utils/timelineRules';
import { TimelineRules } from './TimelineRules';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import {ChevronRight} from 'lucide-react';
import { TimelineMonthDialog } from './TimelineMonthDialog';
import { investmentCapitalAt, taggedInvestmentHoldings } from '@/src/utils/investmentCapital';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import './finance-timeline.css';

/**
 * Calculates a data-aware Y-axis range with clean, human-readable tick steps.
 * Avoids forcing min to zero if all data points are substantially above zero.
 */
function computeYAxis(values: number[]) {
  const valMin = Math.min(...values);
  const valMax = Math.max(...values);

  if (valMin === valMax) {
    const base = valMin === 0 ? 0 : valMin > 0 ? Math.floor(valMin * 0.8) : Math.floor(valMin * 1.2);
    const top = valMin === 0 ? 1000 : valMin > 0 ? Math.ceil(valMin * 1.2) : Math.ceil(valMin * 0.8);
    const step = Math.max(1, Math.round((top - base) / 4));
    const ticks: number[] = [];
    for (let t = base; t <= top; t += step) ticks.push(t);
    return { min: base, max: top, ticks };
  }

  const rawSpread = valMax - valMin;
  const padding = rawSpread * 0.12;
  let targetMin = valMin - padding;
  const targetMax = valMax + padding;

  // If min is non-negative and close to zero, clamp to zero baseline cleanly
  if (valMin >= 0 && targetMin < 0) {
    targetMin = 0;
  }

  const range = targetMax - targetMin;
  const roughStep = range / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const normalized = roughStep / magnitude;

  let niceStep = magnitude;
  if (normalized < 1.5) niceStep = magnitude;
  else if (normalized < 3) niceStep = 2 * magnitude;
  else if (normalized < 7) niceStep = 5 * magnitude;
  else niceStep = 10 * magnitude;

  let niceMin = Math.floor(targetMin / niceStep) * niceStep;
  const niceMax = Math.ceil(targetMax / niceStep) * niceStep;
  if (valMin >= 0 && niceMin < 0) niceMin = 0;

  const ticks: number[] = [];
  for (let t = niceMin; t <= niceMax + niceStep * 0.01; t += niceStep) {
    ticks.push(t);
  }

  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
}

function formatTick(n: number): string {
  if (n === 0) return 'RM0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (abs >= 1000000) {
    return `${sign}RM${(abs / 1000000).toLocaleString('en-MY', { maximumFractionDigits: 1 })}M`;
  }
  if (abs >= 1000) {
    return `${sign}RM${(abs / 1000).toLocaleString('en-MY', { maximumFractionDigits: 1 })}k`;
  }
  return `${sign}RM${abs.toLocaleString('en-MY')}`;
}

export function FinanceTimeline({
  finance,
  goals,
  onChange,
  onEditBudget
}: {
  finance: FinanceState;
  goals: GoalsState;
  onChange: (update: (current: FinanceState) => FinanceState) => Promise<boolean>;
  onEditBudget?: (field:'runway-base-expenses'|'runway-household-contribution'|'runway-monthly-investment')=>void;
}) {
  const paymentsSection=useRef<HTMLElement>(null),purchasesSection=useRef<HTMLElement>(null),historySection=useRef<HTMLElement>(null),breakdownCard=useRef<HTMLDetailsElement>(null);
  const showSection=(node:HTMLElement|null,subscriptions=false)=>{
    if(!node)return;
    for(let ancestor=node.parentElement;ancestor;ancestor=ancestor.parentElement)if(ancestor instanceof HTMLDetailsElement)ancestor.open=true;
    if(subscriptions){const tab=[...node.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(button=>button.textContent?.includes('Subscriptions'));tab?.click();tab?.focus();}
    else node.focus({preventScroll:true});
    node.scrollIntoView({block:'start',behavior:'auto'});
  };
  const [items, setItems] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [checkerEntries] = useLocalStorage(PAYMENT_CHECKER_KEY, EMPTY_PAYMENT_CHECKER_ENTRIES, normalizePaymentCheckerEntries);
  const [billingSettings] = useLocalStorage(BILLING_CYCLES_KEY, DEFAULT_BILLING_CYCLE_SETTINGS, normalizeBillingCycleSettings);
  const timelineBadgeCount = buildPaymentTimeline(checkerEntries, billingSettings).unpaidBillCount;
  const [bucketListState] = useLocalStorage(BUCKET_LIST_KEY, DEFAULT_BUCKET_LIST_STATE, normalizeBucketListState);
  const [purchaseView, setPurchaseView] = useState<'planned' | 'bucket-list' | 'history' | 'payment-timeline'>('planned');
  const [period, setPeriod] = useState(12);
  useLayoutEffect(() => {
    if (breakdownCard.current && (typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 600px)').matches)) {
      breakdownCard.current.open = true;
    }
  }, []);
  const [isPhoneBreakdown, setIsPhoneBreakdown] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches);
  const [breakdownViewOverride, setBreakdownViewOverride] = useState<'table' | 'cards' | null>(null);
  const breakdownView = breakdownViewOverride ?? (isPhoneBreakdown ? 'cards' : 'table');

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 640px)');
    const sync = () => setIsPhoneBreakdown(media.matches);
    sync();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', sync);
      return () => media.removeEventListener('change', sync);
    }
    return undefined;
  }, []);
  const [startMonthOffset,setStartMonthOffset] = useState<0 | 1>(0);
  const [purchaseEditorOpen,setPurchaseEditorOpen]=useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const now = new Date();
  const firstMonth = monthKey(now,startMonthOffset);
  const [month, setMonth] = useState(firstMonth);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [detailMonth,setDetailMonth] = useState<string|null>(null);

  const { opening, rate, subscriptions, householdExpenses, investment, expenses, purchases: forecastPurchases, rows, commitmentDetails: getMonthCommitments } = createFinanceForecast(finance, goals, items, now, period, {startMonthOffset});
  const firstMonthCommitments = getMonthCommitments(firstMonth, startMonthOffset).reduce((sum, item) => sum + item.amount, 0);
  const bucketMonthlySurplus = goals.monthlyIncome - expenses - investment - firstMonthCommitments;
  const purchases = finance.timelinePurchases ?? [];
  const wishlistPurchases = items.filter(item => (item.kind === 'purchase' || item.kind === 'trip' || item.kind === 'todo') && !item.done);
  const detailIndex=rows.findIndex(row=>row.month===detailMonth);
  const detailRow=detailIndex>=0?rows[detailIndex]:null;

  const values = [opening, ...rows.map(row => row.closing)];
  const finalClosing = rows.at(-1)?.closing ?? opening;
  const netChange = finalClosing - opening;
  const percentChange = opening > 0 ? (netChange / opening) * 100 : null;
  const monthlyAvgChange = period > 0 ? netChange / period : 0;

  // Chart coordinate geometry
  const { min: chartMin, max: chartMax, ticks } = computeYAxis(values);
  const chartRange = Math.max(1, chartMax - chartMin);
  const xLeft = 76;
  const xRight = 776;
  const yTop = 24;
  const yBottom = 200;
  const plotWidth = xRight - xLeft;
  const plotHeight = yBottom - yTop;

  const x = (i: number) => xLeft + (i / period) * plotWidth;
  const y = (n: number) => yBottom - ((n - chartMin) / chartRange) * plotHeight;

  const points = values.map((val, i) => `${x(i)},${y(val)}`).join(' ');
  const areaD =
    `M ${x(0)} ${y(values[0])} ` +
    values
      .slice(1)
      .map((val, i) => `L ${x(i + 1)} ${y(val)}`)
      .join(' ') +
    ` L ${x(period)} ${yBottom} L ${x(0)} ${yBottom} Z`;

  const xMarks = [0, Math.round(period / 4), Math.round(period / 2), Math.round((period * 3) / 4), period];
  const hasPurchases = rows.some(row => row.purchases > 0);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const n = Number(amount);
    if (
      !name.trim() ||
      amount === '' ||
      !Number.isFinite(n) ||
      n < 0 ||
      n > 999999999.99 ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      month < firstMonth
    ) {
      setMessage('Enter a name, valid price and a month within the forecast.');
      return;
    }
    setSaving(true);
    try {
      const saved = await onChange(current => ({
        ...current,
        timelinePurchases: [
          ...(current.timelinePurchases ?? []),
          { id: crypto.randomUUID(), name: name.trim(), amount: n, month }
        ]
      }));
      setMessage(saved ? 'Planned purchase saved.' : 'Saving will retry; check the storage status.');
      if(saved){setName('');setAmount('');setPurchaseEditorOpen(false);}
    } catch(reason) {setMessage(reason instanceof Error?reason.message:'Unable to save purchase.');} finally {
      setSaving(false);
    }
  }

  return (
    <div className="finance-timeline timeline-dashboard" aria-labelledby="timeline-title">
      {/* 1. Header & Context */}
      <header className="timeline-header">
        <div className="timeline-heading-block">
          <p className="eyebrow">
            <span className="eyebrow-dot" aria-hidden="true" />
            Cash-flow forecast
          </p>
          <div className="timeline-title-row">
            <h2 id="timeline-title">Balance timeline</h2>
            <InfoTooltip
              label="Forecast assumptions" className="timeline-methodology-tooltip"
              prefer="below"
              explanation={
                <div className="timeline-methodology-tooltip-content" tabIndex={0} role="region" aria-label="Forecast methodology and assumptions">
                  <strong>Forecast methodology &amp; assumptions</strong>
          <p className="timeline-note">
            Forecast, not transaction history. Uses monthly take-home income {formatCurrency(goals.monthlyIncome)}, base expenses {formatCurrency(finance.runway.monthlyBaseExpenses)}, household contribution {formatCurrency(householdExpenses)}, {finance.runway.includeSubscriptions ? `subscriptions averaged at ${formatCurrency(subscriptions)}/month` : 'subscriptions excluded by Finance runway settings'}, and scheduled commitments. Subscriptions with a start date are added from their start month. Starting cash excludes fixed deposits, stocks and EPF. Interest uses the current {rate.toFixed(2)}% blended liquid rate on each opening balance; other flows are assumed at month-end. Negative balances earn no interest and do not model borrowing costs. Other living costs are included only if entered in base expenses. Avoid counting any cost twice. Edit income, living expenses and household contribution in Planning → Emergency runway.
          </p>
                </div>
              }
            />
          </div>
          <p className="timeline-description">
            Projected liquid cash balance based on income, expenses, and commitments.
          </p>
        </div>
      </header>

      <div className="timeline-start-control">
        <PaymentChoices label="Forecast starts" value={String(startMonthOffset)} options={[{value:'0',label:`This month · ${monthKey(now)}`},{value:'1',label:`Next month · ${monthKey(now,1)}`}]} onChange={value=>{const offset=value==='1'?1:0;setStartMonthOffset(offset);setMonth(current=>current<monthKey(now,offset)?monthKey(now,offset):current);setHoveredIndex(null);}} />
        <p className="ui-description">{startMonthOffset===0 ? 'This month includes expected salary and full monthly budget estimates. Use forecast rules to adjust expenses already paid; choose next month when this month is settled.' : 'Starts next month. Current-month income and costs are excluded.'} Forecast only; account balances are unchanged.</p>
      </div>

      {/* 2. Financial Summary: Compact 3-Column KPI Row */}
      <section className="timeline-summary-grid" aria-label="Forecast summary metrics">
        {/* KPI 1: Starting Balance */}
        <div className="card timeline-kpi-card timeline-heading">
          <div className="kpi-header">
            <span className="kpi-label">Starting liquid cash</span>
            <span className="kpi-tag">Today</span>
          </div>
          <div className="kpi-main">
            <strong className="kpi-value">{formatCurrency(opening)}</strong>
            <span className="kpi-subtext">Liquid accounts as of today</span>
          </div>
        </div>

        {/* KPI 2: Projected Balance (Prominently Highlighted) */}
        <div className="card timeline-kpi-card timeline-kpi-projected timeline-controls">
          <div className="kpi-header">
            <span className="kpi-label">Projected after {period} months</span>
            <span className="kpi-tag kpi-tag-highlight">{rows.at(-1)?.month}</span>
          </div>
          <div className="kpi-main">
            <strong className={`kpi-value ${finalClosing < 0 ? 'timeline-negative' : 'kpi-value-projected'}`}>
              {formatCurrency(finalClosing)}
            </strong>
            <span className="kpi-subtext">Estimated liquid closing balance</span>
          </div>
        </div>

        {/* KPI 3: Net Change */}
        <div className="card timeline-kpi-card">
          <div className="kpi-header">
            <span className="kpi-label">Projected Net Change</span>
            <span className={`kpi-trend-pill ${netChange >= 0 ? 'trend-positive' : 'trend-negative'}`}>
              {netChange >= 0 ? '↗ +' : '↘ −'}
              {percentChange !== null ? `${Math.abs(percentChange).toFixed(1)}%` : ''}
            </span>
          </div>
          <div className="kpi-main">
            <strong className={`kpi-value ${netChange < 0 ? 'timeline-negative' : 'kpi-value-positive'}`}>
              {netChange >= 0 ? '+' : ''}{formatCurrency(netChange)}
            </strong>
            <span className="kpi-subtext">
              {monthlyAvgChange >= 0 ? '+' : ''}{formatCurrency(monthlyAvgChange)} / month avg
            </span>
          </div>
        </div>
      </section>

      {/* 3. Forecast Chart: Primary Visual Element */}
      <section className="card timeline-chart-card" aria-label="Forecast trajectory chart">
        <div className="timeline-chart-toolbar">
          <div className="chart-toolbar-left">
            <h3 className="chart-title">Liquid cash trajectory</h3>
            <p className="chart-subtitle">Projected monthly balance curve</p>
          </div>
          <div className="chart-toolbar-right">
            {hoveredIndex !== null && (
              <div className="timeline-hover-readout" aria-live="polite">
                <span className="readout-label">{hoveredIndex === 0 ? 'Today' : rows[hoveredIndex - 1].month}:</span>
                <strong className="readout-value">{formatCurrency(values[hoveredIndex])}</strong>
                <span className="readout-delta">
                  ({hoveredIndex === 0 ? 'Base' : `${values[hoveredIndex] - opening >= 0 ? '+' : ''}${formatCurrency(values[hoveredIndex] - opening)}`})
                </span>
              </div>
            )}
            <label className="timeline-select-label">
              <span className="select-label-text">Forecast length</span>
              <select
                value={period}
                onChange={e => setPeriod(Number(e.target.value))}
                className="timeline-period-select"
                aria-label="Forecast length"
              >
                <option value={12}>12 months</option>
                <option value={24}>24 months</option>
                <option value={36}>36 months</option>
              </select>
            </label>
          </div>
        </div>

        <figure className="timeline-chart">
          <div className="timeline-svg-container">
            <svg
              viewBox="0 0 800 240"
              role="img"
              aria-label={`Projected liquid balance from ${formatCurrency(opening)} to ${formatCurrency(finalClosing)} over ${period} months. Exact monthly values follow in the table.`}
              preserveAspectRatio="xMidYMid meet"
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <defs>
                <linearGradient id="timeline-chart-gradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--forest)" stopOpacity="0.32" />
                  <stop offset="85%" stopColor="var(--forest)" stopOpacity="0.04" />
                  <stop offset="100%" stopColor="var(--forest)" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid lines & Y-axis labels */}
              {ticks.map((val, idx) => {
                const yPos = y(val);
                const isZero = val === 0;
                return (
                  <g key={`tick-${idx}`}>
                    <line
                      x1={xLeft}
                      x2={xRight}
                      y1={yPos}
                      y2={yPos}
                      className={isZero ? 'timeline-zero' : 'timeline-grid'}
                    />
                    <text
                      x={xLeft - 12}
                      y={yPos + 4}
                      textAnchor="end"
                      className="timeline-axis"
                    >
                      {formatTick(val)}
                    </text>
                  </g>
                );
              })}

              {/* X-axis labels */}
              {xMarks.map(i => (
                <text
                  key={`x-${i}`}
                  x={x(i)}
                  y="224"
                  textAnchor={i === 0 ? 'start' : i === period ? 'end' : 'middle'}
                  className="timeline-axis timeline-axis-x"
                >
                  {i === 0 ? 'Today' : rows[i - 1].month}
                </text>
              ))}

              {/* Area Gradient Fill */}
              <path d={areaD} fill="url(#timeline-chart-gradient)" className="timeline-area" />

              {/* Trajectory Polyline */}
              <polyline points={points} className="timeline-line" />

              {/* Crosshair when hovering */}
              {hoveredIndex !== null && (
                <line
                  x1={x(hoveredIndex)}
                  x2={x(hoveredIndex)}
                  y1={yTop}
                  y2={yBottom}
                  className="timeline-crosshair"
                />
              )}

              {/* Data points */}
              {values.map((value, i) => (
                <g key={`point-${i}`}>
                  {hoveredIndex === i && (
                    <circle
                      cx={x(i)}
                      cy={y(value)}
                      r="7"
                      className="timeline-point-pulse"
                    />
                  )}
                  <circle
                    cx={x(i)}
                    cy={y(value)}
                    r={hoveredIndex === i ? 4.5 : 3}
                    className={hoveredIndex === i ? 'timeline-point-hover' : 'timeline-point'}
                    onMouseEnter={() => setHoveredIndex(i)}
                    onFocus={() => setHoveredIndex(i)}
                    tabIndex={0}
                    aria-label={`${i === 0 ? 'Today' : rows[i - 1].month}: ${formatCurrency(value)}`}
                  >
                    <title>{i === 0 ? 'Today' : rows[i - 1].month}: {formatCurrency(value)}</title>
                  </circle>
                </g>
              ))}
            </svg>
          </div>

          <figcaption>
            <span>Today · {formatCurrency(opening)}</span>
            <span>{rows.at(-1)!.month} · {formatCurrency(finalClosing)}</span>
          </figcaption>
        </figure>
      </section>

      <TimelineRules rules={finance.timelineRules ?? []} firstMonth={firstMonth} monthlyIncome={goals.monthlyIncome} baseExpenses={finance.runway.monthlyBaseExpenses} onChange={onChange} />
      {/* 5. Monthly breakdown: Separate Collapsible Card */}
      <details ref={breakdownCard} className="card timeline-details timeline-breakdown-card">
        <summary>
          <div className="breakdown-summary-header">
            <div>
              <h3>Monthly breakdown</h3>
              <p className="breakdown-summary-subtext">Comprehensive monthly cash flows and closing balances</p>
            </div>
            <span className="breakdown-badge">{period} months</span>
          </div>
          <span className="timeline-accordion-arrow" aria-hidden="true">▾</span>
        </summary>
        <div className="timeline-breakdown-body">
          <div className="timeline-breakdown-toolbar">
            <p className="timeline-breakdown-hint">
              Baseline <strong>Expenses</strong>: <button type="button" className="timeline-inline-link" disabled={!onEditBudget} title="Edit monthly budget · base living expenses" onClick={()=>onEditBudget?.('runway-base-expenses')}>{formatCurrency(expenses)}/mo</button>, including household contribution (<button type="button" className="timeline-inline-link" disabled={!onEditBudget} title="Edit household contribution" onClick={()=>onEditBudget?.('runway-household-contribution')}>{formatCurrency(householdExpenses)}/mo</button>) and active subscriptions (<button type="button" className="timeline-inline-link" title="Manage subscriptions and bills" onClick={()=>showSection(paymentsSection.current,true)}>{formatCurrency(subscriptions)}/mo</button>). Forecast rules adjust income and base living costs in matching months.{hasPurchases&&<> <button type="button" className="timeline-inline-link" onClick={()=>{setPurchaseView('planned');requestAnimationFrame(()=>showSection(purchasesSection.current));}}>Purchases</button> reflects planned shopping payments.</>} {investment>0&&<>Investments (定投): <button type="button" className="timeline-inline-link" disabled={!onEditBudget} title="Edit monthly investment" onClick={()=>onEditBudget?.('runway-monthly-investment')}>{formatCurrency(investment)}/mo</button>, deducted separately from cash; no investment returns assumed.</>}
            </p>
            <div className="timeline-view-toggle" role="group" aria-label="Monthly breakdown view">
              <button type="button" aria-pressed={breakdownView === 'table'} onClick={() => setBreakdownViewOverride('table')}>Table</button>
              <button type="button" aria-pressed={breakdownView === 'cards'} onClick={() => setBreakdownViewOverride('cards')}>Cards</button>
            </div>
          </div>
          <div className="timeline-table-wrap" data-view={breakdownView} role="region" aria-label="Monthly breakdown table, scroll horizontally" tabIndex={0}>
            <table>
              <caption>Projected cash flow by month</caption>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Opening</th>
                  <th>Income</th>
                  <th>Interest</th>
                  <th>Expenses</th>
                  <th>Commitments</th>
                  {hasPurchases&&<th>Purchases</th>}
                  {(investment>0||taggedInvestmentHoldings(finance).length>0)&&<th>Investments (定投)</th>}
                  <th>Closing</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const monthCommitments = getMonthCommitments(row.month, index + startMonthOffset);
                  const adjustedMonth = applyTimelineRules(finance.timelineRules ?? [], row.month, goals.monthlyIncome, finance.runway.monthlyBaseExpenses);
                  const monthPurchases = forecastPurchases.filter(p => p.month === row.month);
                  const monthlyChange = row.closing - row.opening;
                  const capital=investmentCapitalAt(finance,row.month,rows[0].month);
                  const monthSubscriptions = subscriptionsActiveInMonth(finance.subscriptions, row.month);
                  const monthSubscriptionTotal = subscriptionMonthlyTotalForMonth(finance.subscriptions, row.month);
                  const isFinalRow = index === rows.length - 1;

                  return (
                    <tr key={row.month} className={isFinalRow ? 'timeline-final-row' : undefined} data-month-details data-final-row={isFinalRow ? 'true' : undefined} onClick={event=>{if(event.target instanceof Element&&!event.target.closest('button,a,input,select,textarea,summary,[role="button"]')){event.currentTarget.querySelector<HTMLButtonElement>('.timeline-month-trigger')?.focus({preventScroll:true});setDetailMonth(row.month);}}}>
                      <th scope="row"><button type="button" className="timeline-month-trigger" aria-label={`Open ${row.month} month details`} aria-haspopup="dialog" onClick={()=>setDetailMonth(row.month)}><span>{row.month}</span><ChevronRight size={14} aria-hidden="true"/></button></th>
                      <td data-label="Opening balance">{formatCurrency(row.opening)}</td>
                      <td data-label="Income" className="table-income">
                        <InfoTooltip
                          className="timeline-cell-tooltip"
                          prefer="below"
                          label={`${row.month} Income details`}
                          trigger={formatCurrency(row.income)}
                          explanation={
                            <div className="timeline-popover-card">
                              <div className="timeline-popover-header">
                                <strong>Income Breakdown</strong>
                                <span>{row.month}</span>
                              </div>
                              <ul className="timeline-popover-items">
                                <li className="timeline-popover-item">
                                  <span className="timeline-popover-item-name">Monthly take-home income</span>
                                  <span className="timeline-popover-item-val">{formatCurrency(goals.monthlyIncome)}</span>
                                </li>
                                {adjustedMonth.details.filter(detail => detail.kind !== 'expenses').map((detail, i) => <li key={i} className="timeline-popover-item"><span>{detail.name}</span><span>{formatCurrency(detail.amount)}</span></li>)}
                              </ul>
                              <div className="timeline-popover-total">
                                <span>Total Income</span>
                                <strong>{formatCurrency(row.income)}</strong>
                              </div>
                              <p className="timeline-popover-note">Baseline take-home salary plus matching forecast rules.</p>
                            </div>
                          }
                        />
                      </td>
                      <td data-label="Interest">
                        <InfoTooltip
                          className="timeline-cell-tooltip"
                          prefer="below"
                          label={`${row.month} Interest yield details`}
                          trigger={formatCurrency(row.interest)}
                          explanation={
                            <div className="timeline-popover-card">
                              <div className="timeline-popover-header">
                                <strong>Interest Yield</strong>
                                <span>{row.month}</span>
                              </div>
                              <ul className="timeline-popover-items">
                                <li className="timeline-popover-item">
                                  <span className="timeline-popover-item-name">Opening liquid cash</span>
                                  <span className="timeline-popover-item-val">{formatCurrency(row.opening)}</span>
                                </li>
                                <li className="timeline-popover-item">
                                  <span className="timeline-popover-item-name">Blended liquid rate</span>
                                  <span className="timeline-popover-item-val">{rate.toFixed(2)}% p.a.</span>
                                </li>
                                <li className="timeline-popover-item">
                                  <span className="timeline-popover-item-name">Effective monthly yield</span>
                                  <span className="timeline-popover-item-val">
                                    {((Math.pow(1 + Math.max(0, rate) / 100, 1 / 12) - 1) * 100).toFixed(3)}%
                                  </span>
                                </li>
                              </ul>
                              <div className="timeline-popover-total">
                                <span>Earned Interest</span>
                                <strong>{formatCurrency(row.interest)}</strong>
                              </div>
                              <p className="timeline-popover-note">
                                {row.opening <= 0
                                  ? 'Zero interest accrued on non-positive opening balance.'
                                  : 'Calculated on liquid opening balance before month-end flows.'}
                              </p>
                            </div>
                          }
                        />
                      </td>
                      <td data-label="Expenses" className="table-expense">
                        <InfoTooltip
                          className="timeline-cell-tooltip"
                          prefer="below"
                          label={`${row.month} Expenses details`}
                          trigger={formatCurrency(row.expenses)}
                          explanation={
                            <div className="timeline-popover-card">
                              <div className="timeline-popover-header">
                                <strong>Expenses Breakdown</strong>
                                <span>{row.month}</span>
                              </div>
                              <ul className="timeline-popover-items">
                                <li className="timeline-popover-item">
                                  <span className="timeline-popover-item-name">Base living expenses</span>
                                  <span className="timeline-popover-item-val">
                                    {formatCurrency(adjustedMonth.baseExpenses)}
                                  </span>
                                </li>
                                <li className="timeline-popover-item"><span className="timeline-popover-item-name">Household contribution (家用)</span><span className="timeline-popover-item-val">{formatCurrency(householdExpenses)}</span></li>
                                {adjustedMonth.details.filter(detail => detail.kind === 'expenses').map((detail, i) => <li key={i} className="timeline-popover-item"><span>Living-cost rule: {detail.name}</span><span>Replaces baseline</span></li>)}
                                {finance.runway.includeSubscriptions ? (
                                  <>
                                    <li className="timeline-popover-item">
                                      <span className="timeline-popover-item-name">
                                        Active subscriptions ({monthSubscriptions.length})
                                      </span>
                                      <span className="timeline-popover-item-val">{formatCurrency(monthSubscriptionTotal)}</span>
                                    </li>
                                    {monthSubscriptions.map(s => (
                                      <li key={s.id} className="timeline-popover-subitem">
                                        <span className="timeline-popover-item-name">↳ {s.name} ({s.billingCycle})</span>
                                        <span className="timeline-popover-item-val">{formatCurrency(s.billingCycle === 'annual' ? s.amount / 12 : s.amount)}</span>
                                      </li>
                                    ))}
                                  </>
                                ) : (
                                  <li className="timeline-popover-item">
                                    <span className="timeline-popover-item-name">Subscriptions</span>
                                    <span className="timeline-popover-item-val">Excluded in settings</span>
                                  </li>
                                )}
                              </ul>
                              <div className="timeline-popover-total">
                                <span>Total Expenses</span>
                                <strong>{formatCurrency(row.expenses)}</strong>
                              </div>
                              <p className="timeline-popover-note">
                                Matching living-cost rules replace base living expenses; household contributions and included subscriptions are added separately.
                              </p>
                            </div>
                          }
                        />
                      </td>
                      <td data-label="Commitments">
                        <InfoTooltip
                          className="timeline-cell-tooltip"
                          prefer="below"
                          label={`${row.month} Commitments details`}
                          trigger={<span className={row.commitments > 0 ? 'timeline-commitment-amount' : undefined}>{formatCurrency(row.commitments)}</span>}
                          explanation={
                            <div className="timeline-popover-card">
                              <div className="timeline-popover-header">
                                <strong>Commitments Breakdown</strong>
                                <span>{row.month}</span>
                              </div>
                              {monthCommitments.length > 0 ? (
                                <>
                                  <ul className="timeline-popover-items">
                                    {monthCommitments.map((c, ci) => (
                                      <li key={ci} className="timeline-popover-item">
                                        <span className="timeline-popover-item-name">
                                          {c.name} <small className="timeline-popover-source">({c.source})</small>
                                        </span>
                                        <span className="timeline-popover-item-val">{formatCurrency(c.amount)}</span>
                                      </li>
                                    ))}
                                  </ul>
                                  <div className="timeline-popover-total">
                                    <span>Total Commitments</span>
                                    <strong>{formatCurrency(row.commitments)}</strong>
                                  </div>
                                </>
                              ) : (
                                <p className="timeline-popover-empty">
                                  No active installments, debt, or list commitments due this month.
                                </p>
                              )}
                            </div>
                          }
                        />
                      </td>
                      {hasPurchases&&<td data-label="Purchases">
                        <InfoTooltip
                          className="timeline-cell-tooltip"
                          prefer="below"
                          label={`${row.month} Purchases details`}
                          trigger={formatCurrency(row.purchases)}
                          explanation={
                            <div className="timeline-popover-card">
                              <div className="timeline-popover-header">
                                <strong>Planned Purchases</strong>
                                <span>{row.month}</span>
                              </div>
                              {monthPurchases.length > 0 ? (
                                <>
                                  <ul className="timeline-popover-items">
                                    {monthPurchases.map(p => (
                                      <li key={p.id} className="timeline-popover-item">
                                        <span className="timeline-popover-item-name">{p.name}</span>
                                        <span className="timeline-popover-item-val">{formatCurrency(p.amount)}</span>
                                      </li>
                                    ))}
                                  </ul>
                                  <div className="timeline-popover-total">
                                    <span>Total Planned Purchases</span>
                                    <strong>{formatCurrency(row.purchases)}</strong>
                                  </div>
                                </>
                              ) : (
                                <p className="timeline-popover-empty">
                                  No planned one-time purchases for this month (RM0.00). Model one-off capital expenses in the card below.
                                </p>
                              )}
                            </div>
                          }
                        />
                      </td>}
                      {(investment>0||capital.holdings.length>0)&&<td data-label="Investments (定投)"><InfoTooltip className="timeline-cell-tooltip" prefer="below" label={`${row.month} Investments details`} trigger={<span className="investment-cell-values"><span>{formatCurrency(row.investments ?? 0)}</span>{capital.holdings.length>0&&<small>Capital <span>{formatCurrency(capital.total)}</span></small>}</span>} explanation={<div className="timeline-popover-card"><div className="timeline-popover-header"><strong>Monthly investment (定投)</strong><span>{row.month}</span></div><ul className="timeline-popover-items"><li className="timeline-popover-item"><span>This month's planned cash outflow</span><span className="timeline-popover-item-val">{formatCurrency(row.investments ?? 0)}</span></li>{capital.holdings.length>0&&<li className="timeline-popover-item"><span>Recorded principal · {capital.holdings.length} tagged stocks</span><span className="timeline-popover-item-val">{formatCurrency(capital.recorded)}</span></li>}{capital.holdings.length>0&&<li className="timeline-popover-item"><span>Additional planned contributions</span><span className="timeline-popover-item-val">{formatCurrency(capital.planned)}</span></li>}</ul><div className="timeline-popover-total"><span>Total capital through this month</span><strong>{formatCurrency(capital.total)}</strong></div><p className="timeline-popover-empty">{capital.asOfMonth?`Recorded principal through ${capital.asOfMonth}, plus ${capital.projectedMonths} months of planned contributions.`:`Projected contributions · ${rows[0].month}–${row.month}. Contributions before this forecast are not recorded.`} Excludes investment returns and market-value changes. The monthly budget is added once across all tagged stocks.</p></div>}/></td>}
                      <td data-label="Closing balance" className={`table-closing ${row.closing < 0 ? 'timeline-negative' : 'table-closing-positive'}`}>
                        <InfoTooltip
                          className="timeline-cell-tooltip timeline-closing-tooltip"
                          prefer="below"
                          label={`${row.month} Closing balance details`}
                          trigger={<strong>{formatCurrency(row.closing)}</strong>}
                          explanation={<div className="timeline-popover-card">
                            <div className="timeline-popover-header"><strong>Monthly balance change</strong><span>{row.month}</span></div>
                            <ul className="timeline-popover-items">
                              <li className="timeline-popover-item"><span>Opening balance</span><span className="timeline-popover-item-val">{formatCurrency(row.opening)}</span></li>
                              <li className="timeline-popover-item"><span>Closing balance</span><span className="timeline-popover-item-val">{formatCurrency(row.closing)}</span></li>
                            </ul>
                            <div className="timeline-popover-total"><span>Net change this month</span><strong className={monthlyChange>0?'timeline-change-positive':monthlyChange<0?'timeline-change-negative':undefined}>{monthlyChange>0?'+':monthlyChange<0?'−':''}{formatCurrency(Math.abs(monthlyChange))}</strong></div>
                            <p className="timeline-popover-note">Closing minus opening, after income, interest and all outflows.</p>
                          </div>}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <details className="timeline-payment-disclosure"><summary>Manage bills & installments</summary><section ref={paymentsSection} className="timeline-payment-management" aria-label="Manage monthly payments">
            <p className="ui-description">Manage installments and subscriptions here. Saved changes update this forecast.</p>
            <ListsPage embedded billsOnly initialSection="commitments" />
          </section></details>
        </div>
      </details>

      {detailRow&&<TimelineMonthDialog investmentCapital={investmentCapitalAt(finance,detailRow.month,rows[0].month)} row={detailRow} baseIncome={goals.monthlyIncome} adjusted={applyTimelineRules(finance.timelineRules??[],detailRow.month,goals.monthlyIncome,finance.runway.monthlyBaseExpenses)} annualRate={rate} householdExpenses={householdExpenses} subscriptions={subscriptionsActiveInMonth(finance.subscriptions, detailRow.month)} subscriptionsIncluded={finance.runway.includeSubscriptions} subscriptionTotal={subscriptionMonthlyTotalForMonth(finance.subscriptions, detailRow.month)} commitments={getMonthCommitments(detailRow.month,detailIndex+startMonthOffset)} purchases={forecastPurchases.filter(item=>item.month===detailRow.month)} onClose={()=>setDetailMonth(null)}/>}

      {/* 6. Planned purchases: Separate Card Below */}
      <div className="timeline-purchases-workspace">
        <div className="timeline-segmented" role="tablist" aria-label="Purchases view" onKeyDown={handleTabListKeyDown}>
          {([
            ['planned', 'Planned Purchases'],
            ['bucket-list', 'Bucket List'],
            ['history', 'Purchase History'],
            ['payment-timeline', 'Payment Timeline (individual)'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`purchases-tab-${id}`}
              aria-controls={`purchases-panel-${id}`}
              aria-selected={purchaseView === id}
              tabIndex={purchaseView === id ? 0 : -1}
              onClick={() => setPurchaseView(id)}
            >
              <span>{label}</span>
              {id === 'bucket-list' && (
                <span className="timeline-segmented-badge">
                  {bucketListState.items.length === 1
                    ? bucketListState.items[0].title
                    : `${bucketListState.items.length} goals`}
                </span>
              )}
              {id === 'payment-timeline' && timelineBadgeCount > 0 && (
                <span
                  className="timeline-segmented-badge"
                  title={`${timelineBadgeCount} unpaid ${timelineBadgeCount === 1 ? 'bill' : 'bills'}`}
                >
                  {timelineBadgeCount} {timelineBadgeCount === 1 ? 'bill' : 'bills'}
                </span>
              )}
            </button>
          ))}
        </div>

        <section ref={purchasesSection} tabIndex={-1} id="purchases-panel-planned" role="tabpanel" aria-labelledby="purchases-tab-planned" hidden={purchaseView !== 'planned'} className="card timeline-purchases" aria-label="Planned purchases and other one-time expenses">
          <PlannedPurchases items={items} update={setItems} firstMonth={firstMonth} actions={<PurchaseComparison finance={finance} goals={goals} items={items} startMonthOffset={startMonthOffset} />} />

          <PlannedTrips items={items} update={setItems} firstMonth={firstMonth} />

          <div className="timeline-other-purchases-section">
            <div className="timeline-other-purchases-bar">
              <div className="timeline-other-purchases-copy">
                <h4>Other planned purchases</h4>
                <p>One-time forecast expenses outside your wishlist</p>
              </div>
              <button type="button" className="ui-button ui-secondary timeline-other-purchase-add" onClick={() => { setMessage(''); setPurchaseEditorOpen(true); }}>Add other one-time purchase</button>
            </div>
            <AppDrawer open={purchaseEditorOpen} title="Other planned purchase" onClose={() => setPurchaseEditorOpen(false)} onSubmit={add} busy={saving} className="finance-page" footer={<DrawerActions onCancel={() => setPurchaseEditorOpen(false)} busy={saving} label="Add purchase" />}><div className="ui-fields">          <label>
              <span>Purchase name</span>
              <input
                required
                maxLength={200}
                placeholder="e.g. Planned laptop"
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </label>
            <label>
              <span>Price (RM)</span>
              <input
                type="number"
                min="0"
                max="999999999.99"
                step="0.01"
                required
                placeholder="0.00"
                value={amount}
                onChange={e => setAmount(e.target.value)}
              />
            </label>
            <label>
              <span>Month</span>
              <input
                type="month"
                min={firstMonth}
                required
                value={month}
                onChange={e => setMonth(e.target.value)}
              />
            </label>
</div>{message && <p role="status">{message}</p>}</AppDrawer>
            <p role="status" className="timeline-purchases-status">{message}</p>

            {purchases.length > 0 ? (
              <div className="purchases-list-wrap">
                <ul>
                  {purchases.map(item => (
                    <li key={item.id}>
                      <div className="purchase-item-left">
                        <span className="purchase-item-name">{item.name}</span>
                        <span className="purchase-item-month">{item.month}</span>
                      </div>
                      <div className="purchase-item-right">
                        <strong>{formatCurrency(item.amount)}</strong>
                        <button
                          type="button"
                          aria-label={`Delete planned purchase ${item.name}`}
                          onClick={() => {
                            if (window.confirm(`Delete planned purchase “${item.name}”?`)) {
                              void onChange(current => ({
                                ...current,
                                timelinePurchases: (current.timelinePurchases ?? []).filter(entry => entry.id !== item.id)
                              })).then(saved => setMessage(saved ? 'Planned purchase deleted.' : 'Saving will retry; check the storage status.'));
                            }
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : wishlistPurchases.length === 0 ? (
              <div className="purchases-empty-state">
                <p>No planned one-time purchases added yet. Enter upcoming major expenses to model their cash-flow impact.</p>
              </div>
            ) : null}
          </div>
        </section>

        <section
          tabIndex={-1}
          id="purchases-panel-bucket-list"
          role="tabpanel"
          aria-labelledby="purchases-tab-bucket-list"
          hidden={purchaseView !== 'bucket-list'}
          className="card timeline-purchases timeline-bucket-list"
          aria-label="Bucket List"
        >
          <BucketListPanel
            profile={{
              netMonthlyIncome: goals.monthlyIncome,
              liquidCash: opening,
              monthlySurplus: bucketMonthlySurplus,
              existingMonthlyCommitments: firstMonthCommitments,
            }}
            firstMonth={firstMonth}
            listItems={items}
            onUpdateListItems={(fn) => setItems(fn)}
            onEditBudget={onEditBudget ? () => onEditBudget('runway-base-expenses') : undefined}
          />
        </section>

        <section ref={historySection} tabIndex={-1} id="purchases-panel-history" role="tabpanel" aria-labelledby="purchases-tab-history" hidden={purchaseView !== 'history'} className="card timeline-purchases timeline-history-record" aria-label="Purchase history">
          <PurchaseHistory items={items} update={(fn) => setItems(fn)} />
        </section>

        <section
          tabIndex={-1}
          id="purchases-panel-payment-timeline"
          role="tabpanel"
          aria-labelledby="purchases-tab-payment-timeline"
          hidden={purchaseView !== 'payment-timeline'}
          className="card timeline-purchases timeline-payment-checker"
          aria-label="Payment Timeline (individual)"
        >
          {purchaseView === 'payment-timeline' && <PurchasePaymentTimeline />}
        </section>
      </div>
    </div>
  );
}

