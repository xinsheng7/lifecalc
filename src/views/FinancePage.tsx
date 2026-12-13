'use client';

import {getMonthlyInvestment} from '@/src/utils/runwayCalculator';
import {monthKey} from '@/src/utils/plannedPurchaseForecast';
import {taggedInvestmentHoldings} from '@/src/utils/investmentCapital';

import '@/src/components/finance/finance.css';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { EmergencyRunwayCard } from '@/src/components/finance/EmergencyRunwayCard';
import { FdLadderCard } from '@/src/components/finance/FdLadderCard';
import { GoalBucketsCard } from '@/src/components/finance/GoalBucketsCard';
import { ProjectionCard } from '@/src/components/finance/ProjectionCard';
import { FinanceTimeline } from '@/src/components/finance/FinanceTimeline';
import { UpcomingPaymentsCard } from '@/src/components/finance/UpcomingPaymentsCard';
import { FinanceQuickAdd } from '@/src/components/finance/FinanceQuickAdd';
import { SalaryRecordSection } from '@/src/components/finance/SalaryRecordSection';
import { TaxReliefTracker } from '@/src/components/finance/TaxReliefTracker';
import { SHOW_TAX_AND_LHDN } from '@/src/state/taxTracker';
import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';
import { isFinanceLedger } from '@/src/utils/transactionLedger';
import { ListsPage } from '@/src/views/ListsPage';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_FINANCE_STATE,
  DEFAULT_GOALS_STATE,
  normalizeFinanceState,
  normalizeGoalsState,
} from '@/src/state/defaults';
import type { FinanceState, FinanceTab } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import { formatCurrency } from '@/src/utils/formatters';
import {
  calculateEmergencyRunway,
  calculateFdLadder,
  calculateGoalBucketAllocation,
} from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import {
  calculatePortfolioAllocation,
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioMonthlyInterest,
  calculatePortfolioNextTwelveMonthsInterest,
  calculateWeightedAnnualRate,
  formatFixedDepositMaturityBadge,
  getIncludedHoldings,
  getLiquidHoldings,
  getTrackedCommitment,
} from '@/src/utils/yieldCalculator';

const shortDate = (value?: string | null) => {
  if (!value) return 'Date not recorded';
  const parsed = new Date(value.includes('T') ? value : `${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(parsed);
};

interface FinancePageProps {
  quickActions?: ReactNode;
  routeTab?: FinanceTab;
  onRouteTabChange?: (tab: FinanceTab) => void;
}

export function FinancePage({ routeTab, onRouteTabChange, quickActions }: FinancePageProps = {}) {
  const [finance, setFinance] = useLocalStorage<FinanceState>(
    'lifecalc.finance',
    DEFAULT_FINANCE_STATE,
    normalizeFinanceState,
  );
  const [goals, setGoals] = useLocalStorage<GoalsState>(
    'lifecalc.goals',
    DEFAULT_GOALS_STATE,
    normalizeGoalsState,
  );

  const {
    holdings,
    includeEpf,
    includeStock = true,
    projectionPeriod,
    purchase,
    subscriptions,
    runway,
    activeTab: savedActiveTab = 'cash',
  } = finance;
  const paymentTarget = (tab: 'commitments' | 'subscriptions') => ({
    selector: `.timeline-payment-management [role="tab"][aria-controls$="-panel-${tab}"]`,
    scrollSelector: '.timeline-payment-disclosure',
  });
  const [localSection, setLocalSection] = useState<FinanceTab | null>(null);
  const effectiveSavedTab = !SHOW_TAX_AND_LHDN && savedActiveTab === 'tax' ? 'overview' : savedActiveTab;
  const requestedTab = localSection ?? routeTab ?? effectiveSavedTab;
  const activeTab = requestedTab === 'cash' ? 'accounts' : ['timeline', 'lists', 'subscriptions'].includes(requestedTab) ? 'planning' : ['snapshots', 'runway'].includes(requestedTab) ? 'overview' : requestedTab;
  const [tool, setTool] = useState<string>(() => requestedTab === 'lists' ? 'lists' : 'timeline');
  const [items] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [quickTarget, setQuickTarget] = useState<{ selector: string; focusSelector?: string; scrollSelector?: string } | null>(() =>
    requestedTab === 'subscriptions' ? paymentTarget('subscriptions') : null,
  );
  const [previousRoute, setPreviousRoute] = useState(routeTab);
  if (previousRoute !== routeTab) {
    setPreviousRoute(routeTab);
    setLocalSection(null);
    setTool(routeTab === 'lists' ? 'lists' : 'timeline');
    if (routeTab === 'subscriptions') {
      setQuickTarget(paymentTarget('subscriptions'));
    }
  }
  useEffect(() => {
    if (!quickTarget) return;
    const workspace = document.getElementById('finance-workspace');
    let button = workspace?.querySelector<HTMLButtonElement>(quickTarget.selector);
    const hiddenPanel = button?.closest<HTMLElement>('[role="tabpanel"][hidden]');
    const hiddenPanelTabId = hiddenPanel?.getAttribute('aria-labelledby');
    if (hiddenPanelTabId) {
      document.getElementById(hiddenPanelTabId)?.click();
      button = workspace?.querySelector<HTMLButtonElement>(quickTarget.selector);
    }
    for (let ancestor = button?.parentElement; ancestor; ancestor = ancestor.parentElement) if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    const scrollTarget = quickTarget.scrollSelector ? workspace?.querySelector<HTMLElement>(quickTarget.scrollSelector) ?? button ?? workspace : workspace;
    if (button?.matches('#purchases-tab-planned, #purchases-tab-bucket-list, #purchases-tab-history, .timeline-payment-management [role="tab"], button[aria-label="Add holding"], button[aria-controls="purchase-history-form"], button[data-ledger-add], button[data-finance-add], button[data-subscription-edit]')) {
      button.click();
    } else {
      button?.focus({ preventScroll: quickTarget.scrollSelector !== undefined });
    }
    if (!button && !quickTarget.scrollSelector) workspace?.querySelector<HTMLInputElement>('input:not([type=checkbox]):not([type=radio])')?.focus();
    let scrollFrame = 0;
    let highlightTimer = 0;
    let highlightedTarget: HTMLElement | null = null;
    const applyQuickScroll = () => {
      const target = (quickTarget.scrollSelector
        ? workspace?.querySelector<HTMLElement>(quickTarget.scrollSelector) ?? button ?? workspace
        : scrollTarget) ?? null;
      const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target?.scrollIntoView?.({
        block: 'start',
        ...(quickTarget.scrollSelector ? { behavior: reduceMotion ? 'auto' : 'smooth' } : {}),
      });
      if (quickTarget.scrollSelector && target && target !== workspace) {
        highlightedTarget = target;
        delete target.dataset.quickHighlight;
        void target.offsetWidth;
        target.dataset.quickHighlight = 'true';
        highlightTimer = window.setTimeout(() => {
          if (highlightedTarget?.dataset.quickHighlight) delete highlightedTarget.dataset.quickHighlight;
        }, 1600);
      }
      if (quickTarget.scrollSelector && !quickTarget.focusSelector) button?.focus({ preventScroll: true });
    };
    if (quickTarget.scrollSelector) {
      scrollFrame = requestAnimationFrame(applyQuickScroll);
    } else {
      scrollTarget?.scrollIntoView?.({ block: 'start' });
    }
    let focusFrame = 0;
    if (quickTarget.focusSelector) {
      let attempts = 0;
      const focusField = () => {
        const field = document.querySelector<HTMLInputElement>(quickTarget.focusSelector!);
        if (field && (!field.closest('dialog') || field.closest('dialog')!.open)) { field.focus(); field.select(); }
        else if (++attempts < 10) focusFrame = requestAnimationFrame(focusField);
      };
      focusFrame = requestAnimationFrame(focusField);
    }
    return () => {
      cancelAnimationFrame(scrollFrame);
      cancelAnimationFrame(focusFrame);
      window.clearTimeout(highlightTimer);
      if (highlightedTarget?.dataset.quickHighlight) delete highlightedTarget.dataset.quickHighlight;
    };
  }, [quickTarget]);

  const ledger = isFinanceLedger(finance.ledger) ? finance.ledger : undefined;
  const [financeEditError, setFinanceEditError] = useState('');
  const includedHoldings = getIncludedHoldings(holdings, includeEpf, includeStock);
  const liquidHoldings = getLiquidHoldings(holdings);
  const trackedBalance = calculatePortfolioBalance(includedHoldings);
  const liquidBalance = calculatePortfolioBalance(liquidHoldings);
  const weightedRate = calculateWeightedAnnualRate(includedHoldings);
  const daily = calculatePortfolioDailyInterest(includedHoldings);
  const monthly = calculatePortfolioMonthlyInterest(includedHoldings);
  const nextTwelveMonths = calculatePortfolioNextTwelveMonthsInterest(includedHoldings);
  const hourlyTimeValue = 30;

  const subscriptionCalculation = calculateSubscriptionTotals(subscriptions, weightedRate, hourlyTimeValue);
  const trackedCommitment = getTrackedCommitment(purchase);
  const runwayCalculation = calculateEmergencyRunway(liquidBalance, runway, subscriptionCalculation.monthlyTotal, trackedCommitment.monthlyPayment);
  const fdLadderItems = calculateFdLadder(holdings);
  const fdOverviewTotalPrincipal = fdLadderItems.reduce((sum, item) => sum + item.principal, 0);
  const nextMaturingFd = fdLadderItems[0] ?? null;
  const goalSummary = calculateGoalBucketAllocation(includeStock ? holdings : holdings.filter(holding => !holding.isStock), includeEpf);
  const allocation = calculatePortfolioAllocation(holdings, includeEpf, includeStock);
  const accountSplit = [
    {key:'flex',label:'Flexible',balance:allocation.flexibleBalance,percent:allocation.flexiblePercent},
    {key:'fd',label:'FD',balance:allocation.fixedDepositBalance,percent:allocation.fixedDepositPercent},
    {key:'stock',label:'Stocks',balance:allocation.stockBalance,percent:allocation.stockPercent},
    {key:'epf',label:'EPF',balance:allocation.epfBalance,percent:allocation.epfPercent},
  ].filter(part=>part.balance>0);
  const pendingPurchases = items.filter(item => item.kind === 'purchase' && !item.done);
  const pendingTrips = items.filter(item => (item.kind === 'trip' || item.kind === 'todo') && !item.done);
  const allPlanned = [...pendingPurchases, ...pendingTrips];
  const selectedPlans = allPlanned.filter(item => item.purchasePlan?.enabled && (item.price ?? 0) > 0);
  const plannedQueueTotal = allPlanned.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const purchaseHistory = items.filter(item => item.kind === 'history' || (item.kind === 'purchase' && item.done));
  const purchaseHistoryTotal = purchaseHistory.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const recentPurchases = [...purchaseHistory].sort((a, b) => (b.purchasedOn ?? '').localeCompare(a.purchasedOn ?? '')).slice(0, 5);
  const remainingPurchases = Math.max(0, purchaseHistory.length - recentPurchases.length);
  const plannedMonthlyCashFlow = goals.monthlyIncome - runwayCalculation.totalMonthlyBurnRate - getMonthlyInvestment(finance.runway);
  const openPlannedPurchases = () => {
    handleTabChange('planning');
    setQuickTarget({ selector: '#purchases-tab-planned', scrollSelector: '.timeline-purchases-workspace' });
  };
  const openPurchaseHistory = () => {
    handleTabChange('planning');
    setQuickTarget({ selector: '#purchases-tab-history', scrollSelector: '.timeline-purchases-workspace' });
  };
  const openFdLadder = () => {
    handleTabChange('activity');
    setQuickTarget({ selector: '.fd-ladder-card', scrollSelector: '.fd-ladder-card' });
  };

  const handleTabChange = (tab: FinanceTab) => {
    if (tab === 'planning') setTool('timeline');
    setLocalSection(tab);
    void setFinance((current) => ({ ...current, activeTab: tab })).catch(error=>setFinanceEditError(error instanceof Error ? error.message : 'Could not save view preference.'));
    onRouteTabChange?.(tab);
  };

  const titles = { overview: 'Overview', accounts: 'Accounts', activity: 'Activity', planning: 'Planning', salary: 'Salary', tax: 'Tax & LHDN' };
  const visibleTabs = SHOW_TAX_AND_LHDN
    ? (['overview', 'accounts', 'activity', 'planning', 'salary', 'tax'] as const)
    : (['overview', 'accounts', 'activity', 'planning', 'salary'] as const);
  const section = activeTab as keyof typeof titles;
  const isSectionVisibleTab = (visibleTabs as readonly string[]).includes(section);
  const openManagePayments = (tab: 'commitments' | 'subscriptions' = 'commitments') => {
    handleTabChange('planning');
    setQuickTarget(paymentTarget(tab));
  };
  const openBudgetEditor = (focusSelector?: string) => {
    setLocalSection('overview');
    setTool('timeline');
    setQuickTarget({ selector: '[data-finance-add="budget"]', ...(focusSelector ? { focusSelector } : {}) });
  };
  const selectBalanceScope=(epf:boolean,stock:boolean)=>{setFinanceEditError('');void setFinance(current=>({...current,includeEpf:epf,includeStock:stock})).catch(error=>setFinanceEditError(error instanceof Error?error.message:'Could not save account selection.'));};
  const allocationStrip=(
    <div className="accounts-balance-split">
      <div className="allocation-bar" role="img" aria-label={accountSplit.length?accountSplit.map(part=>`${part.label}: ${formatCurrency(part.balance)}`).join(', '):'No included balance'}>{accountSplit.map(part=><div key={part.key} className={`allocation-segment allocation-segment-${part.key}`} style={{width:`${part.percent}%`}}/>)}</div>
      <dl>{accountSplit.map(part=><div key={part.key}><dt><span className={`legend-dot allocation-segment-${part.key}`} aria-hidden="true"/>{part.label}</dt><dd>{formatCurrency(part.balance)}</dd></div>)}</dl>
    </div>
  );
  const balanceControls=section==='overview'&&(
    <div className="overview-balance-controls">
      <fieldset className="holding-inclusion overview-inclusion" aria-label="Include in totals and yield">
        <div className="holding-inclusion-options">{([
          {label:'No EPF',epf:false,stock:true},
          {label:'Cash + FD',epf:false,stock:false},
          {label:'All assets',epf:true,stock:true},
        ] as const).map(option=><label key={option.label}><input type="radio" name="overview-inclusion" checked={includeEpf===option.epf&&includeStock===option.stock} onChange={()=>selectBalanceScope(option.epf,option.stock)}/><span>{option.label}</span></label>)}</div>
      </fieldset>
      <select className="overview-inclusion-select" aria-label="Balance scope" value={includeEpf?'all':includeStock?'no-epf':'cash-fd'} onChange={event=>selectBalanceScope(event.target.value==='all',event.target.value!=='cash-fd')}><option value="no-epf">No EPF</option><option value="cash-fd">Cash + FD</option><option value="all">All assets</option></select>
    </div>
  );
  const balanceSummary=(
    <>
      {section==='overview'&&financeEditError&&<p className="overview-balance-error" role="alert">{financeEditError}</p>}
      <div className="accounts-summary">
        <div className="portfolio-header-summary finance-account-total">
          <div className="accounts-balance-heading"><span className="accounts-summary-label">Total balance</span></div>
          <strong>{formatCurrency(trackedBalance)}</strong>
          {allocationStrip}
          <small>{includedHoldings.length} included {includedHoldings.length===1?'account':'accounts'} · {section==='accounts'?'Adjust selection below':<button type="button" className="accounts-summary-nav" onClick={()=>handleTabChange('accounts')}>View accounts →</button>}</small>
        </div>
        <section className="accounts-yield" aria-labelledby="accounts-yield-title" aria-live="polite">
          <div className="accounts-yield-heading">
            <h2 id="accounts-yield-title" className="accounts-summary-label">Weighted annual yield</h2>
            {balanceControls}
          </div>
          <div className="accounts-yield-rate">{weightedRate.toFixed(2)}% <span>p.a.</span></div>
          <div className="accounts-facts">
            <div><span className="accounts-fact-label">Per day</span><strong>{formatCurrency(daily)}</strong></div>
            <div><span className="accounts-fact-label">Per month</span><strong>{formatCurrency(monthly)}</strong></div>
            <div><span className="accounts-fact-label">Next 12 months <InfoTooltip label="Why the 12-month estimate differs from monthly yield times 12" explanation="The monthly figure is a current-rate equivalent. The next 12 months accounts for fixed deposits stopping at maturity, so it can differ from the monthly figure multiplied by 12."/></span><strong>{formatCurrency(nextTwelveMonths)}</strong></div>
          </div>
          <p>Estimated at current rates; FDs stop earning at maturity.</p>
        </section>
      </div>
    </>
  );
  return <div className="page-shell finance-page">
    <PageHeader eyebrow="Personal finance hub" title={titles[section]} description={{ overview: 'Your current cash, monthly flow, and safety runway at a glance.', accounts: 'Balances, rates and account details.', activity: 'Growth projection and fixed deposit maturity ladder.', planning: 'Balance timeline, planned purchases and trips.', salary: 'Monthly income record, accumulated PCB paid, and LHDN tax tools.', tax: 'Track Malaysian LHDN tax reliefs, deductible receipts, and remaining caps.' }[section]} accent="green" control={quickActions} />
    <div className="finance-hub-toolbar">
      <div className="finance-tab-bar" role="tablist" aria-label="Finance views" onKeyDown={handleTabListKeyDown}>
        {visibleTabs.map(tab => <button key={tab} type="button" role="tab" id={`finance-tab-${tab}`} aria-controls="finance-workspace" aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1} className={`finance-tab-btn ${activeTab === tab ? 'finance-tab-active' : ''}`} onClick={() => handleTabChange(tab)}>{titles[tab]}</button>)}
      </div>
      <FinanceQuickAdd onChoose={(destination, nextTool, selector) => {
        setLocalSection(destination);
        setTool(nextTool);
        setQuickTarget({
          selector,
          ...(selector === '[data-finance-add="installment"]' ? { scrollSelector: '.timeline-payment-disclosure' } : {}),
          ...((selector === '[aria-controls="purchase-history-form"]' || selector === '[data-finance-add="planned-purchase"]' || selector === '[data-finance-add="trip"]' || selector === '#purchases-tab-bucket-list') ? { scrollSelector: '.timeline-purchases-workspace' } : {}),
        });
      }} />
    </div>
    <div
      id="finance-workspace"
      role="tabpanel"
      aria-labelledby={isSectionVisibleTab ? `finance-tab-${section}` : undefined}
      aria-label={isSectionVisibleTab ? undefined : titles[section]}
      tabIndex={0}
    >
    {section === 'overview' && <div className="finance-overview">
      {balanceSummary}
      <div className="finance-kpis overview-status-kpis">
        <section className="finance-kpi">
          <h3>Available liquid cash</h3>
          <strong>{formatCurrency(liquidBalance)}</strong>
          <small>Spendable now · excludes fixed deposits, stocks &amp; EPF</small>
          <button type="button" className="finance-link-button" onClick={() => handleTabChange('accounts')}>Manage accounts →</button>
        </section>
        <section className="finance-kpi" data-tone={plannedMonthlyCashFlow < 0 ? 'negative' : 'positive'}>
          <div className="overview-kpi-head">
            <h3>Monthly net cash flow</h3>
            <span className={`overview-kpi-pill ${plannedMonthlyCashFlow < 0 ? 'is-warning' : 'is-positive'}`}>
              {plannedMonthlyCashFlow < 0 ? 'Shortfall' : 'Surplus'}
            </span>
          </div>
          <strong>{plannedMonthlyCashFlow >= 0 ? `+${formatCurrency(plannedMonthlyCashFlow)}` : `−${formatCurrency(Math.abs(plannedMonthlyCashFlow))}`}</strong>
          <small>After {formatCurrency(runwayCalculation.totalMonthlyBurnRate)} costs &amp; {formatCurrency(getMonthlyInvestment(finance.runway))} investing. <InfoTooltip label="Budgeted monthly cash flow calculation" explanation={<>Income {formatCurrency(goals.monthlyIncome)} − living costs &amp; commitments {formatCurrency(runwayCalculation.totalMonthlyBurnRate)} − investing {formatCurrency(getMonthlyInvestment(finance.runway))}. Planning estimate, not recorded transactions.</>}/></small>
          <button type="button" className="finance-link-button" onClick={() => openBudgetEditor()}>Edit budget →</button>
        </section>
        <section className="finance-kpi">
          <h3>Planned purchases &amp; trips</h3>
          <strong>{formatCurrency(plannedQueueTotal)}</strong>
          <small>{pendingPurchases.length} {pendingPurchases.length === 1 ? 'purchase' : 'purchases'} · {pendingTrips.length} {pendingTrips.length === 1 ? 'trip' : 'trips'}{selectedPlans.length > 0 ? ` · ${selectedPlans.length} in forecast` : ''}</small>
          <button type="button" className="finance-link-button" onClick={openPlannedPurchases}>Open planner →</button>
        </section>
      </div>
      <div className="overview-main-grid">
        <div className="overview-primary-col">
          <EmergencyRunwayCard
            runway={runway}
            monthlyIncome={goals.monthlyIncome}
            recordedInvestmentCapital={taggedInvestmentHoldings(finance).length?taggedInvestmentHoldings(finance).reduce((sum,holding)=>sum+(holding.investedCapital??0),0):undefined}
            onIncomeChange={(monthlyIncome) => setGoals(current => ({ ...current, monthlyIncome }))}
            calculation={runwayCalculation}
            monthlySubscriptions={subscriptionCalculation.monthlyTotal}
            liquidCash={liquidBalance}
            fixedDepositCash={allocation.fixedDepositBalance}
            onChange={(update) => setFinance((current) => ({
              ...current,
              runway: typeof update === 'function' ? update(current.runway) : update,
            }))}
          />
          <section className="finance-panel overview-fd-panel" aria-labelledby="overview-fd-title">
            <div className="finance-panel-head">
              <div><h2 id="overview-fd-title">Next FD maturity</h2><p>Earliest fixed deposit unlock</p></div>
              {fdLadderItems.length > 1 && (
                <span className="upcoming-period-total">
                  All {fdLadderItems.length} FDs <strong>{formatCurrency(fdOverviewTotalPrincipal)}</strong>
                </span>
              )}
            </div>
            {nextMaturingFd ? (() => {
              const holding = holdings.find(entry => entry.id === nextMaturingFd.holdingId);
              const badge = holding ? formatFixedDepositMaturityBadge(holding) : null;
              return <>
                <ul className="finance-row-list">
                  <li>
                    <span className="finance-row-copy">
                      <span className="overview-fd-name">
                        <span>{nextMaturingFd.name}</span>
                        {badge && (
                          <InfoTooltip
                            label={`${nextMaturingFd.name}: ${badge.tooltip}`}
                            explanation={badge.tooltip}
                            trigger={badge.shortLabel}
                            className={`compact-fd-maturity-tip${badge.isMaturedOrDue ? ' is-matured' : ''}`}
                          />
                        )}
                      </span>
                      <small>{nextMaturingFd.tenureMonths}M · {nextMaturingFd.annualRatePercent.toFixed(2)}% p.a.</small>
                    </span>
                    <span className="overview-fd-value">
                      <strong className="finance-row-value">{formatCurrency(nextMaturingFd.principal)}</strong>
                      <small className="fd-maturity-payout">+{formatCurrency(nextMaturingFd.estimatedInterestPayout)} /entire term</small>
                    </span>
                  </li>
                </ul>
                {fdLadderItems.length > 1 && (
                  <div className="overview-list-more">
                    <span className="overview-more-pill">+{fdLadderItems.length - 1} more</span>
                  </div>
                )}
                <button type="button" className="finance-link-button" onClick={openFdLadder}>
                  {fdLadderItems.length > 1 ? `View all ${fdLadderItems.length} in FD ladder →` : 'View FD ladder →'}
                </button>
              </>;
            })() : <>
              <p className="finance-panel-empty">No fixed deposits placed yet.</p>
              <button type="button" className="finance-link-button" onClick={() => handleTabChange('accounts')}>View FD accounts →</button>
            </>}
          </section>
        </div>
        <div className="overview-side-stack">
          <UpcomingPaymentsCard finance={finance} goals={goals} items={items} onManage={() => openManagePayments('commitments')} onEditSubscription={id => {
            handleTabChange('planning');
            setQuickTarget({
              selector: `[data-subscription-edit="${CSS.escape(id)}"]`,
              focusSelector: `#sub-renewal-${CSS.escape(id)}`,
              scrollSelector: '.timeline-payment-disclosure',
            });
          }} />
          <section className="finance-panel overview-purchases-panel" aria-labelledby="overview-purchases-title">
            <div className="finance-panel-head">
              <div><h2 id="overview-purchases-title">Recent purchases</h2><p>Latest recorded purchase history</p></div>
            </div>
            <div className="finance-panel-metrics">
              <div><span>Total recorded</span><strong>{formatCurrency(purchaseHistoryTotal)}</strong></div>
              <div><span>Recorded purchases</span><strong>{purchaseHistory.length}</strong></div>
            </div>
            {recentPurchases.length > 0
              ? <ul className="finance-row-list">{recentPurchases.map(item => <li key={item.id}>
                  <span className="finance-row-copy">{item.name}<small>{shortDate(item.purchasedOn)}</small></span>
                  <strong className="finance-row-value">{item.price === null ? 'No price' : formatCurrency(item.price)}</strong>
                </li>)}</ul>
              : <p className="finance-panel-empty">No purchases recorded yet.</p>}
            {remainingPurchases > 0 && (
              <div className="overview-list-more">
                <span className="overview-more-pill">+{remainingPurchases} older</span>
              </div>
            )}
            <p className="finance-panel-note">Shopping-list prices may be estimates.</p>
            <button type="button" className="finance-link-button" onClick={() => openPurchaseHistory()}>
              {remainingPurchases > 0 ? `View all ${purchaseHistory.length} in purchase history →` : 'View purchase history →'}
            </button>
          </section>
        </div>
      </div>
      <div className="overview-buckets-wrap">
        <GoalBucketsCard summary={goalSummary} />
      </div>
    </div>}
    {section === 'accounts' && <>
      <dl className="finance-accounts-context" aria-label="Portfolio summary">
        <div><dt>Total balance</dt><dd>{formatCurrency(trackedBalance)}</dd></div>
        <div><dt>Weighted annual yield</dt><dd>{weightedRate.toFixed(2)}% <small>p.a.</small></dd></div>
        <div><dt>Per day</dt><dd>{formatCurrency(daily)}</dd></div>
        <div><dt>Per month</dt><dd>{formatCurrency(monthly)}</dd></div>
        <div><dt>Next 12 months</dt><dd>{formatCurrency(nextTwelveMonths)}</dd></div>
      </dl>
      <div className="finance-accounts-allocation">{allocationStrip}</div>
      {ledger && <p className="finance-hub-note">Balances include confirmed transactions. Manual balance edits are recorded as adjustments in Activity; deleting an account retains its ledger history.</p>}
      {financeEditError && <p role="alert">{financeEditError}</p>}
      <CashHoldingsCard
            capitalAsOfMonth={finance.runway.investmentCapitalAsOfMonth}
            holdings={holdings}
            includeEpf={includeEpf}
            includeStock={includeStock}
            onInclusionChange={(nextIncludeEpf, nextIncludeStock) => { void setFinance(current => ({ ...current, includeEpf: nextIncludeEpf, includeStock: nextIncludeStock })); }}
            onIncludeEpfChange={(nextIncludeEpf) => setFinance((current) => ({ ...current, includeEpf: nextIncludeEpf }))}
            onChange={(update) => { setFinanceEditError(''); return setFinance((current) => {
              const holdings=typeof update==='function'?update(current.holdings):update;
              const initialize=holdings.some(holding=>holding.isStock&&!holding.isEpf&&holding.recurringInvestment)&&!current.runway.investmentCapitalAsOfMonth;
              return {...current,holdings,...(initialize?{runway:{...current.runway,investmentCapitalAsOfMonth:monthKey(new Date())}}:{})};
            }).catch(error=>{setFinanceEditError(error instanceof Error ? error.message : 'Balance could not be saved.');return false;}); }}
          />
</>}
    {section === 'activity' && <div className="finance-activity-workspace">
      <ProjectionCard
        holdings={includedHoldings}
        finance={finance}
        goals={goals}
        items={items}
        onEditBudget={() => openBudgetEditor('#finance-monthly-income')}
        period={projectionPeriod}
        onPeriodChange={(nextPeriod) => setFinance((current) => ({ ...current, projectionPeriod: nextPeriod }))}
      />
      <FdLadderCard
        ladderItems={fdLadderItems}
        onNavigateToHoldings={() => handleTabChange('accounts')}
      />
      <button className="finance-activity-settings-link" onClick={() => openBudgetEditor()}>Manage income &amp; expense settings →</button>
    </div>}
    {section === 'planning' && <>
      <section className="finance-tool-workspace" aria-label="Selected planning tool">
        {tool === 'lists'
          ? <ListsPage key={tool} embedded initialSection="lists" listsOnly={routeTab !== 'lists'} />
          : <FinanceTimeline finance={finance} goals={goals} onChange={setFinance} onEditBudget={field=>openBudgetEditor(`#${field}`)} />}
      </section>
    </>}
    {section === 'salary' && <SalaryRecordSection />}
    {section === 'tax' && <TaxReliefTracker />}
    </div>
  </div>;
}
