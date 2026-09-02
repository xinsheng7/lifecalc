import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { CashHolding, Purchase } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import {
  calculateInstallmentVsDiscountOpportunity,
  calculatePortfolioBalance,
  calculatePurchaseScheduledTotal,
  calculateScheduledPurchaseOpportunityCost,
} from '@/src/utils/yieldCalculator';

interface PurchaseOpportunityCardProps {
  holdings: CashHolding[];
  purchase: Purchase;
  onChange: (update: LocalStorageUpdate<Purchase>) => void;
}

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

export function PurchaseOpportunityCard({ holdings, purchase, onChange }: PurchaseOpportunityCardProps) {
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
        return { ...current, paymentMode, installmentMonths: months, monthlyPayment };
      }
      return { ...current, paymentMode };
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

  return (
    <section className="purchase-card" aria-labelledby="purchase-title">
      <div className="purchase-heading">
        <div><p className="eyebrow">Spend or save?</p><h2 id="purchase-title">Thinking of buying something?</h2></div>
        <p>Compare payment options using cash available now; locked FDs stay outside this calculation.</p>
      </div>

      <div className="purchase-inputs">
        <TextInput id="purchase-name" label="Item" value={purchase.name} onChange={(name) => onChange((current) => ({ ...current, name }))} placeholder="e.g. Phone" />
        <NumberInput id="purchase-price" label="Cash price" value={purchase.price} onChange={handlePriceChange} prefix="RM" step={1} />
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
            <strong>Pay in full</strong>
            <small>Entire cash price today</small>
          </button>
          <button
            type="button"
            className={purchase.paymentMode === 'installment' ? 'payment-mode-button payment-mode-button-active' : 'payment-mode-button'}
            aria-pressed={purchase.paymentMode === 'installment'}
            onClick={() => handleSelectPaymentMode('installment')}
          >
            <strong>Installments</strong>
            <small>Upfront amount plus monthly payments</small>
          </button>
        </div>
      </fieldset>

      {purchase.paymentMode === 'installment' ? (
        <div className="installment-fields">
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
            action={(
              <div className="installment-tenure-presets" role="group" aria-label="Tenure presets">
                {TENURE_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={purchase.installmentMonths === m ? 'preset-chip preset-chip-active' : 'preset-chip'}
                    onClick={() => handleMonthsChange(m)}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            )}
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
          <div className="input-span-3">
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
        </div>
      ) : null}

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
                    ? 'Same total as the cash price'
                    : `${formatCurrency(Math.abs(financingDifference))} ${financingDifference > 0 ? 'above' : 'below'} the cash price`}
                </span>
              </div>

              {hasCashDiscount ? (
                <div className={`discount-eval-card ${discountComparison.installmentNetAdvantage > 0 ? 'discount-eval-installment-wins' : 'discount-eval-cash-wins'}`}>
                  <div className="discount-eval-heading">
                    <p className="eyebrow">Discount vs 0% installment</p>
                    <h3>{discountComparison.discountPercent}% Cash Discount ({formatCurrency(discountComparison.discountedCashPrice)})</h3>
                  </div>
                  <p className="discount-eval-summary">
                    {discountComparison.installmentNetAdvantage > 0
                      ? `0% Installment wins by ${formatCurrency(discountComparison.installmentNetAdvantage)} over 1 year. The yield from keeping cash in your accounts outweighs the ${discountComparison.discountPercent}% upfront discount.`
                      : `Cash discount wins by ${formatCurrency(Math.abs(discountComparison.installmentNetAdvantage))} over 1 year. The ${discountComparison.discountPercent}% upfront discount saves more than the interest you would earn.`}
                  </p>
                </div>
              ) : null}
            </>
          )}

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
              <p className="installment-assumption">Estimate follows how your current cash mix would grow until each payment date. Future income and changing rates are not included.</p>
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
        </>
      )}
    </section>
  );
}
