import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BadgeCheck,
  Car,
  CheckCircle2,
  Clock,
  Info,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import type { ListItem } from '@/src/state/lists';
import {
  BUCKET_LIST_KEY,
  calculateBucketPlan,
  createDefaultTeslaBucketItem,
  DEFAULT_BUCKET_LIST_STATE,
  MALAYSIA_EV_RATE_PRESETS,
  MALAYSIA_NCD_OPTIONS,
  MALAYSIA_TENURE_OPTIONS,
  normalizeBucketListState,
  TESLA_MODEL_3_PAINTS,
  TESLA_MODEL_3_VARIANTS,
  upsertBucketPlannedPurchase,
} from '@/src/utils/bucketList';
import type {
  BucketListItem,
  BucketListState,
  BucketPlanProfile,
  TeslaPaintId,
  TeslaVariantId,
} from '@/src/utils/bucketList';
import { formatCurrency } from '@/src/utils/formatters';
import './bucket-list.css';

interface BucketListPanelProps {
  profile: BucketPlanProfile;
  firstMonth: string;
  listItems: ListItem[];
  onUpdateListItems: (fn: (items: ListItem[]) => ListItem[]) => Promise<boolean>;
  onEditBudget?: () => void;
}

function addMonthsToKey(monthKeyStr: string, monthsToAdd: number): string {
  const [y, m] = monthKeyStr.split('-').map(Number);
  if (!y || !m) return monthKeyStr;
  const target = new Date(y, m - 1 + monthsToAdd, 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKeyStr: string): string {
  const [y, m] = monthKeyStr.split('-').map(Number);
  if (!y || !m) return monthKeyStr;
  return new Date(y, m - 1, 1).toLocaleDateString('en-MY', {
    month: 'short',
    year: 'numeric',
  });
}

export function BucketListPanel({
  profile,
  firstMonth,
  listItems,
  onUpdateListItems,
  onEditBudget,
}: BucketListPanelProps) {
  const headingId = useId();
  const [bucketState, setBucketState] = useLocalStorage<BucketListState>(
    BUCKET_LIST_KEY,
    DEFAULT_BUCKET_LIST_STATE,
    normalizeBucketListState,
  );
  const [targetMonth, setTargetMonth] = useState(() => addMonthsToKey(firstMonth, 6));
  const [statusMessage, setStatusMessage] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newDownPercent, setNewDownPercent] = useState('20');
  const [newTenureYears, setNewTenureYears] = useState('5');
  const [newRatePercent, setNewRatePercent] = useState('3.0');
  const [addError, setAddError] = useState('');

  const activeItem =
    bucketState.items.find((entry) => entry.id === bucketState.activeId) ??
    bucketState.items[0];
  const calc = calculateBucketPlan(activeItem, profile);

  const effectiveTargetMonth = targetMonth >= firstMonth ? targetMonth : firstMonth;
  const linkedPlanned = listItems.find(
    (entry) => entry.linkedPurchaseId === `bucket:${activeItem.id}` && !entry.done,
  );

  const updateActiveItem = (patch: Partial<BucketListItem>) => {
    setStatusMessage('');
    void setBucketState((current) => ({
      ...current,
      items: current.items.map((entry) =>
        entry.id === activeItem.id ? { ...entry, ...patch } : entry,
      ),
    }));
  };

  const handleSelectVariant = (variantId: TeslaVariantId) => {
    const variant = TESLA_MODEL_3_VARIANTS.find((v) => v.id === variantId);
    updateActiveItem({
      variantId,
      targetPriceMyr: variant ? variant.basePriceMyr : activeItem.targetPriceMyr,
    });
  };

  const handleAddToPlannedPurchases = async () => {
    setStatusMessage('');
    const saved = await onUpdateListItems((current) =>
      upsertBucketPlannedPurchase(
        current,
        activeItem,
        calc.upfrontCashNeeded,
        effectiveTargetMonth,
      ),
    );
    setStatusMessage(
      saved
        ? `Saved ${formatCurrency(calc.upfrontCashNeeded)} upfront plan to Planned Purchases (${formatMonthLabel(effectiveTargetMonth)}).`
        : 'Kept locally; saving will retry.',
    );
  };

  const handleResetTesla = () => {
    const defaults = createDefaultTeslaBucketItem();
    updateActiveItem({
      ...defaults,
      id: activeItem.id,
    });
    setStatusMessage('Reset Tesla Model 3 assumptions to Malaysia 2026 defaults.');
  };

  const handleCreateGoal = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newTitle.trim();
    const parsedPrice = Number(newPrice);
    const parsedDown = Number(newDownPercent);
    const parsedTenure = Number(newTenureYears);
    const parsedRate = Number(newRatePercent);
    if (!trimmed || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setAddError('Enter a goal name and a positive target price in RM.');
      return;
    }
    const created: BucketListItem = {
      id: crypto.randomUUID(),
      kind: 'custom_goal',
      title: trimmed.slice(0, 120),
      targetPriceMyr: parsedPrice,
      variantId: 'standard_rwd',
      paintId: 'stealth_grey',
      downPaymentPercent: Number.isFinite(parsedDown) ? Math.min(100, Math.max(10, parsedDown)) : 20,
      tenureYears: Number.isFinite(parsedTenure) ? Math.min(9, Math.max(1, Math.round(parsedTenure))) : 5,
      interestRatePercent: Number.isFinite(parsedRate) ? Math.min(20, Math.max(0, parsedRate)) : 0,
      ncdPercent: 0,
      customInsuranceMyr: null,
      monthlyChargingMyr: 0,
      includeWallConnector: false,
      notes: '',
    };
    void setBucketState((current) => ({
      activeId: created.id,
      items: [...current.items, created],
    }));
    setAddError('');
    setNewTitle('');
    setNewPrice('');
    setAddOpen(false);
    setStatusMessage(`Added "${created.title}" to your Bucket List.`);
  };

  const handleDeleteCustomGoal = (goalId: string) => {
    if (goalId === 'tesla-model-3' || bucketState.items.length <= 1) return;
    if (!window.confirm(`Remove "${activeItem.title}" from your Bucket List?`)) return;
    void setBucketState((current) => {
      const remaining = current.items.filter((entry) => entry.id !== goalId);
      const items = remaining.length > 0 ? remaining : [createDefaultTeslaBucketItem()];
      return {
        activeId: items[0].id,
        items,
      };
    });
    setStatusMessage('Bucket list goal removed.');
  };

  const tierLabels = {
    comfortable: { text: 'Comfortable fit', tone: 'positive' },
    stretch: { text: 'Manageable stretch', tone: 'caution' },
    heavy: { text: 'Above comfortable DSR', tone: 'warning' },
  } as const;
  const tierInfo = tierLabels[calc.affordabilityTier];

  const estimatedReadyMonth =
    calc.monthsToSaveUpfront !== null && calc.monthsToSaveUpfront > 0
      ? formatMonthLabel(addMonthsToKey(firstMonth, calc.monthsToSaveUpfront))
      : null;

  return (
    <section className="bucket-list-panel" aria-labelledby={headingId}>
      <header className="bucket-list-header">
        <div className="bucket-list-heading-main">
          <span className="bucket-list-icon-badge" aria-hidden="true">
            <Car size={18} />
          </span>
          <div>
            <div className="bucket-list-title-row">
              <h3 id={headingId}>Bucket List Planner</h3>
              <span className="bucket-research-tag">Malaysia 2026 Research</span>
            </div>
            <p className="bucket-list-subtitle">
              Plan milestone purchases with local pricing, loan cost, recommended salary, and timeline readiness.
            </p>
          </div>
        </div>
        <div className="bucket-list-header-actions">
          <button
            type="button"
            className="bucket-add-goal-btn"
            onClick={() => {
              setAddError('');
              setAddOpen(true);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Add goal</span>
          </button>
        </div>
      </header>

      <div className="bucket-item-pills" role="group" aria-label="Bucket list items">
        {bucketState.items.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="bucket-item-pill"
            aria-pressed={entry.id === activeItem.id}
            onClick={() => {
              setStatusMessage('');
              void setBucketState((current) => ({ ...current, activeId: entry.id }));
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>{entry.title}</span>
          </button>
        ))}
      </div>

      {/* Primary KPIs */}
      <div className="bucket-kpi-grid" aria-label="Key bucket list affordability metrics">
        <article className="bucket-kpi-card">
          <span className="bucket-kpi-label">
            {calc.isTesla ? 'Malaysia OTR (Year 1)' : 'Target price'}
          </span>
          <strong className="bucket-kpi-value">
            {formatCurrency(calc.isTesla ? calc.onTheRoadYearOnePrice : calc.vehiclePrice)}
          </strong>
          <small className="bucket-kpi-note">
            Upfront cash needed: {formatCurrency(calc.upfrontCashNeeded)} ({calc.downPaymentPercent}% down)
          </small>
        </article>

        <article className="bucket-kpi-card bucket-kpi-highlight">
          <span className="bucket-kpi-label">Monthly bank installment</span>
          <strong className="bucket-kpi-value">
            {calc.loanPrincipal > 0 ? `${formatCurrency(calc.monthlyLoanInstallment)}/mo` : 'RM0.00/mo'}
          </strong>
          <small className="bucket-kpi-note">
            {calc.isTesla
              ? `All-in w/ insurance, road tax & charging: ${formatCurrency(calc.totalMonthlyOwnershipCost)}/mo`
              : `${calc.tenureMonths} monthly payments at ${calc.flatInterestRatePercent.toFixed(2)}% flat`}
          </small>
        </article>

        <article className="bucket-kpi-card">
          <span className="bucket-kpi-label">Recommended net salary</span>
          <strong className="bucket-kpi-value">
            {calc.loanPrincipal > 0
              ? `${formatCurrency(calc.recommendedSalaryComfortable)}/mo`
              : `${formatCurrency(calc.recommendedSalaryAnnualRule)}/mo`}
          </strong>
          <small className="bucket-kpi-note">
            {calc.loanPrincipal > 0
              ? `Min bank approval (~30% DSR): ${formatCurrency(calc.recommendedSalaryMinimum)}/mo`
              : 'Based on 12x monthly net pay guideline'}
          </small>
        </article>

        <article className="bucket-kpi-card">
          <span className="bucket-kpi-label">Loan & readiness timeline</span>
          <strong className="bucket-kpi-value">
            {calc.loanPrincipal > 0 ? '24–48 hrs approval' : 'Cash purchase'}
          </strong>
          <small className="bucket-kpi-note">
            {calc.cashShortfall === 0
              ? `Upfront cash ready now (${formatCurrency(profile.liquidCash)} liquid)`
              : calc.monthsToSaveUpfront !== null
                ? `~${calc.monthsToSaveUpfront} mo to save ${formatCurrency(calc.cashShortfall)} shortfall (${estimatedReadyMonth})`
                : `${formatCurrency(calc.cashShortfall)} more cash needed upfront`}
          </small>
        </article>
      </div>

      {/* Main Configuration + Live Analysis Split */}
      <div className="bucket-workspace-grid">
        <div className="bucket-config-card">
          <div className="bucket-section-head">
            <h4>{calc.isTesla ? 'Configure Tesla Model 3' : `Configure ${activeItem.title}`}</h4>
            {calc.isTesla ? (
              <button
                type="button"
                className="bucket-ghost-action"
                onClick={handleResetTesla}
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Reset defaults</span>
              </button>
            ) : (
              bucketState.items.length > 1 && (
                <button
                  type="button"
                  className="bucket-ghost-action bucket-danger-action"
                  onClick={() => handleDeleteCustomGoal(activeItem.id)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )
            )}
          </div>

          {calc.isTesla ? (
            <>
              <div className="bucket-field-group">
                <span className="bucket-field-label">Malaysia variant (2026 OTR base)</span>
                <div className="bucket-variant-grid" role="radiogroup" aria-label="Tesla Model 3 Malaysia variant">
                  {TESLA_MODEL_3_VARIANTS.map((variant) => {
                    const selected = variant.id === activeItem.variantId;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`bucket-variant-option${selected ? ' is-selected' : ''}`}
                        onClick={() => handleSelectVariant(variant.id)}
                      >
                        <div className="bucket-variant-top">
                          <strong>{variant.shortName}</strong>
                          <span>{formatCurrency(variant.basePriceMyr)}</span>
                        </div>
                        <small>
                          {variant.wltpRangeKm} km WLTP, {variant.zeroToHundredSec}s 0-100, {variant.motorOutputKw} kW (Road tax {formatCurrency(variant.annualRoadTaxMyr)}/yr)
                        </small>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="bucket-input-field">
                <span>Exterior paint</span>
                <select
                  value={activeItem.paintId}
                  onChange={(event) =>
                    updateActiveItem({ paintId: event.target.value as TeslaPaintId })
                  }
                >
                  {TESLA_MODEL_3_PAINTS.map((paint) => (
                    <option key={paint.id} value={paint.id}>
                      {paint.name} {paint.priceMyr > 0 ? `(+${formatCurrency(paint.priceMyr)})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <div className="bucket-inline-fields">
              <label className="bucket-input-field">
                <span>Goal name</span>
                <input
                  type="text"
                  maxLength={120}
                  value={activeItem.title}
                  onChange={(event) => updateActiveItem({ title: event.target.value })}
                />
              </label>
              <label className="bucket-input-field">
                <span>Target price (RM)</span>
                <input
                  type="number"
                  min="1"
                  step="100"
                  value={activeItem.targetPriceMyr}
                  onChange={(event) =>
                    updateActiveItem({
                      targetPriceMyr: Math.max(0, Number(event.target.value) || 0),
                    })
                  }
                />
              </label>
            </div>
          )}

          <div className="bucket-field-group">
            <div className="bucket-label-row">
              <span className="bucket-field-label">Down payment (Malaysia bank max 90% loan)</span>
              <span className="bucket-inline-value">
                {activeItem.downPaymentPercent}% ({formatCurrency(calc.downPaymentAmount)})
              </span>
            </div>
            <div className="bucket-preset-row">
              {[10, 15, 20, 30, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  aria-pressed={activeItem.downPaymentPercent === pct}
                  onClick={() => updateActiveItem({ downPaymentPercent: pct })}
                >
                  {pct === 100 ? '100% cash' : `${pct}%`}
                </button>
              ))}
            </div>
            <label className="bucket-input-field">
              <span>Custom down payment (%)</span>
              <input
                type="number"
                min="10"
                max="100"
                step="1"
                value={activeItem.downPaymentPercent}
                onChange={(event) =>
                  updateActiveItem({
                    downPaymentPercent: Math.min(100, Math.max(10, Number(event.target.value) || 10)),
                  })
                }
              />
            </label>
          </div>

          <div className="bucket-inline-fields">
            <div className="bucket-field-group">
              <span className="bucket-field-label">Loan tenure</span>
              <div className="bucket-preset-row">
                {MALAYSIA_TENURE_OPTIONS.map((years) => (
                  <button
                    key={years}
                    type="button"
                    aria-pressed={activeItem.tenureYears === years}
                    disabled={activeItem.downPaymentPercent >= 100}
                    onClick={() => updateActiveItem({ tenureYears: years })}
                  >
                    {years} yrs ({years * 12}m)
                  </button>
                ))}
              </div>
            </div>

            <div className="bucket-field-group">
              <span className="bucket-field-label">Interest rate (% p.a. flat)</span>
              <div className="bucket-preset-row">
                {MALAYSIA_EV_RATE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={Math.abs(activeItem.interestRatePercent - preset.rate) < 0.01}
                    disabled={activeItem.downPaymentPercent >= 100}
                    onClick={() => updateActiveItem({ interestRatePercent: preset.rate })}
                  >
                    {preset.rate.toFixed(2)}% {preset.label}
                  </button>
                ))}
              </div>
              <label className="bucket-input-field">
                <span>Custom flat rate (% p.a.)</span>
                <input
                  type="number"
                  min="0"
                  max="20"
                  step="0.05"
                  disabled={activeItem.downPaymentPercent >= 100}
                  value={activeItem.interestRatePercent}
                  onChange={(event) =>
                    updateActiveItem({
                      interestRatePercent: Math.min(20, Math.max(0, Number(event.target.value) || 0)),
                    })
                  }
                />
              </label>
            </div>
          </div>

          {calc.isTesla && (
            <div className="bucket-ownership-inputs">
              <div className="bucket-inline-fields">
                <label className="bucket-input-field">
                  <span>Insurance NCD (%)</span>
                  <select
                    value={activeItem.ncdPercent}
                    onChange={(event) =>
                      updateActiveItem({
                        ncdPercent: Number(event.target.value),
                        customInsuranceMyr: null,
                      })
                    }
                  >
                    {MALAYSIA_NCD_OPTIONS.map((ncd) => (
                      <option key={ncd} value={ncd}>
                        {ncd}% NCD
                      </option>
                    ))}
                  </select>
                </label>

                <label className="bucket-input-field">
                  <span>Est. monthly charging (RM)</span>
                  <input
                    type="number"
                    min="0"
                    max="20000"
                    step="10"
                    value={activeItem.monthlyChargingMyr}
                    onChange={(event) =>
                      updateActiveItem({
                        monthlyChargingMyr: Math.max(0, Number(event.target.value) || 0),
                      })
                    }
                  />
                </label>
              </div>

              <label className="bucket-checkbox-field">
                <input
                  type="checkbox"
                  checked={activeItem.includeWallConnector}
                  onChange={(event) =>
                    updateActiveItem({ includeWallConnector: event.target.checked })
                  }
                />
                <span>
                  Include Home Wall Connector &amp; installation (+{formatCurrency(3500)} est., eligible for RM2,500 tax relief through YA 2027)
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="bucket-analysis-stack">
          {/* Card 1: Personal Salary & Affordability Readiness */}
          <section className="bucket-analysis-card" aria-label="Recommended salary and your profile">
            <div className="bucket-card-head">
              <div>
                <h4>
                  <BadgeCheck size={16} aria-hidden="true" />
                  <span>Salary &amp; Affordability Check</span>
                </h4>
                <p>Compared against Malaysia bank DSR rules and your LifeCalc profile</p>
              </div>
              <span className="bucket-status-badge" data-tone={tierInfo.tone}>
                {tierInfo.text}
              </span>
            </div>

            <dl className="bucket-breakdown-list">
              <div>
                <dt>Comfortable net salary (20% car-loan rule)</dt>
                <dd>{formatCurrency(calc.recommendedSalaryComfortable)} / mo</dd>
              </div>
              <div>
                <dt>All-in comfortable salary (25% incl. insurance &amp; charging)</dt>
                <dd>{formatCurrency(calc.recommendedSalaryAllIn)} / mo</dd>
              </div>
              <div>
                <dt>Minimum bank approval salary (30% car DSR, low debt)</dt>
                <dd>{formatCurrency(calc.recommendedSalaryMinimum)} / mo</dd>
              </div>
              <div>
                <dt>Strict 1-year salary rule (car price ÷ 12)</dt>
                <dd>{formatCurrency(calc.recommendedSalaryAnnualRule)} / mo</dd>
              </div>
            </dl>

            <div className="bucket-profile-comparison">
              <div className="bucket-profile-head">
                <span>
                  <Wallet size={14} aria-hidden="true" />
                  <strong>Your Finance profile</strong>
                </span>
                {onEditBudget && (
                  <button type="button" className="timeline-inline-link" onClick={onEditBudget}>
                    Edit income &amp; budget
                  </button>
                )}
              </div>
              <dl className="bucket-breakdown-list compact">
                <div>
                  <dt>Your net monthly income</dt>
                  <dd>{formatCurrency(profile.netMonthlyIncome)}</dd>
                </div>
                <div>
                  <dt>Car loan share of your income</dt>
                  <dd>
                    {calc.carIncomeSharePercent !== null
                      ? `${calc.carIncomeSharePercent.toFixed(1)}%`
                      : 'Set monthly income'}
                  </dd>
                </div>
                <div>
                  <dt>Projected total DSR (incl. {formatCurrency(profile.existingMonthlyCommitments)} existing)</dt>
                  <dd>
                    {calc.projectedTotalDsrPercent !== null
                      ? `${calc.projectedTotalDsrPercent.toFixed(1)}% (bank limit ~60%)`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Liquid cash available vs upfront needed</dt>
                  <dd data-tone={calc.cashShortfall === 0 ? 'positive' : 'caution'}>
                    {calc.cashShortfall === 0
                      ? `Ready (+${formatCurrency(profile.liquidCash - calc.upfrontCashNeeded)} buffer)`
                      : `${formatCurrency(calc.cashShortfall)} short`}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          {/* Card 2: Malaysia Cost & Loan Breakdown */}
          <section className="bucket-analysis-card" aria-label="Total cost and monthly payment breakdown">
            <div className="bucket-card-head">
              <div>
                <h4>Total Cost &amp; Loan Breakdown</h4>
                <p>Upfront delivery cash, bank interest, and total ownership cost</p>
              </div>
            </div>

            <dl className="bucket-breakdown-list">
              <div>
                <dt>Vehicle base price{calc.paintPrice > 0 ? ` + ${calc.paint?.name}` : ''}</dt>
                <dd>{formatCurrency(calc.vehiclePrice)}</dd>
              </div>
              {calc.isTesla && (
                <>
                  <div>
                    <dt>Tesla order, delivery &amp; plate fees (RM1,000 + RM500 + RM200)</dt>
                    <dd>{formatCurrency(calc.statutoryAndOrderFees)}</dd>
                  </div>
                  <div>
                    <dt>Year 1 JPJ EV road tax ({calc.variant?.motorOutputKw} kW tier)</dt>
                    <dd>{formatCurrency(calc.annualRoadTax)}</dd>
                  </div>
                  <div>
                    <dt>Year 1 comprehensive EV insurance ({activeItem.ncdPercent}% NCD est.)</dt>
                    <dd>{formatCurrency(calc.annualInsurance)}</dd>
                  </div>
                  {calc.wallConnectorCost > 0 && (
                    <div>
                      <dt>Home Wall Connector &amp; installation</dt>
                      <dd>{formatCurrency(calc.wallConnectorCost)}</dd>
                    </div>
                  )}
                </>
              )}
              <div className="is-subtotal">
                <dt>Total cash needed upfront ({calc.downPaymentPercent}% down + OTR Year 1)</dt>
                <dd>{formatCurrency(calc.upfrontCashNeeded)}</dd>
              </div>
              <div>
                <dt>Loan principal financed</dt>
                <dd>{formatCurrency(calc.loanPrincipal)}</dd>
              </div>
              <div>
                <dt>
                  Total bank interest ({calc.tenureYears} yrs at {calc.flatInterestRatePercent.toFixed(2)}% flat, ~{calc.effectiveInterestRatePercent.toFixed(2)}% EIR)
                </dt>
                <dd>{formatCurrency(calc.totalLoanInterest)}</dd>
              </div>
              <div className="is-subtotal">
                <dt>Total acquisition cost (Down payment + Loan + Year 1 OTR)</dt>
                <dd>{formatCurrency(calc.totalCarAndLoanCost)}</dd>
              </div>
              <div>
                <dt>
                  Estimated {calc.tenureYears > 0 ? `${calc.tenureYears}-year` : '1-year'} total ownership (incl. renewal insurance, road tax &amp; charging)
                </dt>
                <dd>{formatCurrency(calc.totalLifetimeCostOverTenure)}</dd>
              </div>
            </dl>
          </section>

          {/* Card 3: Loan Approval & Ownership Timeline */}
          <section className="bucket-analysis-card" aria-label="Loan approval and delivery timeline">
            <div className="bucket-card-head">
              <div>
                <h4>
                  <Clock size={16} aria-hidden="true" />
                  <span>How Long Will It Take?</span>
                </h4>
                <p>Savings readiness, Malaysia bank loan approval, and delivery steps</p>
              </div>
            </div>

            <ol className="bucket-timeline-steps">
              <li>
                <strong>1. Save upfront cash ({formatCurrency(calc.upfrontCashNeeded)})</strong>
                <span>
                  {calc.cashShortfall === 0
                    ? `Your current liquid balance (${formatCurrency(profile.liquidCash)}) already covers the upfront cash.`
                    : calc.monthsToSaveUpfront !== null
                      ? `About ${calc.monthsToSaveUpfront} months saving ${formatCurrency(profile.monthlySurplus)}/mo surplus (target ${estimatedReadyMonth}).`
                      : `Current monthly surplus is RM0 or negative. Increase monthly cash flow to fund the ${formatCurrency(calc.cashShortfall)} shortfall.`}
                </span>
              </li>
              <li>
                <strong>2. Bank EV loan approval (24 to 48 hours)</strong>
                <span>
                  Typically 1 to 2 working days once full documents are submitted to Tesla partner banks (Maybank, RHB, AmBank, Hong Leong Bank). Up to 90% financing and 9-year tenure max.
                </span>
              </li>
              {calc.isTesla && (
                <li>
                  <strong>3. Home charger &amp; Tesla delivery (2 to 8 weeks)</strong>
                  <span>
                    Wallbox installation takes 1 day on an existing supply (no TNB approval needed). Only upgrading single-phase to three-phase via myTNB adds 21 to 55 working days.
                  </span>
                </li>
              )}
            </ol>

            {/* Forecast Action Bar */}
            <div className="bucket-forecast-action">
              <label className="bucket-month-field">
                <span>Target purchase month</span>
                <input
                  type="month"
                  min={firstMonth}
                  value={effectiveTargetMonth}
                  onChange={(event) => setTargetMonth(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="bucket-primary-btn"
                onClick={() => void handleAddToPlannedPurchases()}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>
                  {linkedPlanned
                    ? 'Update in Planned Purchases'
                    : 'Add upfront to Planned Purchases'}
                </span>
              </button>
            </div>
            {statusMessage && (
              <p className="bucket-status-msg" role="status">
                {statusMessage}
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Expandable Methodology & Research Notes */}
      <details className="bucket-methodology">
        <summary>
          <Info size={15} aria-hidden="true" />
          <span>Malaysia 2026 Tesla Model 3 research, required documents &amp; calculation assumptions</span>
        </summary>
        <div className="bucket-methodology-body">
          <p>
            <strong>Malaysia Pricing &amp; 2026 EV Tax Context:</strong> Full import and excise duty exemptions for CBU (imported) EVs expired on 31 Dec 2025. The 2026 Tesla Model 3 Malaysia lineup ranges from RM149,000 (Standard RWD) to RM232,000 (Performance AWD), excluding paint options, RM1,000 booking fee, RM500 admin/delivery fee, RM200 number plate fee, insurance, and annual JPJ kW-based road tax (RM280 for 208 kW RWD; RM335 for Long Range; RM765 for 340 kW Performance; Sabah/Sarawak rates are ~70% lower).
          </p>
          <p>
            <strong>Loan &amp; Salary Rules:</strong> Malaysian hire-purchase quotes commonly use flat interest (`Principal × Rate × Years`), while banks evaluate total Debt Service Ratio (Total Monthly Debt ÷ Net Monthly Income) against a typical 60% ceiling. Keeping the car installment under 20% of net monthly pay (and all-in car costs under 25%) prevents squeezing your monthly runway.
          </p>
          <p>
            <strong>Documents for 24–48h Bank Approval:</strong> MyKad, valid driving licence, latest 3 months payslips, latest 3 months bank statements, latest EPF statement (or tax return for self-employed), and Tesla Vehicle Sales Order.
          </p>
        </div>
      </details>

      <AppDrawer
        open={addOpen}
        title="Add bucket list goal"
        onClose={() => setAddOpen(false)}
        onSubmit={handleCreateGoal}
        className="finance-page"
        footer={<DrawerActions onCancel={() => setAddOpen(false)} label="Add to bucket list" />}
      >
        <div className="ui-fields">
          <label>
            <span>Goal name</span>
            <input
              required
              maxLength={120}
              placeholder="e.g. Dream watch or home upgrade"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
            />
          </label>
          <label>
            <span>Target price (RM)</span>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              placeholder="50000"
              value={newPrice}
              onChange={(event) => setNewPrice(event.target.value)}
            />
          </label>
          <label>
            <span>Down payment (%)</span>
            <input
              type="number"
              min="10"
              max="100"
              value={newDownPercent}
              onChange={(event) => setNewDownPercent(event.target.value)}
            />
          </label>
          <label>
            <span>Loan tenure (years)</span>
            <input
              type="number"
              min="1"
              max="9"
              value={newTenureYears}
              onChange={(event) => setNewTenureYears(event.target.value)}
            />
          </label>
          <label>
            <span>Flat interest rate (% p.a.)</span>
            <input
              type="number"
              min="0"
              max="20"
              step="0.1"
              value={newRatePercent}
              onChange={(event) => setNewRatePercent(event.target.value)}
            />
          </label>
        </div>
        {addError && <p role="alert">{addError}</p>}
      </AppDrawer>
    </section>
  );
}
