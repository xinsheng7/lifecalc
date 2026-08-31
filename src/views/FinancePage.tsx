'use client';

import { useMemo } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { EmergencyRunwayCard } from '@/src/components/finance/EmergencyRunwayCard';
import { FdLadderCard } from '@/src/components/finance/FdLadderCard';
import { GoalBucketsCard } from '@/src/components/finance/GoalBucketsCard';
import { ProjectionCard } from '@/src/components/finance/ProjectionCard';
import { PurchaseOpportunityCard } from '@/src/components/finance/PurchaseOpportunityCard';
import { RenewalAlertsCard } from '@/src/components/finance/RenewalAlertsCard';
import { SubscriptionTrackerCard } from '@/src/components/finance/SubscriptionTrackerCard';
import { YieldSummary } from '@/src/components/finance/YieldSummary';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
} from '@/src/state/defaults';
import { createCommuteScenarioCollection, normalizeCommuteScenarioCollection } from '@/src/state/scenarios';
import type { CommuteState } from '@/src/types/commute';
import type { FinanceState, FinanceTab } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import {
  calculateEmergencyRunway,
  calculateFdLadder,
  calculateGoalBucketAllocation,
} from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import {
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioMonthlyInterest,
  calculatePortfolioNextTwelveMonthsInterest,
  calculateWeightedAnnualRate,
  getIncludedHoldings,
  getLiquidHoldings,
} from '@/src/utils/yieldCalculator';

interface FinancePageProps {
  routeTab?: FinanceTab;
  onRouteTabChange?: (tab: FinanceTab) => void;
}

export function FinancePage({ routeTab, onRouteTabChange }: FinancePageProps = {}) {
  const [finance, setFinance] = useLocalStorage<FinanceState>(
    'lifecalc.finance',
    DEFAULT_FINANCE_STATE,
    normalizeFinanceState,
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
  const commute = commuteScenarios.items.find((item) => item.id === commuteScenarios.activeId)?.state
    ?? commuteScenarios.items[0]?.state
    ?? legacyCommute;

  const {
    holdings,
    includeEpf,
    projectionPeriod,
    purchase,
    subscriptions,
    runway,
    activeTab: savedActiveTab = 'cash',
  } = finance;
  const activeTab = routeTab ?? savedActiveTab;

  const hasEpf = holdings.some((holding) => holding.isEpf);
  const includedHoldings = getIncludedHoldings(holdings, includeEpf);
  const liquidHoldings = getLiquidHoldings(holdings);
  const trackedBalance = calculatePortfolioBalance(includedHoldings);
  const liquidBalance = calculatePortfolioBalance(liquidHoldings);
  const weightedRate = calculateWeightedAnnualRate(includedHoldings);
  const daily = calculatePortfolioDailyInterest(includedHoldings);
  const monthly = calculatePortfolioMonthlyInterest(includedHoldings);
  const nextTwelveMonths = calculatePortfolioNextTwelveMonthsInterest(includedHoldings);
  const hourlyTimeValue = commute.settings.hourlyTimeValue ?? 30;

  const subscriptionCalculation = calculateSubscriptionTotals(subscriptions, weightedRate, hourlyTimeValue);
  const runwayCalculation = calculateEmergencyRunway(liquidBalance, runway, subscriptionCalculation.monthlyTotal);
  const fdLadderItems = calculateFdLadder(holdings);
  const goalSummary = calculateGoalBucketAllocation(holdings, includeEpf);

  const handleTabChange = (tab: FinanceTab) => {
    setFinance((current) => ({ ...current, activeTab: tab }));
    onRouteTabChange?.(tab);
  };

  return (
    <div className="page-shell finance-page">
      <PageHeader
        eyebrow="Personal finance hub"
        title="Know your cash, runway & silent leaks."
        description="Track flexible cash and fixed deposits, measure your emergency runway in months, optimize recurring subscriptions, and project your future wealth."
        accent="green"
        control={(
          <div className="portfolio-header-summary">
            <span>{includeEpf && hasEpf ? 'Balance including EPF' : 'Tracked balance'}</span>
            <strong>{formatCurrency(trackedBalance)}</strong>
            <small>
              {formatCurrency(liquidBalance)} liquid · {runwayCalculation.runwayMonths >= 999 ? '∞' : runwayCalculation.runwayMonths.toFixed(1)}M runway · {weightedRate.toFixed(2)}% blended yield
            </small>
          </div>
        )}
      />

      <div className="finance-tab-bar" role="tablist" aria-label="Finance views" onKeyDown={handleTabListKeyDown}>
        <button
          type="button"
          role="tab"
          id="finance-tab-cash"
          aria-controls="finance-panel-cash"
          aria-selected={activeTab === 'cash'}
          tabIndex={activeTab === 'cash' ? 0 : -1}
          className={activeTab === 'cash' ? 'finance-tab-btn finance-tab-active' : 'finance-tab-btn'}
          onClick={() => handleTabChange('cash')}
        >
          <span className="finance-tab-icon" aria-hidden="true">💵</span>
          <span>Cash & Yield</span>
        </button>
        <button
          type="button"
          role="tab"
          id="finance-tab-runway"
          aria-controls="finance-panel-runway"
          aria-selected={activeTab === 'runway'}
          tabIndex={activeTab === 'runway' ? 0 : -1}
          className={activeTab === 'runway' ? 'finance-tab-btn finance-tab-active' : 'finance-tab-btn'}
          onClick={() => handleTabChange('runway')}
        >
          <span className="finance-tab-icon" aria-hidden="true">🎯</span>
          <span>Life Runway & FD Ladder</span>
        </button>
        <button
          type="button"
          role="tab"
          id="finance-tab-subscriptions"
          aria-controls="finance-panel-subscriptions"
          aria-selected={activeTab === 'subscriptions'}
          tabIndex={activeTab === 'subscriptions' ? 0 : -1}
          className={activeTab === 'subscriptions' ? 'finance-tab-btn finance-tab-active' : 'finance-tab-btn'}
          onClick={() => handleTabChange('subscriptions')}
        >
          <span className="finance-tab-icon" aria-hidden="true">💸</span>
          <span>Subscriptions & Silent Leaks</span>
        </button>
      </div>

      {activeTab === 'cash' ? (
        <div id="finance-panel-cash" role="tabpanel" aria-labelledby="finance-tab-cash" tabIndex={0}>
          <YieldSummary
            daily={daily}
            monthly={monthly}
            nextTwelveMonths={nextTwelveMonths}
            holdingCount={includedHoldings.length}
            weightedRate={weightedRate}
          />
          <CashHoldingsCard
            holdings={holdings}
            includeEpf={includeEpf}
            onIncludeEpfChange={(nextIncludeEpf) => setFinance((current) => ({ ...current, includeEpf: nextIncludeEpf }))}
            onChange={(update) => setFinance((current) => ({
              ...current,
              holdings: typeof update === 'function' ? update(current.holdings) : update,
            }))}
          />
          <ProjectionCard
            holdings={includedHoldings}
            period={projectionPeriod}
            onPeriodChange={(nextPeriod) => setFinance((current) => ({ ...current, projectionPeriod: nextPeriod }))}
          />
          <PurchaseOpportunityCard
            holdings={liquidHoldings}
            purchase={purchase}
            onChange={(update) => setFinance((current) => ({
              ...current,
              purchase: typeof update === 'function' ? update(current.purchase) : update,
            }))}
          />
        </div>
      ) : activeTab === 'runway' ? (
        <div id="finance-panel-runway" role="tabpanel" aria-labelledby="finance-tab-runway" tabIndex={0}>
          <EmergencyRunwayCard
            runway={runway}
            calculation={runwayCalculation}
            monthlySubscriptions={subscriptionCalculation.monthlyTotal}
            liquidCash={liquidBalance}
            onChange={(update) => setFinance((current) => ({
              ...current,
              runway: typeof update === 'function' ? update(current.runway) : update,
            }))}
          />
          <GoalBucketsCard summary={goalSummary} />
          <FdLadderCard
            ladderItems={fdLadderItems}
            onNavigateToHoldings={() => handleTabChange('cash')}
          />
        </div>
      ) : (
        <div id="finance-panel-subscriptions" role="tabpanel" aria-labelledby="finance-tab-subscriptions" tabIndex={0}>
          <SubscriptionTrackerCard
            subscriptions={subscriptions}
            calculation={subscriptionCalculation}
            weightedYield={weightedRate}
            hourlyTimeValue={hourlyTimeValue}
            onChange={(update) => setFinance((current) => ({
              ...current,
              subscriptions: typeof update === 'function' ? update(current.subscriptions) : update,
            }))}
          />
          <RenewalAlertsCard
            calculation={subscriptionCalculation}
            onRenew={(id, renewalDate) => setFinance((current) => ({
              ...current,
              subscriptions: current.subscriptions.map((item) => item.id === id ? { ...item, renewalDate } : item),
            }))}
          />
        </div>
      )}
    </div>
  );
}
