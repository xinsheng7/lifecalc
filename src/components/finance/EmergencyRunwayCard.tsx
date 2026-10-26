import { NumberInput } from '@/src/components/common/NumberInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { RunwayCalculation, RunwaySettings } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';

interface EmergencyRunwayCardProps {
  runway: RunwaySettings;
  calculation: RunwayCalculation;
  monthlySubscriptions: number;
  liquidCash: number;
  onChange: (update: LocalStorageUpdate<RunwaySettings>) => void;
}

export function EmergencyRunwayCard({
  runway,
  calculation,
  monthlySubscriptions,
  liquidCash,
  onChange,
}: EmergencyRunwayCardProps) {
  const {
    runwayMonths,
    runwayYears,
    status,
    statusLabel,
    statusDescription,
    totalMonthlyBurnRate,
    targetAmount,
    surplusOrShortfall,
  } = calculation;

  return (
    <section className="card emergency-runway-card" aria-labelledby="runway-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Financial resilience</p>
          <h2 id="runway-title">Emergency runway & burn rate</h2>
        </div>
        <div className="runway-header-badge">
          <span>Liquid cash cushion</span>
          <strong>{formatCurrency(liquidCash)}</strong>
        </div>
      </div>

      {/* Main Gauge / Runway Banner */}
      <div className={`runway-hero-banner status-${status}`}>
        <div className="runway-hero-content">
          <div className="runway-badge-row">
            <span className={`runway-status-pill pill-${status}`}>{statusLabel}</span>
            {runwayMonths < 900 ? (
              <span className="runway-years-pill">≈ {runwayYears.toFixed(1)} {runwayYears === 1 ? 'year' : 'years'}</span>
            ) : null}
          </div>
          <div className="runway-big-number">
            <strong>{runwayMonths >= 999 ? '∞' : runwayMonths.toFixed(1)}</strong>
            <span>Months of Freedom</span>
          </div>
          <p className="runway-hero-description">{statusDescription}</p>
        </div>

        <div className="runway-target-comparison">
          <div className="target-cell">
            <span>Target ({runway.targetRunwayMonths} months)</span>
            <strong>{formatCurrency(targetAmount)}</strong>
          </div>
          <div className="target-cell">
            <span>{surplusOrShortfall >= 0 ? 'Buffer Surplus' : 'Funding Shortfall'}</span>
            <strong className={surplusOrShortfall >= 0 ? 'positive-value' : 'warning-value'}>
              {surplusOrShortfall >= 0 ? `+${formatCurrency(surplusOrShortfall)}` : formatCurrency(surplusOrShortfall)}
            </strong>
          </div>
        </div>
      </div>

      {/* Burn Rate Configuration Form */}
      <div className="runway-inputs-grid">
        <NumberInput
          id="runway-base-expenses"
          label="Base Monthly Living Expenses"
          value={runway.monthlyBaseExpenses}
          onChange={(monthlyBaseExpenses) => onChange((current) => ({ ...current, monthlyBaseExpenses }))}
          prefix="RM"
          step={100}
          hint="Rent / mortgage, groceries, family, transport"
        />

        <div className="runway-subscription-toggle-group">
          <label className="toggle-checkbox-label">
            <input
              type="checkbox"
              checked={runway.includeSubscriptions}
              onChange={(e) => onChange((current) => ({ ...current, includeSubscriptions: e.target.checked }))}
            />
            <span>Include active subscriptions & bills (+{formatCurrency(monthlySubscriptions)}/mo)</span>
          </label>
          <p className="toggle-hint">
            Total monthly burn rate: <strong>{formatCurrency(totalMonthlyBurnRate)} / month</strong>
            {calculation.commitmentExpenses > 0 && <><br />Includes {formatCurrency(calculation.commitmentExpenses)}/month from your tracked installment. This is a current burn-rate estimate; the commitment ends on its scheduled payoff date.</>}
          </p>
        </div>

        <div className="input-group">
          <label className="input-label" htmlFor="runway-target-months">Target Emergency Buffer</label>
          <div className="preset-selector-row">
            {[3, 6, 9, 12].map((months) => (
              <button
                key={months}
                type="button"
                className={runway.targetRunwayMonths === months ? 'preset-chip preset-chip-active' : 'preset-chip'}
                onClick={() => onChange((current) => ({ ...current, targetRunwayMonths: months }))}
              >
                {months} Months
              </button>
            ))}
          </div>
          <span className="input-hint">Standard recommendation is 3 to 6 months of living expenses.</span>
        </div>
      </div>
    </section>
  );
}
