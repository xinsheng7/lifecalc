'use client';

import '@/src/components/finance/finance.css';

import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { EmergencyRunwayCard } from '@/src/components/finance/EmergencyRunwayCard';
import { FdLadderCard } from '@/src/components/finance/FdLadderCard';
import { GoalBucketsCard } from '@/src/components/finance/GoalBucketsCard';
import { ProjectionCard } from '@/src/components/finance/ProjectionCard';
import { PurchasePlanner } from '@/src/components/finance/PurchasePlanner';
import { RenewalAlertsCard } from '@/src/components/finance/RenewalAlertsCard';
import { SubscriptionTrackerCard } from '@/src/components/finance/SubscriptionTrackerCard';
import { YieldSummary } from '@/src/components/finance/YieldSummary';
import { ListsPage } from '@/src/views/ListsPage';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_GOALS_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
  normalizeGoalsState,
} from '@/src/state/defaults';
import { createCommuteScenarioCollection, normalizeCommuteScenarioCollection } from '@/src/state/scenarios';
import type { CommuteState } from '@/src/types/commute';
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
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioMonthlyInterest,
  calculatePortfolioNextTwelveMonthsInterest,
  calculateWeightedAnnualRate,
  getIncludedHoldings,
  getLiquidHoldings,
  getTrackedCommitment,
} from '@/src/utils/yieldCalculator';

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
  const [goals] = useLocalStorage<GoalsState>(
    'lifecalc.goals',
    DEFAULT_GOALS_STATE,
    normalizeGoalsState,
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
  const requestedTab = routeTab ?? savedActiveTab;
  const activeTab = requestedTab === 'snapshots' ? 'lists' : requestedTab;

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
  const trackedCommitment = getTrackedCommitment(purchase);
  const runwayCalculation = calculateEmergencyRunway(liquidBalance, runway, subscriptionCalculation.monthlyTotal, trackedCommitment.monthlyPayment);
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
        description="Track flexible cash, fixed deposits, and stocks or shares; measure your emergency runway, subscriptions, and future wealth."
        accent="green"
        control={(
          <div className="finance-header-controls">
            <div className="portfolio-header-summary">
              <span>{includeEpf && hasEpf ? 'Balance including EPF' : 'Tracked balance'}</span>
              <strong>{formatCurrency(trackedBalance)}</strong>
              <small>
                {formatCurrency(liquidBalance)} liquid · {runwayCalculation.runwayMonths >= 999 ? '∞' : runwayCalculation.runwayMonths.toFixed(1)}M runway · {weightedRate.toFixed(2)}% blended yield
              </small>
            </div>
            {quickActions}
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
        <button
          type="button"
          role="tab"
          id="finance-tab-lists"
          aria-controls="finance-panel-lists"
          aria-selected={activeTab === 'lists'}
          tabIndex={activeTab === 'lists' ? 0 : -1}
          className={activeTab === 'lists' ? 'finance-tab-btn finance-tab-active' : 'finance-tab-btn'}
          onClick={() => handleTabChange('lists')}
        >
          <span className="finance-tab-icon" aria-hidden="true">☑</span>
          <span>Lists</span>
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
          <PurchasePlanner
            holdings={liquidHoldings}
            purchase={purchase}
            monthlyIncome={goals.monthlyIncome}
            hourlyTimeValue={hourlyTimeValue}
            monthlyBurnRate={runwayCalculation.totalMonthlyBurnRate - trackedCommitment.monthlyPayment}
            onSave={(purchase) => setFinance((current) => ({
              ...current,
              purchase,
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
      ) : activeTab === 'lists' ? (
        <div id="finance-panel-lists" role="tabpanel" aria-labelledby="finance-tab-lists" tabIndex={0}>
          <ListsPage embedded />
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
