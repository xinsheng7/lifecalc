import { NumberInput } from '@/src/components/common/NumberInput';
import type { CommuteComparison, CommuteSettings } from '@/src/types/commute';
import { calculateMonthlyImpact } from '@/src/utils/commuteCalculator';
import { formatCurrency, formatHoursAndMinutes, formatNumber } from '@/src/utils/formatters';

interface MonthlyImpactProps {
  comparison: CommuteComparison;
  settings: CommuteSettings;
  onChange: (settings: CommuteSettings) => void;
}

export function MonthlyImpact({ comparison, settings, onChange }: MonthlyImpactProps) {
  const impact = calculateMonthlyImpact(comparison, settings);
  const isSavingMoney = impact.costDifference < 0;
  const hasTimeDifference = comparison.outcome !== 'same-time';

  return (
    <section className="monthly-card" aria-labelledby="monthly-title">
      <div className="monthly-inputs">
        <div><p className="eyebrow">Your routine</p><h2 id="monthly-title">Monthly impact</h2></div>
        <div className="monthly-fields">
          <NumberInput id="office-days" label="Office days / month" value={settings.officeDaysPerMonth} onChange={(officeDaysPerMonth) => onChange({ ...settings, officeDaysPerMonth })} step={1} integer />
          <NumberInput id="trips-per-day" label="Commutes / day" value={settings.tripsPerDay} onChange={(tripsPerDay) => onChange({ ...settings, tripsPerDay })} step={1} integer />
        </div>
        <p className="trip-count">{formatNumber(impact.tripsPerMonth, 0)} one-way trips each month</p>
      </div>
      <div className="monthly-results">
        {hasTimeDifference ? (
          <>
            <div>
              <span>{isSavingMoney ? 'Faster route saves' : impact.costDifference > 0 ? 'Faster route costs' : 'Extra cash cost'}</span>
              <strong className={isSavingMoney ? 'positive-value' : ''}>{isSavingMoney ? '− ' : impact.costDifference > 0 ? '+ ' : ''}{formatCurrency(Math.abs(impact.costDifference))}</strong>
              <small>per month</small>
            </div>
            <div>
              <span>Time saved</span>
              <strong>{formatHoursAndMinutes(impact.timeSavedMinutes)}</strong>
              <small>per month</small>
            </div>
          </>
        ) : (
          <div className="monthly-no-difference">
            <span>Monthly time difference</span>
            <strong>0m</strong>
            <small>Both routes take the same time.</small>
          </div>
        )}
      </div>
    </section>
  );
}
