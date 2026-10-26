import { HoldingDragHandle } from './HoldingSort';
import type { HoldingSort } from './HoldingSort';
import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import { HoldingRowActions } from './HoldingRowActions';
import type { CashHolding, GoalTag } from '@/src/types/finance';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { calculateDailyInterest, calculatePortfolioDailyInterest, calculateFixedDepositMaturityValue, getFixedDepositDates, isFixedDeposit } from '@/src/utils/yieldCalculator';

interface Props {
  holding: CashHolding;
  expanded: boolean;
  includeEpf: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
  sort: HoldingSort;
  onToggle: () => void;
  onUpdate: (holding: CashHolding) => void;
  onMove: (direction: 'up' | 'down') => void;
  onRemove: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function HoldingAccount({ holding, expanded, includeEpf, canMoveUp, canMoveDown, canRemove, sort,
  onToggle, onUpdate, onMove, onRemove }: Props) {
  const fd = isFixedDeposit(holding);
  const stock = holding.isStock === true;
  const name = holding.name.trim() || 'Unnamed account';
  const category = holding.isEpf ? 'epf' : stock ? 'stock' : fd ? 'fd' : 'flex';
  const dates = fd ? getFixedDepositDates(holding) : null;
  const type = holding.isEpf ? 'Retirement · EPF' : stock ? 'Stock / share' : fd ? `Fixed deposit · ${holding.fixedDepositTenureMonths}M` : 'Flexible cash';
  const status = holding.isEpf ? (includeEpf ? 'Included in totals & forecast' : 'Excluded from totals & forecast')
    : stock ? 'Market value · no assumed gains'
    : dates ? (dates.daysUntilMaturity <= 0 ? 'Matured · no renewal assumed' : `${dates.daysUntilMaturity} days to maturity`) : 'Available for spending & runway';
  const update = (patch: Partial<CashHolding>) => onUpdate({ ...holding, ...patch });
  const convert = (patch: Partial<CashHolding>) => {
    update(patch);
    // Conversion can move the account into a different section and remount it.
    requestAnimationFrame(() => document.getElementById(`holding-account-${holding.id}`)?.querySelector<HTMLButtonElement>('.compact-actions-trigger')?.focus());
  };
  const conversions = holding.isEpf ? [] : [
    ...(!fd ? [{ label: 'Convert to FD', onSelect: () => convert({ isStock: false, fixedDepositTenureMonths: 12, placementDate: holding.placementDate || getLocalDateIso() }) }] : []),
    ...(fd || stock ? [{ label: 'Convert to flexible cash', onSelect: () => convert({ isStock: false, fixedDepositTenureMonths: null, placementDate: null }) }] : []),
    ...(!stock ? [{ label: 'Convert to stock/share', onSelect: () => convert({ isStock: true, fixedDepositTenureMonths: null, annualRatePercent: 0, placementDate: null, goalTag: 'investment' }) }] : []),
  ];
  return (
    <article id={`holding-account-${holding.id}`} className={`holding-account account-${category}`} {...sort.rowProps(holding.id)}>
      <div className="account-summary">
        <HoldingDragHandle sort={sort} id={holding.id} />
        <button type="button" className="account-expand" aria-expanded={expanded} aria-controls={`account-details-${holding.id}`} onClick={onToggle}>
          <span className="account-name" title={name}>{name}</span>
          <span className={`compact-type-badge badge-${category}`}>{type}</span>
          <span className="account-status">{status}</span>
          <span className="account-chevron" aria-hidden="true">{expanded ? '−' : '+'}</span>
          <span className="sr-only">{expanded ? 'Collapse' : 'Edit details'}</span>
        </button>
        <NumberInput id={`holding-${holding.id}-balance`} label={fd ? 'Principal' : stock ? 'Market value' : 'Balance'} value={holding.balance}
          onChange={balance => update({ balance })} prefix="RM" step={0.01} className="account-balance" />
        <div className="account-yield">
          <span>{stock ? 'Valuation' : `${holding.annualRatePercent.toFixed(2)}% p.a.`}</span>
          <strong>{stock ? 'No forecast gains' : dates ? formatCurrency(calculateFixedDepositMaturityValue(holding)) : `${formatCurrency(calculateDailyInterest(holding.balance, holding.annualRatePercent))}/day`}</strong>
          {dates && <><small>at maturity</small><small className="account-accrual">{formatCurrency(calculatePortfolioDailyInterest([holding]))}/day accrual</small></>}
        </div>
        <HoldingRowActions name={name} canMoveUp={canMoveUp} canMoveDown={canMoveDown} canRemove={canRemove} onMove={onMove} onRemove={onRemove} conversions={conversions} />
      </div>
      <div id={`account-details-${holding.id}`} hidden={!expanded} className="account-details">
        <TextInput id={`holding-${holding.id}-name`} label="Account name" value={holding.name} onChange={name => update({ name })} />
        {!stock && <NumberInput id={`holding-${holding.id}-yield`} label={holding.isEpf ? 'Annual dividend assumption' : 'Annual yield'} value={holding.annualRatePercent} onChange={annualRatePercent => update({ annualRatePercent })} suffix="% p.a." step={0.01} />}
        <div className="input-group">
          <label className="input-label" htmlFor={`holding-${holding.id}-goal`}>Purpose</label>
          <span className="input-control"><select id={`holding-${holding.id}-goal`} value={holding.goalTag || 'general'} onChange={event => update({ goalTag: event.target.value as GoalTag })}>
            <option value="general">General</option><option value="emergency">Emergency</option><option value="sinking_fund">Sinking fund</option><option value="investment">Investment</option>
          </select></span>
        </div>
        {fd && <>
          <NumberInput id={`holding-${holding.id}-tenure`} label="FD tenure" value={holding.fixedDepositTenureMonths ?? 12} onChange={fixedDepositTenureMonths => update({ fixedDepositTenureMonths })} suffix="months" min={1} integer step={1} />
          <div className="input-group"><label className="input-label" htmlFor={`holding-${holding.id}-placement`}>Placement date</label>
            <span className="input-control"><input type="date" id={`holding-${holding.id}-placement`} value={holding.placementDate || ''} onChange={event => update({ placementDate: event.target.value || null })} /></span>
          </div>
          <dl className="account-maturity"><div><dt>Maturity date</dt><dd>{dateFormatter.format(dates!.maturity)}</dd></div><div><dt>Expected maturity value</dt><dd>{formatCurrency(calculateFixedDepositMaturityValue(holding))}</dd></div></dl>
          <p className="account-note">Simple interest for the full entered term. {holding.placementDate ? 'Uses your actual placement date.' : 'No placement date saved; assumes today.'} No automatic renewal. Convert a redeemed deposit to flexible cash when its payout is received.</p>
        </>}
        {holding.isEpf && <p className="account-note">Retirement savings are never counted as liquid cash, purchase funding or emergency runway. The EPF toggle controls inclusion in portfolio totals, yield metrics and growth projections. Dividend yield is an estimate.</p>}
        {stock && <p className="account-note">Enter the current market value. Shares are excluded from liquid cash and purchase funding. No interest or market gains are projected.</p>}
      </div>
    </article>
  );
}
