import { NumberInput } from '@/src/components/common/NumberInput';
import type { TravelTradeOffCalculation } from '@/src/types/travel';
import { formatCurrency } from '@/src/utils/formatters';

interface TravelTradeOffCardProps {
  tradeOffs: TravelTradeOffCalculation;
  tripCostMyr: number;
  dailyEarnings: number;
  hourlyTimeValue: number;
  weightedYield: number;
  monthsUntilTrip: number;
  onMonthsChange: (months: number) => void;
}

export function TravelTradeOffCard({
  tradeOffs,
  tripCostMyr,
  dailyEarnings,
  hourlyTimeValue,
  weightedYield,
  monthsUntilTrip,
  onMonthsChange,
}: TravelTradeOffCardProps) {
  return (
    <section className="card travel-tradeoff-card" aria-labelledby="travel-tradeoff-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Lifestyle trade-offs</p>
          <h2 id="travel-tradeoff-title">How this trip fits into your life</h2>
        </div>
        <div className="tradeoff-cost-pill">
          <span>Trip target</span>
          <strong>{formatCurrency(tripCostMyr)}</strong>
        </div>
      </div>

      <div className="tradeoff-cards-grid">
        {/* 1. Yield Funded */}
        <article className="tradeoff-subcard">
          <div className="tradeoff-icon-header">
            <span className="tradeoff-emoji">🌴</span>
            <p className="eyebrow">Funded by interest</p>
          </div>
          <h3>
            {dailyEarnings > 0
              ? `${Math.ceil(tradeOffs.yieldDaysNeeded)} days of cash yield`
              : 'Add cash holdings in Finance'}
          </h3>
          <p className="tradeoff-description">
            {dailyEarnings > 0
              ? `At your current ${formatCurrency(dailyEarnings)}/day earnings from liquid cash, this entire vacation is paid for with ${Math.ceil(tradeOffs.yieldDaysNeeded)} days of interest—without touching your principal.`
              : 'Add high-yield savings or fixed deposits in your Finance tab to see how many days of interest would pay for this trip.'}
          </p>
          <dl className="tradeoff-stat-row">
            <div>
              <dt>Your daily yield</dt>
              <dd className="positive-value">+{formatCurrency(dailyEarnings)}/day</dd>
            </div>
            <div>
              <dt>Yield coverage</dt>
              <dd>{dailyEarnings > 0 ? `${(dailyEarnings * 30 / (tripCostMyr > 0 ? tripCostMyr : 1) * 100).toFixed(0)}% / mo` : '0%'}</dd>
            </div>
          </dl>
        </article>

        {/* 2. Work Hours Equivalent */}
        <article className="tradeoff-subcard">
          <div className="tradeoff-icon-header">
            <span className="tradeoff-emoji">⏳</span>
            <p className="eyebrow">Labor exchange</p>
          </div>
          <h3>
            {hourlyTimeValue > 0
              ? `${Math.round(tradeOffs.workHoursNeeded)} work hours`
              : 'Set time value in Commute'}
          </h3>
          <p className="tradeoff-description">
            {hourlyTimeValue > 0
              ? `At your personal RM${hourlyTimeValue.toFixed(0)}/hr benchmark, this trip represents ${Math.round(tradeOffs.workHoursNeeded)} hours (approx. ${tradeOffs.workDaysNeeded.toFixed(1)} standard 8-hour work days) of your focused work.`
              : 'Set your hourly time value benchmark in the Commute tab to see how many hours of work this holiday costs.'}
          </p>
          <dl className="tradeoff-stat-row">
            <div>
              <dt>Hourly benchmark</dt>
              <dd>RM{hourlyTimeValue.toFixed(0)}/hr</dd>
            </div>
            <div>
              <dt>Work days</dt>
              <dd>{tradeOffs.workDaysNeeded > 0 ? `${tradeOffs.workDaysNeeded.toFixed(1)} days` : '—'}</dd>
            </div>
          </dl>
        </article>

        {/* 3. Sinking Fund Plan */}
        <article className="tradeoff-subcard">
          <div className="tradeoff-icon-header">
            <span className="tradeoff-emoji">🎯</span>
            <p className="eyebrow">Sinking fund target</p>
          </div>
          <h3>{formatCurrency(tradeOffs.monthlySinkingFund)} / month</h3>
          <p className="tradeoff-description">
            Save this amount each month into your liquid savings account to have the full {formatCurrency(tripCostMyr)} ready in {monthsUntilTrip} {monthsUntilTrip === 1 ? 'month' : 'months'}.
          </p>
          <div className="sinking-fund-control">
            <NumberInput
              id="travel-months-until"
              label="Months until departure"
              value={monthsUntilTrip}
              onChange={onMonthsChange}
              integer
              min={1}
              step={1}
              suffix="months"
            />
          </div>
        </article>

        {/* 4. 0% Installment Advantage */}
        <article className="tradeoff-subcard">
          <div className="tradeoff-icon-header">
            <span className="tradeoff-emoji">💳</span>
            <p className="eyebrow">Smart payment mode</p>
          </div>
          <h3>+{formatCurrency(tradeOffs.installmentBonusYield)} bonus yield</h3>
          <p className="tradeoff-description">
            If you pay using a 6-month 0% credit card installment while keeping your cash compounding at {weightedYield.toFixed(2)}% in your high-yield account, you earn extra interest during the repayment period.
          </p>
          <dl className="tradeoff-stat-row">
            <div>
              <dt>6-mo payment</dt>
              <dd>{formatCurrency(tripCostMyr / 6)}/mo</dd>
            </div>
            <div>
              <dt>Cash kept growing</dt>
              <dd className="positive-value">+{formatCurrency(tradeOffs.installmentBonusYield)}</dd>
            </div>
          </dl>
        </article>
      </div>
    </section>
  );
}
