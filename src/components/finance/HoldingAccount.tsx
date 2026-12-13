import { HoldingEditor } from './HoldingEditor';
import { WorkflowButton } from '@/src/components/finance/FinanceWorkflowContext';
import { HoldingDragHandle } from './HoldingSort';
import type { HoldingSort } from './HoldingSort';
import { HoldingRowActions } from './HoldingRowActions';
import { Pencil } from 'lucide-react';
import type { CashHolding } from '@/src/types/finance';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { calculateDailyInterest, calculateFixedDepositMaturityInterest, calculateFixedDepositMaturityValue, getFixedDepositDates, isFixedDeposit } from '@/src/utils/yieldCalculator';

interface Props {
  capitalAsOfMonth?:string;
  holding: CashHolding;
  expanded: boolean;
  includeEpf: boolean;
  includeStock?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
  sort: HoldingSort;
  onToggle: () => void;
  onUpdate: (holding: CashHolding) => void | Promise<unknown>;
  onMove: (direction: 'up' | 'down') => void;
  onRemove: () => void;
}



export function HoldingAccount({ holding, expanded, includeEpf, includeStock = true, canMoveUp, canMoveDown, canRemove, sort,capitalAsOfMonth,
  onToggle, onUpdate, onMove, onRemove }: Props) {
  const fd = isFixedDeposit(holding);
  const stock = holding.isStock === true;
  const name = holding.name.trim() || 'Unnamed account';
  const category = holding.isEpf ? 'epf' : stock ? 'stock' : fd ? 'fd' : 'flex';
  const dates = fd ? getFixedDepositDates(holding) : null;
  const type = holding.isEpf ? 'Retirement · EPF' : stock ? 'Stock / share' : fd ? `Fixed deposit · ${holding.fixedDepositTenureMonths}M` : 'Flexible cash';
  const status = holding.isEpf ? (includeEpf ? 'Included in totals & forecast' : 'Excluded from totals & forecast')
    : stock ? (includeStock ? 'Market value · no assumed gains' : 'Excluded from totals & forecast')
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
      <div className="account-workflow-actions">{fd&&holding.balance>0&&<WorkflowButton request={{kind:'fd_mature',sourceId:holding.id}}>Receive maturity</WorkflowButton>}{stock&&<><WorkflowButton request={{kind:'stock_buy',sourceId:holding.id}}>Buy investment</WorkflowButton><WorkflowButton request={{kind:'stock_sell',sourceId:holding.id}} disabled={holding.balance<=0}>Sell investment</WorkflowButton></>}</div>
      <div className="account-summary">
        <HoldingDragHandle sort={sort} id={holding.id} />
        <button type="button" className="account-expand" aria-expanded={expanded} aria-haspopup="dialog" aria-label={`${expanded ? 'Close' : 'Edit'} ${name}`} onClick={onToggle}>
          <span className="account-name" title={name}>{name}</span>
          <span className="account-meta">
            <span className={`compact-type-badge badge-${category}`}>{type}</span>
            {stock && holding.recurringInvestment && <span className="holding-recurring-tag">Recurring investment · 定投</span>}
            <span className="account-status">{status}</span>
          </span>
        </button>
        <button type="button" className="account-balance account-balance-display" aria-label={`Edit ${name} balance`} onClick={onToggle}>
          <span>{fd ? 'Principal' : stock ? 'Market value' : 'Balance'}</span>
          <strong>{formatCurrency(holding.balance)}</strong>
          <small className="account-balance-meta">
            {stock ? 'Gains not projected' : `${holding.annualRatePercent.toFixed(2)}% p.a.${dates ? ` · +${formatCurrency(calculateFixedDepositMaturityInterest(holding))} /entire term · ${formatCurrency(calculateFixedDepositMaturityValue(holding))} at maturity` : ` · +${formatCurrency(calculateDailyInterest(holding.balance, holding.annualRatePercent))}/day`}`}
          </small>
        </button>
        <div className="account-row-end">
          <button type="button" className="account-edit" aria-haspopup="dialog" aria-expanded={expanded} aria-label={`Edit ${name} account`} onClick={onToggle}><Pencil size={15} aria-hidden="true" /></button>
          <HoldingRowActions name={name} canMoveUp={canMoveUp} canMoveDown={canMoveDown} canRemove={canRemove} onMove={onMove} onRemove={onRemove} conversions={conversions} />
        </div>
      </div>
      {expanded && <HoldingEditor capitalAsOfMonth={capitalAsOfMonth} holding={holding} onClose={onToggle} onSave={onUpdate} />}

    </article>
  );
}
