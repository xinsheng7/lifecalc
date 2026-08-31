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

  return (
    <section className="purchase-card" aria-labelledby="purchase-title">
      <div className="purchase-heading">
        <div><p className="eyebrow">Spend or save?</p><h2 id="purchase-title">Thinking of buying something?</h2></div>
        <p>Compare payment options using cash available now; locked FDs stay outside this calculation.</p>
      </div>

      <div className="purchase-inputs">
        <TextInput id="purchase-name" label="Item" value={purchase.name} onChange={(name) => onChange((current) => ({ ...current, name }))} placeholder="e.g. Phone" />
        <NumberInput id="purchase-price" label="Cash price" value={purchase.price} onChange={(price) => onChange((current) => ({ ...current, price }))} prefix="RM" step={1} />
      </div>

      <fieldset className="payment-mode-fieldset">
        <legend>How would you pay?</legend>
        <div className="payment-mode-selector">
          <button
            type="button"
            className={purchase.paymentMode === 'cash' ? 'payment-mode-button payment-mode-button-active' : 'payment-mode-button'}
            aria-pressed={purchase.paymentMode === 'cash'}
            onClick={() => onChange((current) => ({ ...current, paymentMode: 'cash' }))}
          >
            <strong>Pay in full</strong>
            <small>Entire cash price today</small>
          </button>
          <button
            type="button"
            className={purchase.paymentMode === 'installment' ? 'payment-mode-button payment-mode-button-active' : 'payment-mode-button'}
            aria-pressed={purchase.paymentMode === 'installment'}
            onClick={() => onChange((current) => ({ ...current, paymentMode: 'installment' }))}
          >
            <strong>Installments</strong>
            <small>Upfront amount plus monthly payments</small>
          </button>
        </div>
      </fieldset>

      {purchase.paymentMode === 'installment' ? (
        <div className="installment-fields">
          <NumberInput id="purchase-down-payment" label="Down payment" value={purchase.downPayment} onChange={(downPayment) => onChange((current) => ({ ...current, downPayment }))} prefix="RM" step={1} />
          <NumberInput id="purchase-monthly-payment" label="Monthly installment" value={purchase.monthlyPayment} onChange={(monthlyPayment) => onChange((current) => ({ ...current, monthlyPayment }))} prefix="RM" step={1} />
          <NumberInput id="purchase-installment-months" label="Number of months" value={purchase.installmentMonths} onChange={(installmentMonths) => onChange((current) => ({ ...current, installmentMonths }))} suffix="months" step={1} min={1} integer />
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
