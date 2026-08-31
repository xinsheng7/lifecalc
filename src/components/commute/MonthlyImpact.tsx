import { useState } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { CommuteComparison, CommuteSettings } from '@/src/types/commute';
import { calculateAnnualImpact, calculateMonthlyImpact } from '@/src/utils/commuteCalculator';
import { formatCurrency, formatHoursAndMinutes, formatNumber } from '@/src/utils/formatters';

interface MonthlyImpactProps {
  comparison: CommuteComparison;
  settings: CommuteSettings;
  onChange: (update: LocalStorageUpdate<CommuteSettings>) => void;
}

export function MonthlyImpact({ comparison, settings, onChange }: MonthlyImpactProps) {
  const [timeframe, setTimeframe] = useState<'monthly' | 'annual'>('monthly');
  const monthly = calculateMonthlyImpact(comparison, settings);
  const annual = calculateAnnualImpact(comparison, settings);

  const isAnnual = timeframe === 'annual';
  const activeImpact = isAnnual ? annual : monthly;
  const isSavingMoney = activeImpact.costDifference < 0;
  const hasTimeDifference = comparison.outcome !== 'same-time';
  const tripsCount = isAnnual ? annual.tripsPerYear : monthly.tripsPerMonth;

  return (
    <section className="monthly-card" aria-labelledby="monthly-title">
      <div className="monthly-inputs">
        <div className="monthly-heading-row">
          <div>
            <p className="eyebrow">Your routine</p>
            <h2 id="monthly-title">{isAnnual ? 'Annual impact' : 'Monthly impact'}</h2>
          </div>
          <div className="timeframe-toggle" role="group" aria-label="Timeframe">
            <button
              type="button"
              className={!isAnnual ? 'timeframe-option timeframe-option-active' : 'timeframe-option'}
              aria-pressed={!isAnnual}
              onClick={() => setTimeframe('monthly')}
            >Monthly</button>
            <button
              type="button"
              className={isAnnual ? 'timeframe-option timeframe-option-active' : 'timeframe-option'}
              aria-pressed={isAnnual}
              onClick={() => setTimeframe('annual')}
            >Annual</button>
          </div>
        </div>

        <div className="monthly-fields">
          <NumberInput
            id="office-days"
            label="Office days / month"
            value={settings.officeDaysPerMonth}
            onChange={(officeDaysPerMonth) => onChange((current) => ({ ...current, officeDaysPerMonth }))}
            step={1}
            integer
          />
          <NumberInput
            id="trips-per-day"
            label="Commutes / day"
            value={settings.tripsPerDay}
            onChange={(tripsPerDay) => onChange((current) => ({ ...current, tripsPerDay }))}
            step={1}
            integer
          />
          <div className="input-span-2">
            <NumberInput
              id="hourly-time-value"
              label="Your hourly time value"
              value={settings.hourlyTimeValue ?? 30}
              onChange={(hourlyTimeValue) => onChange((current) => ({ ...current, hourlyTimeValue }))}
              prefix="RM"
              suffix="/ hr"
              step={1}
              hint="Benchmarked against the cost of each hour saved"
            />
          </div>
        </div>
        <p className="trip-count">{formatNumber(tripsCount, 0)} one-way trips {isAnnual ? 'each year' : 'each month'}</p>
      </div>

      <div className="monthly-results">
        {hasTimeDifference ? (
          <>
            <div>
              <span>{isSavingMoney ? 'Faster route saves' : activeImpact.costDifference > 0 ? 'Faster route costs' : 'Extra cash cost'}</span>
              <strong className={isSavingMoney ? 'positive-value' : ''}>{isSavingMoney ? '− ' : activeImpact.costDifference > 0 ? '+ ' : ''}{formatCurrency(Math.abs(activeImpact.costDifference))}</strong>
              <small>{isAnnual ? 'per year' : 'per month'}</small>
            </div>
            <div>
              <span>Time saved</span>
              <strong>{formatHoursAndMinutes(activeImpact.timeSavedMinutes)}</strong>
              <small>{isAnnual ? 'per year' : 'per month'}</small>
            </div>
          </>
        ) : (
          <div className="monthly-no-difference">
            <span>{isAnnual ? 'Annual' : 'Monthly'} time difference</span>
            <strong>0m</strong>
            <small>Both routes take the same time.</small>
          </div>
        )}
      </div>
    </section>
  );
}
