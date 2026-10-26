import { useState } from 'react';
import { ScrollRegion } from '@/src/components/common/ScrollRegion';
import { NumberInput } from '@/src/components/common/NumberInput';
import { SelectInput } from '@/src/components/common/SelectInput';
import { TextInput } from '@/src/components/common/TextInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { CashHolding, CommitmentPlanType, Purchase } from '@/src/types/finance';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import {
  calculateInstallmentVsDiscountOpportunity,
  calculatePortfolioBalance,
  calculatePurchaseCommitment,
  calculatePurchaseScheduledTotal,
  calculateScheduledPurchaseOpportunityCost,
} from '@/src/utils/yieldCalculator';

interface PurchaseOpportunityCardProps {
  holdings: CashHolding[];
  purchase: Purchase;
  monthlyIncome?: number;
  hourlyTimeValue?: number;
  monthlyBurnRate?: number;
  onChange: (update: LocalStorageUpdate<Purchase>) => void;
  savedPurchase?: Purchase;
  onTrack?: () => void;
  onStopTracking?: () => void;
  onLoadSaved?: () => void;
  onNewSimulation?: () => void;
}

interface CommitmentPreset {
  name: string;
  price: number;
  paymentMode: 'cash' | 'installment';
  downPayment: number;
  installmentMonths: number;
  planType: CommitmentPlanType;
  hint: string;
}

const COMMITMENT_PRESETS: CommitmentPreset[] = [
  { name: 'iPhone 16 Pro', price: 4999, paymentMode: 'installment', downPayment: 0, installmentMonths: 24, planType: 'zero_interest', hint: '24m 0% IPP' },
  { name: 'MacBook Air', price: 4399, paymentMode: 'installment', downPayment: 0, installmentMonths: 12, planType: 'zero_interest', hint: '12m 0% IPP' },
  { name: 'Smart TV / Washer', price: 2400, paymentMode: 'installment', downPayment: 0, installmentMonths: 12, planType: 'zero_interest', hint: '12m 0% IPP' },
  { name: 'Gadget / SPayLater', price: 1200, paymentMode: 'installment', downPayment: 0, installmentMonths: 6, planType: 'bnpl', hint: '6m BNPL' },
  { name: 'Scooter / Bike Loan', price: 6800, paymentMode: 'installment', downPayment: 500, installmentMonths: 36, planType: 'loan', hint: '36m Loan' },
];

const PLAN_TYPE_OPTIONS: Array<{ value: CommitmentPlanType; label: string }> = [
  { value: 'zero_interest', label: '0% Credit Card IPP (Zero fee)' },
  { value: 'bnpl', label: 'Buy Now Pay Later (SPayLater / Grab)' },
  { value: 'loan', label: 'Fixed Loan / Hire Purchase' },
  { value: 'custom', label: 'Custom installment plan' },
];

const opportunityPeriods = [
  { label: '1 Year', days: 365 },
  { label: '3 Years', days: 1095 },
  { label: '5 Years', days: 1825 },
] as const;

const TENURE_PRESETS = [3, 6, 12, 24, 36] as const;

function calculateMonthlySplit(price: number, downPayment: number, months: number): number {
  const financed = Math.max(0, price - Math.max(0, downPayment));
  const safeMonths = Math.max(1, Math.round(months));
  return Math.round((financed / safeMonths) * 100) / 100;
}

export function PurchaseOpportunityCard({
  holdings,
  purchase,
  monthlyIncome = 4000,
  hourlyTimeValue = 30,
  monthlyBurnRate = 3500,
  onChange,
  savedPurchase, onTrack, onStopTracking, onLoadSaved, onNewSimulation,
}: PurchaseOpportunityCardProps) {
  const [showSchedule, setShowSchedule] = useState(false);

  const balance = calculatePortfolioBalance(holdings);
  const scheduledTotal = calculatePurchaseScheduledTotal(purchase);
  const immediatePayment = purchase.paymentMode === 'cash' ? purchase.price : purchase.downPayment;
  const exceedsBalance = immediatePayment > balance;
  const cashAfterImmediatePayment = Math.max(0, balance - immediatePayment);
  const financingDifference = scheduledTotal - purchase.price;
  const opportunities = opportunityPeriods.map((period) => ({
    ...period,
    ...calculateScheduledPurchaseOpportunityCost(holdings, purchase, period.days),
  }));
  const oneYear = opportunities[0];
  const purchaseName = purchase.name.trim() || 'Planned purchase';
  const paymentLabel = purchase.paymentMode === 'cash' ? 'Immediate cost' : 'Cash paid in the first year';
  const adjustedLabel = purchase.paymentMode === 'cash'
    ? 'Opportunity-Adjusted Cost'
    : 'Opportunity-Adjusted Cash Impact';

  const discountComparison = calculateInstallmentVsDiscountOpportunity(holdings, purchase, 365);
  const hasCashDiscount = (purchase.cashDiscountPercent ?? 0) > 0;

  const autoMonthlySplit = calculateMonthlySplit(purchase.price, purchase.downPayment, purchase.installmentMonths);
  const isCustomMonthly = Math.abs(purchase.monthlyPayment - autoMonthlySplit) > 0.01;

  const defaultIncome = monthlyIncome > 0 ? monthlyIncome : 4000;
  const defaultHourlyRate = hourlyTimeValue > 0 ? hourlyTimeValue : 30;
  const defaultBurnRate = Math.max(0, monthlyBurnRate);

  const commitmentCalc = calculatePurchaseCommitment(
    purchase,
    defaultIncome,
    defaultHourlyRate,
    defaultBurnRate,
    balance,
  );

  const handlePriceChange = (price: number) => {
    onChange((current) => {
      const validPrice = Math.max(0, price);
      if (current.paymentMode === 'installment') {
        const monthlyPayment = calculateMonthlySplit(validPrice, current.downPayment, current.installmentMonths);
        return { ...current, price: validPrice, monthlyPayment };
      }
      return { ...current, price: validPrice };
    });
  };

  const handleSelectPaymentMode = (paymentMode: 'cash' | 'installment') => {
    onChange((current) => {
      if (paymentMode === 'installment') {
        const months = current.installmentMonths > 0 ? current.installmentMonths : 6;
        const monthlyPayment = calculateMonthlySplit(current.price, current.downPayment, months);
        return {
          ...current,
          paymentMode,
          installmentMonths: months,
          monthlyPayment,
          startDate: current.startDate || getLocalDateIso(),
          planType: current.planType || 'zero_interest',
        };
      }
      return { ...current, paymentMode, startDate: null };
    });
  };

  const handleDownPaymentChange = (downPayment: number) => {
    onChange((current) => {
      const validDown = Math.max(0, downPayment);
      const monthlyPayment = calculateMonthlySplit(current.price, validDown, current.installmentMonths);
      return { ...current, downPayment: validDown, monthlyPayment };
    });
  };

  const handleMonthsChange = (installmentMonths: number) => {
    onChange((current) => {
      const validMonths = Math.max(1, Math.round(installmentMonths));
      const monthlyPayment = calculateMonthlySplit(current.price, current.downPayment, validMonths);
      return { ...current, installmentMonths: validMonths, monthlyPayment };
    });
  };

  const handleMonthlyPaymentChange = (monthlyPayment: number) => {
    onChange((current) => ({
      ...current,
      monthlyPayment: Math.max(0, monthlyPayment),
    }));
  };

  const handleResetMonthlySplit = () => {
    onChange((current) => ({
      ...current,
      monthlyPayment: calculateMonthlySplit(current.price, current.downPayment, current.installmentMonths),
    }));
  };

  const handleApplyPreset = (preset: CommitmentPreset) => {
    const monthlyPayment = calculateMonthlySplit(preset.price, preset.downPayment, preset.installmentMonths);
    onChange((current) => ({
      ...current,
      name: preset.name,
      price: preset.price,
      paymentMode: preset.paymentMode,
      downPayment: preset.downPayment,
      installmentMonths: preset.installmentMonths,
      monthlyPayment,
      planType: preset.planType,
      annualInterestRatePercent: 0,
      startDate: current.startDate || getLocalDateIso(),
      isActiveCommitment: false,
    }));
  };

  return (
    <section className="purchase-card" aria-labelledby="purchase-title">
      <div className="purchase-heading">
        <div><p className="eyebrow">Purchase & commitments</p><h2 id="purchase-title">Thinking of buying something?</h2></div>
        <p>Evaluate paying in cash vs taking on a recurring monthly commitment. Measure your income burden, payoff date, and opportunity cost.</p>
      </div>

      <div className="purchase-mobile-summary" role="status" aria-live="polite" aria-atomic="true">
        <div><span>{purchase.paymentMode === 'installment' ? 'Monthly commitment' : 'Pay in full'}</span><strong>{formatCurrency(purchase.paymentMode === 'installment' ? purchase.monthlyPayment : purchase.price)}</strong></div>
        <div><span>{purchase.paymentMode === 'installment' ? 'Income burden' : 'Cash remaining'}</span><strong>{purchase.paymentMode === 'installment' ? `${commitmentCalc.incomeBurdenPercent.toFixed(1)}%` : formatCurrency(cashAfterImmediatePayment)}</strong></div>
      </div>
      {/* Preset Quick-Add Row */}
      <div className="sub-presets-bar">
        <span className="sub-presets-label">Popular commitment presets:</span>
        <div className="sub-presets-row">
          {COMMITMENT_PRESETS.map((preset, idx) => (
            <button
              key={idx}
              type="button"
              className="preset-chip"
              onClick={() => handleApplyPreset(preset)}
              title={`${preset.name} - RM${preset.price} (${preset.hint})`}
            >
              + {preset.name} <span className="preset-hint">({preset.hint})</span>
            </button>
          ))}
        </div>
      </div>

      <div className="purchase-calculator">
      <div className="purchase-configuration">
      <div className="simulation-status"><strong>What-if simulation</strong><span>Inputs update results immediately. Save explicitly to track a commitment.</span></div>
      {savedPurchase?.paymentMode === 'installment' && savedPurchase.isActiveCommitment !== false && <div className="saved-commitment">
        <strong>Tracked: {savedPurchase.name} · {formatCurrency(savedPurchase.monthlyPayment)}/month</strong>
        <span>Included in Goals cash-flow and emergency burn rate. Simulating another purchase leaves this plan unchanged.</span>
        <div><button type="button" className="section-add-btn" onClick={onLoadSaved}>Load saved commitment</button><button type="button" className="section-add-btn" onClick={onStopTracking}>Stop tracking</button></div>
      </div>}
      <div className="purchase-inputs">
        <TextInput id="purchase-name" label="Item or commitment name" value={purchase.name} onChange={(name) => onChange((current) => ({ ...current, name }))} placeholder="e.g. Phone, Laptop, Appliance" />
        <NumberInput id="purchase-price" label="Purchase price" value={purchase.price} onChange={handlePriceChange} prefix="RM" step={1} />
      </div>

      <fieldset className="payment-mode-fieldset">
        <legend>How would you pay?</legend>
        <div className="payment-mode-selector">
          <button
            type="button"
            className={purchase.paymentMode === 'cash' ? 'payment-mode-button payment-mode-button-active' : 'payment-mode-button'}
            aria-pressed={purchase.paymentMode === 'cash'}
            onClick={() => handleSelectPaymentMode('cash')}
          >
            <strong>Pay in full (Cash)</strong>
            <small>Entire purchase price upfront today</small>
          </button>
          <button
            type="button"
            className={purchase.paymentMode === 'installment' ? 'payment-mode-button payment-mode-button-active' : 'payment-mode-button'}
            aria-pressed={purchase.paymentMode === 'installment'}
            onClick={() => handleSelectPaymentMode('installment')}
          >
            <strong>Installments (Commitment)</strong>
            <small>Upfront down payment + monthly recurring commitment</small>
          </button>
        </div>
      </fieldset>

      {purchase.paymentMode === 'installment' ? (
        <div className="installment-fields">
          <div className="input-span-3">
            <SelectInput
              id="purchase-plan-type"
              label="Commitment Plan Type"
              value={purchase.planType || 'zero_interest'}
              onChange={(planType) => onChange((current) => ({ ...current, planType }))}
              options={PLAN_TYPE_OPTIONS}
            />
          </div>

          <div className="installment-tenure-presets input-span-2" role="group" aria-label="Tenure presets">
            <span className="input-label">Quick tenure</span>
            {TENURE_PRESETS.map(m => <button key={m} type="button" aria-pressed={purchase.installmentMonths === m}
              className={purchase.installmentMonths === m ? 'preset-chip preset-chip-active' : 'preset-chip'} onClick={() => handleMonthsChange(m)}>{m}m</button>)}
          </div>
          <NumberInput
            id="purchase-down-payment"
            label="Down payment"
            value={purchase.downPayment}
            onChange={handleDownPaymentChange}
            prefix="RM"
            step={1}
          />
          <NumberInput
            id="purchase-installment-months"
            label="Number of months"
            value={purchase.installmentMonths}
            onChange={handleMonthsChange}
            suffix="months"
            step={1}
            min={1}
            integer
          />
          <NumberInput
            id="purchase-monthly-payment"
            label="Monthly installment"
            value={purchase.monthlyPayment}
            onChange={handleMonthlyPaymentChange}
            prefix="RM"
            step={0.01}
            action={isCustomMonthly ? (
              <button className="goal-inline-action" type="button" onClick={handleResetMonthlySplit}>
                Reset 0% split
              </button>
            ) : undefined}
          />

          <div className="input-group">
            <label className="input-label" htmlFor="purchase-start-date">
              Start Date
            </label>
            <div className="input-control">
              <input
                id="purchase-start-date"
                type="date"
                className="date-input"
                value={purchase.startDate || commitmentCalc.startDate}
                onChange={(e) => onChange((curr) => ({ ...curr, startDate: e.target.value || null }))}
              />
            </div>
            <span className="input-hint">Debt-free by {commitmentCalc.payoffLabel}</span>
          </div>

          {purchase.planType === 'loan' || purchase.planType === 'bnpl' || (purchase.annualInterestRatePercent ?? 0) > 0 ? (
            <NumberInput
              id="purchase-interest-rate"
              label="Financing / Fee Rate"
              value={purchase.annualInterestRatePercent ?? 0}
              onChange={(annualInterestRatePercent) => onChange((current) => ({ ...current, annualInterestRatePercent }))}
              suffix="% p.a."
              step={0.1}
              hint="Reference rate only. Enter the quoted monthly payment above; the scheduled payment determines the financing cost."
            />
          ) : null}

          <div className="input-span-2">
            <NumberInput
              id="purchase-cash-discount"
              label="Cash discount offered (if paid in full)"
              value={purchase.cashDiscountPercent ?? 0}
              onChange={(cashDiscountPercent) => onChange((current) => ({ ...current, cashDiscountPercent }))}
              suffix="%"
              step={0.5}
              hint="e.g. 5% cash discount vs 0% installment plan"
            />
          </div>

          <div className="input-span-3">
            <div className="commitment-active-toggle">
              <span>
                <strong>Track as active monthly commitment in LifeCalc</strong>
                <small>Saving replaces the single tracked plan with this {formatCurrency(purchase.monthlyPayment)}/month installment. Updates Goals cash-flow and emergency burn rate; account balances are not deducted.</small>
                {onTrack && <button type="button" className="add-holding-button" onClick={onTrack}>Save as active commitment</button>}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      <TextInput id="purchase-notes" label="Notes" value={purchase.notes ?? ''} onChange={notes => onChange(current => ({ ...current, notes }))} placeholder="Quote details or assumptions" />
      {onNewSimulation && <button type="button" className="section-add-btn" onClick={onNewSimulation}>Reset simulation date to today</button>}
      </div>
      <div className="purchase-results" role="region" aria-label="Purchase results">
      <h3>Financial impact <small>Simulation · updates as you edit</small></h3>
      {exceedsBalance ? (
        <div className="purchase-warning" role="alert">
          <strong>{purchase.paymentMode === 'cash' ? 'Purchase exceeds available balance.' : 'Down payment exceeds available balance.'}</strong>
          <span>Enter an upfront amount of {formatCurrency(balance)} or less to compare the opportunity cost.</span>
        </div>
      ) : (
        <>
          {purchase.paymentMode === 'cash' ? (
            <div className="purchase-overview">
              <div><span>{purchaseName}</span><small>Purchase price</small><strong>{formatCurrency(purchase.price)}</strong></div>
              <div><span>Cash left</span><small>Remaining balance</small><strong>{formatCurrency(cashAfterImmediatePayment)}</strong></div>
            </div>
          ) : (
            <>
              {/* Commitment Reality Check Banner */}
              <div className="commitment-reality-grid">
                <div className="sub-insight-box">
                  <div className="sub-insight-icon">💳</div>
                  <div>
                    <span>Monthly Commitment</span>
                    <strong>{formatCurrency(commitmentCalc.effectiveMonthlyPayment)}<small>/mo</small></strong>
                    <small>{formatCurrency(commitmentCalc.totalScheduledCommitment)} total scheduled</small>
                  </div>
                </div>

                <div className="sub-insight-box">
                  <div className="sub-insight-icon">📊</div>
                  <div>
                    <span>Income Burden</span>
                    <strong>
                      {commitmentCalc.incomeBurdenPercent.toFixed(1)}%
                      <span className={`commitment-burden-pill burden-${commitmentCalc.burdenLevel}`}>
                        {commitmentCalc.burdenLevel}
                      </span>
                    </strong>
                    <small>of {formatCurrency(defaultIncome)} monthly take-home</small>
                  </div>
                </div>

                <div className="sub-insight-box">
                  <div className="sub-insight-icon">⏳</div>
                  <div>
                    <span>Work Time Needed</span>
                    <strong>{commitmentCalc.workHoursPerMonth.toFixed(1)} hrs / mo</strong>
                    <small>at RM{defaultHourlyRate.toFixed(0)}/hr benchmark</small>
                  </div>
                </div>

                <div className="sub-insight-box">
                  <div className="sub-insight-icon">🎯</div>
                  <div>
                    <span>Debt-Free Horizon</span>
                    <strong>{commitmentCalc.payoffLabel}</strong>
                    <small>{purchase.installmentMonths} monthly payments</small>
                  </div>
                </div>
              </div>

              {/* Emergency Runway Impact */}
              <div className="commitment-runway-impact">
                <div className="commitment-runway-icon">🛡️</div>
                <div className="commitment-runway-body">
                  <strong>Runway impact: -{commitmentCalc.runwayMonthsLost.toFixed(1)} months cushion</strong>
                  <p>
                    Your emergency runway drops from <strong>{commitmentCalc.runwayBeforeMonths >= 999 ? '∞' : commitmentCalc.runwayBeforeMonths.toFixed(1)}M</strong> to <strong>{commitmentCalc.runwayDuringMonths >= 999 ? '∞' : commitmentCalc.runwayDuringMonths.toFixed(1)}M</strong> while paying this installment.
                    {commitmentCalc.monthlyCashBufferRemaining > 0 ? (
                      <> Remaining monthly cash buffer: <strong>{formatCurrency(commitmentCalc.monthlyCashBufferRemaining)}/mo</strong>.</>
                    ) : (
                      <> Warning: This commitment leaves no monthly buffer based on your estimated expenses.</>
                    )}
                  </p>
                </div>
              </div>

              {/* Installment Plan Summary Breakdown */}
              <dl className="installment-plan-summary">
                <div><dt>Cash price</dt><dd>{formatCurrency(purchase.price)}</dd></div>
                <div><dt>Due today</dt><dd>{formatCurrency(purchase.downPayment)}</dd></div>
                <div><dt>Monthly plan</dt><dd>{formatCurrency(purchase.monthlyPayment)} × {purchase.installmentMonths}</dd></div>
                <div><dt>Total scheduled</dt><dd>{formatCurrency(scheduledTotal)}</dd></div>
              </dl>
              <div className={financingDifference > 0 ? 'plan-difference plan-difference-cost' : 'plan-difference'}>
                <span>Cash after the down payment: <strong>{formatCurrency(cashAfterImmediatePayment)}</strong></span>
                <span>
                  {financingDifference === 0
                    ? 'Same total as the cash price (0% financing)'
                    : `${formatCurrency(Math.abs(financingDifference))} ${financingDifference > 0 ? 'above' : 'below'} the cash price`}
                </span>
              </div>

              {/* Expandable Payoff Schedule Table */}
              <div className="commitment-schedule-wrap">
                <button
                  type="button"
                  className="commitment-schedule-toggle"
                  onClick={() => setShowSchedule((prev) => !prev)}
                  aria-expanded={showSchedule}
                >
                  <span>📅 Payoff Schedule ({commitmentCalc.payoffSchedule.length} payments)</span>
                  <span className="schedule-toggle-arrow">{showSchedule ? '▲ Hide schedule' : '▼ View schedule'}</span>
                </button>
                {showSchedule ? (
                  <ScrollRegion className="commitment-schedule-table-wrap" label="Payoff schedule table">
                    <table className="commitment-schedule-table">
                      <thead>
                        <tr>
                          <th>Payment</th>
                          <th>Due Month</th>
                          <th>Installment</th>
                          <th>Remaining Debt</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {commitmentCalc.payoffSchedule.map((pt) => (
                          <tr key={pt.monthIndex} className={pt.isPayoff ? 'is-payoff-row' : ''}>
                            <td>#{pt.monthIndex} of {purchase.installmentMonths}</td>
                            <td>{pt.dueLabel}</td>
                            <td>{formatCurrency(pt.payment)}</td>
                            <td>{formatCurrency(pt.remainingBalance)}</td>
                            <td>{pt.isPayoff ? '🎉 Debt-Free' : 'Scheduled'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollRegion>
                ) : null}
              </div>

              {purchase.paymentMode === 'installment' ? (
                <div className={`discount-eval-card ${discountComparison.installmentNetAdvantage > 0 ? 'discount-eval-installment-wins' : 'discount-eval-cash-wins'}`}>
                  <div className="discount-eval-heading">
                    <p className="eyebrow">Cash vs installments</p>
                    <h3>{hasCashDiscount ? `${discountComparison.discountPercent}% cash discount` : 'Same price comparison'} · {formatCurrency(discountComparison.discountedCashPrice)}</h3>
                  </div>
                  <p className="discount-eval-summary">
                    {discountComparison.installmentNetAdvantage > 0
                      ? `Installments have an estimated ${formatCurrency(discountComparison.installmentNetAdvantage)} lower cost over ${discountComparison.comparisonDays} days.`
                      : `Cash has an estimated ${formatCurrency(Math.abs(discountComparison.installmentNetAdvantage))} lower cost over ${discountComparison.comparisonDays} days.`}
                  </p>
                  <details className="finance-assumptions"><summary>How the strategies compare</summary>
                    <dl className="strategy-comparison">
                      <div><dt>Cash: interest forgone</dt><dd>{formatCurrency(discountComparison.discountCashLostInterest)}</dd></div>
                      <div><dt>Installments: interest forgone</dt><dd>{formatCurrency(discountComparison.installmentLostInterest)}</dd></div>
                      <div><dt>Interest retained by delaying payments</dt><dd>{formatCurrency(discountComparison.discountCashLostInterest - discountComparison.installmentLostInterest)}</dd></div>
                      <div><dt>Cash cost + interest forgone</dt><dd>{formatCurrency(discountComparison.discountCashTotalCost)}</dd></div>
                      <div><dt>Plan cost + interest forgone</dt><dd>{formatCurrency(discountComparison.installmentTotalCost)}</dd></div>
                    </dl>
                    <p>Both strategies use the same cash holdings, rates, start date and comparison end date, at least one year away and covering the final payment. The net difference includes the discount, financing cost and incremental interest once. Interest forgone for one strategy alone is not the saving from the other. For past starts, historical interest is excluded; this does not reconstruct returns already earned.</p>
                  </details>
                </div>
              ) : null}
            </>
          )}

          <details className="finance-assumptions opportunity-details" open={purchase.paymentMode === 'cash'}>
          <summary>Interest forgone & total cash impact</summary>
          <div className="opportunity-section">
            <div className="opportunity-heading">
              <span>Interest opportunity cost</span>
              <small>
                {purchase.paymentMode === 'cash'
                  ? 'Assumes the purchase is funded proportionally from your available flexible cash places.'
                  : 'Each payment starts giving up interest only from its scheduled due date.'}
              </small>
            </div>
            <div className="opportunity-grid">
              {opportunities.map((opportunity, index) => (
                <div key={opportunity.label} className={index === 0 ? 'opportunity-item opportunity-item-featured' : 'opportunity-item'}>
                  <span>{opportunity.label}</span>
                  <strong>{formatCurrency(opportunity.lostInterest)}</strong>
                  <small>potential interest forgone by then</small>
                </div>
              ))}
            </div>
            {purchase.paymentMode === 'installment' ? (
                <p className="installment-assumption">Uses the same calendar due dates as the payoff schedule. Past payments are assumed reflected in your current balance and excluded. Estimates use your current cash mix and unchanged rates; future income is excluded. Cash availability for every future payment is not guaranteed.</p>
            ) : null}
          </div>

          <dl className="adjusted-cost">
            <div><dt>{paymentLabel}</dt><dd>{formatCurrency(oneYear.paymentsMade)}</dd></div>
            <div><dt>Potential interest forgone</dt><dd>+ {formatCurrency(oneYear.lostInterest)}</dd></div>
            <div className="adjusted-total">
              <dt>{adjustedLabel} <small>after 1 year</small></dt>
              <dd>{formatCurrency(oneYear.opportunityAdjustedCashImpact)}</dd>
            </div>
            {purchase.paymentMode === 'installment' && oneYear.paymentsRemaining > 0 ? (
              <div className="remaining-plan"><dt>Payments still scheduled after year one</dt><dd>{formatCurrency(oneYear.paymentsRemaining)}</dd></div>
            ) : null}
          </dl>
          </details>
        </>
      )}
      </div>
      </div>
    </section>
  );
}
