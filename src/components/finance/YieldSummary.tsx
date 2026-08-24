import { formatCurrency } from '@/src/utils/formatters';

interface YieldSummaryProps {
  daily: number;
  monthly: number;
  annual: number;
  holdingCount: number;
  weightedRate: number;
}

export function YieldSummary({ daily, monthly, annual, holdingCount, weightedRate }: YieldSummaryProps) {
  return (
    <section className="finance-hero" aria-labelledby="yield-summary-title" aria-live="polite">
      <div className="daily-yield">
        <p id="yield-summary-title">Your money earns</p>
        <strong>{formatCurrency(daily)}<span>/ day</span></strong>
        <small>across {holdingCount} included {holdingCount === 1 ? 'place' : 'places'} at a {weightedRate.toFixed(2)}% blended yield</small>
      </div>
      <dl className="yield-metrics">
        <div><dt>Per month</dt><dd>{formatCurrency(monthly)}</dd><small>simple estimate</small></div>
        <div><dt>Per year</dt><dd>{formatCurrency(annual)}</dd><small>simple estimate</small></div>
      </dl>
    </section>
  );
}
