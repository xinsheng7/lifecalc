'use client';

import { PageHeader } from '@/src/components/common/PageHeader';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { ProjectionCard } from '@/src/components/finance/ProjectionCard';
import { PurchaseOpportunityCard } from '@/src/components/finance/PurchaseOpportunityCard';
import { YieldSummary } from '@/src/components/finance/YieldSummary';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import type { FinanceState } from '@/src/types/finance';
import {
  calculatePortfolioAnnualInterest,
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioMonthlyInterest,
  calculateWeightedAnnualRate,
  getIncludedHoldings,
} from '@/src/utils/yieldCalculator';
import { formatCurrency } from '@/src/utils/formatters';

export function FinancePage() {
  const [finance, setFinance] = useLocalStorage<FinanceState>('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const { holdings, includeEpf, projectionPeriod, purchase } = finance;
  const includedHoldings = getIncludedHoldings(holdings, includeEpf);
  const balance = calculatePortfolioBalance(includedHoldings);
  const weightedRate = calculateWeightedAnnualRate(includedHoldings);
  const daily = calculatePortfolioDailyInterest(includedHoldings);
  const monthly = calculatePortfolioMonthlyInterest(includedHoldings);
  const annual = calculatePortfolioAnnualInterest(includedHoldings);

  return (
    <div className="page-shell finance-page">
      <PageHeader
        eyebrow="Liquid yield planner"
        title="See what every cash pocket is earning."
        description="Track money across different places and rates, then see the combined yield and future growth."
        accent="green"
        control={(
          <div className="portfolio-header-summary">
            <span>{includeEpf ? 'Balance including EPF' : 'Available liquid cash'}</span>
            <strong>{formatCurrency(balance)}</strong>
            <small>{weightedRate.toFixed(2)}% blended yield across {includedHoldings.length} {includedHoldings.length === 1 ? 'place' : 'places'}</small>
          </div>
        )}
      />

      <YieldSummary daily={daily} monthly={monthly} annual={annual} holdingCount={includedHoldings.length} weightedRate={weightedRate} />
      <CashHoldingsCard
        holdings={holdings}
        includeEpf={includeEpf}
        onIncludeEpfChange={(nextIncludeEpf) => setFinance({ ...finance, includeEpf: nextIncludeEpf })}
        onChange={(nextHoldings) => setFinance({ ...finance, holdings: nextHoldings })}
      />
      <ProjectionCard holdings={includedHoldings} period={projectionPeriod} onPeriodChange={(nextPeriod) => setFinance({ ...finance, projectionPeriod: nextPeriod })} />
      <PurchaseOpportunityCard holdings={includedHoldings} purchase={purchase} onChange={(nextPurchase) => setFinance({ ...finance, purchase: nextPurchase })} />
    </div>
  );
}
