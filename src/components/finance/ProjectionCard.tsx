import type { CashHolding, ProjectionPeriod } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import { calculatePortfolioBalance, calculatePortfolioFutureValue, getProjectionPeriod, PROJECTION_PERIODS } from '@/src/utils/yieldCalculator';

interface ProjectionCardProps {
  holdings: CashHolding[];
  period: ProjectionPeriod;
  onPeriodChange: (period: ProjectionPeriod) => void;
}

export function ProjectionCard({ holdings, period, onPeriodChange }: ProjectionCardProps) {
  const selectedPeriod = getProjectionPeriod(period);
  const balance = calculatePortfolioBalance(holdings);
  const futureValue = calculatePortfolioFutureValue(holdings, selectedPeriod.days, selectedPeriod.months);
  const interestEarned = futureValue - balance;
  const points = Array.from({ length: 25 }, (_, index) => {
    const fraction = index / 24;
    const value = calculatePortfolioFutureValue(holdings, selectedPeriod.days * fraction, selectedPeriod.months * fraction);
    return `${10 + fraction * 580},${150 - (interestEarned > 0 ? (value - balance) / interestEarned * 120 : 0)}`;
  }).join(' ');

  return (
    <section className="projection-card" aria-labelledby="projection-title">
      <div className="card-heading-row">
        <div><p className="eyebrow">Term-aware growth</p><h2 id="projection-title">Growth projection</h2></div>
        <p>Flexible cash compounds daily; FDs stop at maturity; stocks stay at their entered market value</p>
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
      <figure className="growth-chart">
        <svg viewBox="0 0 600 170" role="img" aria-labelledby="growth-chart-title growth-chart-desc">
          <title id="growth-chart-title">Projected balance over {selectedPeriod.label}</title>
          <desc id="growth-chart-desc">From {formatCurrency(balance)} today to {formatCurrency(futureValue)}. Fixed deposit interest stops at actual maturity; stocks remain unchanged.</desc>
          {[30, 90, 150].map(y => <line key={y} x1="10" x2="590" y1={y} y2={y} stroke="var(--line)" strokeDasharray="4 6" />)}
          <polygon points={`10,150 ${points} 590,150`} fill="var(--forest)" opacity="0.08" />
          <polyline points={points} fill="none" stroke="var(--forest)" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <figcaption><span>Today · {formatCurrency(balance)}</span><span>{selectedPeriod.label} · {formatCurrency(futureValue)}</span></figcaption>
      </figure>
      <details className="finance-assumptions"><summary>Projection assumptions</summary>
        <p>Flexible cash compounds daily at the entered rate. Dated FDs earn simple interest only for the remaining portion of their actual placement-to-maturity term, with no renewal or interest after maturity. The forecast adds future accrual to entered principal; previously accrued FD interest is excluded. The full maturity payout remains in each account’s details.</p>
        <p>FDs without placement dates use today as their start and the selected whole-month period. Stocks stay at their entered market value. Included EPF uses its entered dividend assumption as a daily-compounded estimate; actual dividends may differ. No contributions, withdrawals, fees or rate changes are assumed.</p>
      </details>
    </section>
  );
}
