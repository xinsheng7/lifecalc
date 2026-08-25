import type { CashHolding, ProjectionPeriod } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import { calculatePortfolioBalance, calculatePortfolioFutureValue, calculatePortfolioInterestEarned, getProjectionPeriod, PROJECTION_PERIODS } from '@/src/utils/yieldCalculator';

interface ProjectionCardProps {
  holdings: CashHolding[];
  period: ProjectionPeriod;
  onPeriodChange: (period: ProjectionPeriod) => void;
}

export function ProjectionCard({ holdings, period, onPeriodChange }: ProjectionCardProps) {
  const selectedPeriod = getProjectionPeriod(period);
  const balance = calculatePortfolioBalance(holdings);
  const futureValue = calculatePortfolioFutureValue(holdings, selectedPeriod.days, selectedPeriod.months);
  const interestEarned = calculatePortfolioInterestEarned(holdings, selectedPeriod.days, selectedPeriod.months);

  return (
    <section className="projection-card" aria-labelledby="projection-title">
      <div className="card-heading-row">
        <div><p className="eyebrow">Term-aware growth</p><h2 id="projection-title">Growth projection</h2></div>
        <p>Flexible cash compounds daily; FDs stop at maturity</p>
      </div>

      <div className="period-selector" role="group" aria-label="Projection period">
        {PROJECTION_PERIODS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === period ? 'period-button period-button-active' : 'period-button'}
            aria-pressed={option.value === period}
            onClick={() => onPeriodChange(option.value)}
          >
            <span>{option.shortLabel}</span>
            <small>{option.label}</small>
          </button>
        ))}
      </div>

      <div className="projection-result">
        <div><span>Starting balance</span><strong>{formatCurrency(balance)}</strong></div>
        <div className="projection-arrow" aria-hidden="true">→</div>
        <div><span>After {selectedPeriod.label}</span><strong>{formatCurrency(futureValue)}</strong></div>
      </div>
      <div className="interest-earned"><span>Interest earned by then</span><strong>+ {formatCurrency(interestEarned)}</strong></div>
      <p className="projection-assumption">FD estimates treat the entered term as starting today, use simple p.a. interest for the selected whole-month period, then stop at maturity without automatic renewal.</p>
    </section>
  );
}
