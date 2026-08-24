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
  const futureValue = calculatePortfolioFutureValue(holdings, selectedPeriod.days);
  const interestEarned = calculatePortfolioInterestEarned(holdings, selectedPeriod.days);

  return (
    <section className="projection-card" aria-labelledby="projection-title">
      <div className="card-heading-row">
        <div><p className="eyebrow">Daily compounding</p><h2 id="projection-title">Growth projection</h2></div>
        <p>Each included place uses its own rate</p>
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
      <div className="interest-earned"><span>Interest earned</span><strong>+ {formatCurrency(interestEarned)}</strong></div>
    </section>
  );
}
