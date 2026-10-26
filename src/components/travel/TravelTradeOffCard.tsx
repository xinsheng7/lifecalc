import { NumberInput } from '@/src/components/common/NumberInput';
import type { TravelTradeOffCalculation } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';

interface TravelTradeOffCardProps {
  tradeOffs: TravelTradeOffCalculation; tripCostMyr: number; dailyEarnings: number;
  hourlyTimeValue: number; weightedYield: number; monthsUntilTrip: number;
  onMonthsChange: (months: number) => void;
}

const paths = {
  interest: 'M3 17l6-6 4 4 8-10M15 5h6v6M4 21h16',
  work: 'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  saving: 'M3 6h18v15H3V6ZM7 3v6M17 3v6M3 11h18M8 16h2M14 16h2',
  payment: 'M3 5h18v14H3V5ZM3 10h18M7 15h4',
};
function InsightIcon({ kind }: { kind: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]} /></svg>;
}

export function TravelTradeOffCard({ tradeOffs, tripCostMyr, dailyEarnings, hourlyTimeValue, weightedYield, monthsUntilTrip, onMonthsChange }: TravelTradeOffCardProps) {
  const metrics = [
    { kind: 'interest' as const, title: 'Days of interest needed',
      value: dailyEarnings > 0 ? `≈ ${Math.ceil(tradeOffs.yieldDaysNeeded).toLocaleString('en-MY')} days` : '—',
      context: dailyEarnings > 0 ? `≈ ${(tradeOffs.yieldDaysNeeded / 365).toFixed(1)} years` : 'Add liquid cash holdings in Finance.',
      basis: dailyEarnings > 0 ? `≈ ${formatCurrency(dailyEarnings)} interest per day` : 'Uses liquid cash interest only.' },
    { kind: 'work' as const, title: 'Hours of work needed',
      value: hourlyTimeValue > 0 ? `≈ ${Math.round(tradeOffs.workHoursNeeded).toLocaleString('en-MY')} hours` : '—',
      context: hourlyTimeValue > 0 ? `≈ ${tradeOffs.workDaysNeeded.toFixed(1)} eight-hour workdays` : 'Set your time value in Commute.',
      basis: `≈ ${formatCurrency(hourlyTimeValue)} per hour benchmark` },
    { kind: 'saving' as const, title: 'Monthly sinking fund', value: `≈ ${formatCurrency(tradeOffs.monthlySinkingFund)}`,
      context: 'Per month, starting from zero', basis: `Over ${monthsUntilTrip} ${monthsUntilTrip === 1 ? 'month' : 'months'} until departure` },
    { kind: 'payment' as const, title: 'Payment benefit', value: `≈ +${formatCurrency(tradeOffs.installmentBonusYield)}`,
      context: 'Extra yield on retained cash', basis: '6-month, fee-free 0% installments' },
  ];
  return <section className="card travel-tradeoff-card" aria-labelledby="travel-tradeoff-title">
    <div className="card-header"><div><p className="eyebrow">Lifestyle trade-offs</p><h2 id="travel-tradeoff-title">Make room for the trip</h2></div><span className="travel-panel-note">Illustrative estimates</span></div>
    <div className="budget-shared-months"><NumberInput id="travel-months-until" label="Months until departure" value={monthsUntilTrip} onChange={onMonthsChange} integer min={1} step={1} suffix="months" /></div>
    <div className="travel-insights-grid">{metrics.map(metric => <article className="travel-insight" key={metric.kind}>
      <h3><InsightIcon kind={metric.kind} /><span>{metric.title}</span></h3>
      <strong className="travel-insight-value" style={{ fontSize: `clamp(12px, calc((100cqi - 8px) / ${Math.max(12, metric.value.length)} * 1.7), 22px)` }}>{metric.value}</strong>
      <p className="budget-insight-context">{metric.context}</p>
      <p className="budget-insight-basis">{metric.basis}</p>
    </article>)}</div>
    <details className="budget-shared-assumptions"><summary>Assumptions & calculation</summary>
      <p>Displayed estimates and currency amounts are rounded (≈). The calculations below use stored values without display rounding.</p>
      <dl>
        <div><dt>Days of interest needed</dt><dd>{dailyEarnings > 0 ? <><code>{String(tripCostMyr)} ÷ {String(dailyEarnings)} = {String(tradeOffs.yieldDaysNeeded)}</code> days. Daily interest is RM{String(dailyEarnings)} before display rounding.</> : 'No positive daily interest is available.'} Assumes unchanged liquid cash balances and rates, with all interest saved; principal is excluded. Years use 365 days. Thirty-day coverage: ≈ {dailyEarnings > 0 && tripCostMyr > 0 ? (dailyEarnings * 30 / tripCostMyr * 100).toFixed(1) : '0'}%.</dd></div>
        <div><dt>Hours of work needed</dt><dd>{hourlyTimeValue > 0 ? <><code>{String(tripCostMyr)} ÷ {String(hourlyTimeValue)} = {String(tradeOffs.workHoursNeeded)}</code> hours.</> : 'No positive hourly benchmark is available.'} The Commute time-value benchmark is RM{String(hourlyTimeValue)} per hour. Workdays assume eight hours; this measures time value rather than take-home pay.</dd></div>
        <div><dt>Monthly sinking fund</dt><dd><code>{String(tripCostMyr)} ÷ {String(monthsUntilTrip)} = {String(tradeOffs.monthlySinkingFund)}</code> per month. Equal deposits from zero; future interest is excluded.</dd></div>
        <div><dt>Payment benefit</dt><dd>Monthly payment: ≈ {formatCurrency(tripCostMyr / 6)}. Retained cash earns {String(weightedYield)}% annually. <code>{String(tripCostMyr)} × 7/24 × {String(weightedYield)} / 100 = {String(tradeOffs.installmentBonusYield)}</code>. Existing declining-balance approximation, assuming an eligible fee-free 0% plan and on-time repayment. Eligibility, fees and rate changes affect the benefit.</dd></div>
      </dl>
    </details>
  </section>;
}
