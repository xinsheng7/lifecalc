import { EyeOff } from 'lucide-react';
import { HoldingEditor } from './HoldingEditor';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { WorkflowButton } from '@/src/components/finance/FinanceWorkflowContext';
import { useEffect, useState } from 'react';
import { HoldingRowActions } from './HoldingRowActions';
import { AddHoldingMenu } from './AddHoldingMenu';
import { HoldingDragHandle, HoldingSortFeedback, useHoldingSort } from './HoldingSort';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { CashHolding } from '@/src/types/finance';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import {
  calculateFixedDepositMaturityInterest,
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  formatFixedDepositMaturityBadge,
  getIncludedHoldings,
  isFixedDeposit,
} from '@/src/utils/yieldCalculator';

interface CashHoldingsCardProps {
  capitalAsOfMonth?:string;
  holdings: CashHolding[];
  includeEpf: boolean;
  includeStock?: boolean;
  onInclusionChange?: (includeEpf: boolean, includeStock: boolean) => void;
  onIncludeEpfChange: (includeEpf: boolean) => void;
  onChange: (update: LocalStorageUpdate<CashHolding[]>) => void | Promise<unknown>;
}

function createHoldingId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `cash-place-${Date.now()}`;
}

export function CashHoldingsCard({ holdings, includeEpf, includeStock = true, onInclusionChange, onIncludeEpfChange, onChange,capitalAsOfMonth }: CashHoldingsCardProps) {
  const [removedHolding, setRemovedHolding] = useState<{ holding: CashHolding; index: number } | null>(null);
  const [newHolding,setNewHolding]=useState<CashHolding|null>(null);
  const [editingId,setEditingId]=useState<string|null>(null);
  const hasEpf = holdings.some((holding) => holding.isEpf);
  const includedHoldings = getIncludedHoldings(holdings, includeEpf, includeStock);
  const totalBalance = calculatePortfolioBalance(includedHoldings);

  const updateHolding = (index: number, nextHolding: CashHolding) => {
    const previousHolding = holdings[index];
    if (!previousHolding) return;
    const changedFields = (Object.keys(nextHolding) as Array<keyof CashHolding>)
      .filter((field) => nextHolding[field] !== previousHolding[field]);
    const updates = changedFields.reduce<Partial<CashHolding>>(
      (result, field) => ({ ...result, [field]: nextHolding[field] }),
      {},
    );
    return onChange((currentHoldings) => currentHoldings.map((holding) => holding.id === previousHolding.id
      ? { ...holding, ...updates }
      : holding));
  };

  const add = (type:'cash'|'fd'|'stock'|'epf') => setNewHolding({id:createHoldingId(),name:type==='fd'?'Fixed deposit':type==='stock'?'Stock / share':type==='epf'?'EPF':'Cash account',balance:0,annualRatePercent:0,isEpf:type==='epf',isStock:type==='stock',fixedDepositTenureMonths:type==='fd'?12:null,...(type==='fd'?{placementDate:getLocalDateIso()}:{}),goalTag:type==='stock'?'investment':'general'});
  const addHolding=()=>add('cash'),addFixedDeposit=()=>add('fd'),addStock=()=>add('stock'),addEpfHolding=()=>add('epf');

  const removeHolding = (index: number) => {
    if (holdings.length === 1) return;
    const holding = holdings[index];
    if (!holding) return;
    setRemovedHolding({ holding, index });
    onChange((currentHoldings) => currentHoldings.length > 1
      ? currentHoldings.filter((item) => item.id !== holding.id)
      : currentHoldings);
  };

  useEffect(() => {
    if (!removedHolding) return;
    const timeout = window.setTimeout(() => setRemovedHolding(null), 8_000);
    return () => window.clearTimeout(timeout);
  }, [removedHolding]);

  const undoRemoveHolding = () => {
    if (!removedHolding) return;
    onChange((currentHoldings) => {
      if (currentHoldings.some((holding) => holding.id === removedHolding.holding.id)) return currentHoldings;
      const nextHoldings = [...currentHoldings];
      nextHoldings.splice(Math.min(removedHolding.index, nextHoldings.length), 0, removedHolding.holding);
      return nextHoldings;
    });
    setRemovedHolding(null);
  };

  const moveHolding = (index: number, direction: 'up' | 'down') => {
    const holdingId = holdings[index]?.id;
    if (!holdingId) return;
    onChange((currentHoldings) => {
      const currentIndex = currentHoldings.findIndex((holding) => holding.id === holdingId);
      const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
      if (currentIndex < 0 || targetIndex < 0 || targetIndex >= currentHoldings.length) return currentHoldings;
      const nextHoldings = [...currentHoldings];
      const [moved] = nextHoldings.splice(currentIndex, 1);
      nextHoldings.splice(targetIndex, 0, moved);
      return nextHoldings;
    });
  };

  const reorderHolding = (draggedId: string, targetId: string) => {
    onChange((currentHoldings) => {
      const sourceIndex = currentHoldings.findIndex((holding) => holding.id === draggedId);
      const targetIndex = currentHoldings.findIndex((holding) => holding.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return currentHoldings;
      const nextHoldings = [...currentHoldings];
      const [movedHolding] = nextHoldings.splice(sourceIndex, 1);
      nextHoldings.splice(targetIndex, 0, movedHolding);
      return nextHoldings;
    });
  };
  const [attachCompactRoot, compactSort] = useHoldingSort(holdings, reorderHolding);

  return (
    <section className="cash-holdings-card" aria-labelledby="cash-holdings-title">
      <div className="cash-holdings-heading">
        <div className="cash-holdings-title">
          <h2 id="cash-holdings-title">Your holdings <span className="holdings-account-count">{holdings.length} {holdings.length===1?'account':'accounts'}</span></h2>
          <p className="cash-holdings-help">Fixed deposits are locked terms; stocks use current market value with no projected gains.</p>
        </div>
        <div className="cash-holdings-controls">
          <fieldset className="holding-inclusion"><legend>Include in totals &amp; forecast</legend><div className="holding-inclusion-options">
            {([
              { id: 'no-epf', label: 'Exclude EPF', short: 'No EPF', epf: false, stock: true },
              { id: 'cash-fd', label: 'Exclude EPF & stocks', short: 'Cash + FD', epf: false, stock: false },
              { id: 'all', label: 'Include all', short: 'All assets', epf: true, stock: true },
            ] as const).map(option => <label key={option.id}><input type="radio" name="holding-inclusion" aria-label={option.label} checked={includeEpf === option.epf && includeStock === option.stock} onChange={() => onInclusionChange ? onInclusionChange(option.epf, option.stock) : onIncludeEpfChange(option.epf)} /><span>{option.short}</span></label>)}
          </div></fieldset>
          <AddHoldingMenu hasEpf={hasEpf} onAddEpf={addEpfHolding} onAddFd={addFixedDeposit} onAddStock={addStock} onAddCash={addHolding} />
        </div>
      </div>

<div className="account-workflow-actions"><WorkflowButton request={{kind:'fd_place'}}>Place fixed deposit</WorkflowButton><WorkflowButton request={{kind:'stock_buy'}}>Buy investment</WorkflowButton><WorkflowButton request={{kind:'stock_sell'}}>Sell investment</WorkflowButton></div>
        <div className="compact-amounts-ledger">
          <div ref={attachCompactRoot} className="compact-ledger-content holding-sort-root" role="region" aria-label="Cash holdings" data-sorting={compactSort.preview ? 'true' : undefined}>
            <table className="compact-ledger-table" role="table" aria-label="Cash holdings balances">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader" className="col-name">Account / allocation</th>
                  <th scope="col" role="columnheader" className="col-balance">Balance / yield</th>
                  <th scope="col" role="columnheader" className="col-actions" aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {holdings.map((holding, index) => {
                  const isFd = isFixedDeposit(holding);
                  const isStock = holding.isStock === true;
                  const holdingName = holding.name.trim() || `Account ${index + 1}`;
                  const excluded = (holding.isEpf && !includeEpf) || (isStock && !includeStock);
                  const percentShare = totalBalance > 0 && !excluded ? (holding.balance / totalBalance) * 100 : 0;
                  const dailyEarns = calculatePortfolioDailyInterest([holding]);
                  const fdTermInterest = isFd ? calculateFixedDepositMaturityInterest(holding) : 0;
                  const fdBadge = isFd ? formatFixedDepositMaturityBadge(holding) : null;
                  const convert = (patch: Partial<CashHolding>) => updateHolding(index, {...holding,...patch});
                  const conversions = holding.isEpf ? [] : [
                    ...(!isFd ? [{label:'Convert to FD',onSelect:()=>convert({isStock:false,fixedDepositTenureMonths:12,placementDate:holding.placementDate||getLocalDateIso()})}] : []),
                    ...(isFd||isStock ? [{label:'Convert to flexible cash',onSelect:()=>convert({isStock:false,fixedDepositTenureMonths:null,placementDate:null})}] : []),
                    ...(!isStock ? [{label:'Convert to stock/share',onSelect:()=>convert({isStock:true,fixedDepositTenureMonths:null,annualRatePercent:0,placementDate:null,goalTag:'investment'})}] : []),
                  ];
                  return (
                    <tr role="row" key={holding.id} className={`compact-row${excluded ? ' is-excluded' : ''}`} data-excluded={excluded ? 'true' : undefined} {...compactSort.rowProps(holding.id)}>
                      <td role="cell" className="col-name">
                        <div className="compact-account">
                          <HoldingDragHandle sort={compactSort} id={holding.id} />
                          <div className="compact-account-copy">
                            <span className={`compact-type-badge ${holding.isEpf ? 'badge-epf' : isStock ? 'badge-stock' : isFd ? 'badge-fd' : 'badge-flex'}`}>
                              {holding.isEpf ? 'EPF' : isStock ? 'Stock/Share' : isFd ? `FD ${holding.fixedDepositTenureMonths}M` : 'Flexible'}
                            </span>
                            <div className="compact-account-heading">
                              <button type="button" className="compact-account-name ui-ghost" aria-label={`Edit ${holdingName}`} onClick={()=>setEditingId(holding.id)}>{holdingName}</button>
                              {fdBadge && (
                                <InfoTooltip
                                  label={`${holdingName}: ${fdBadge.tooltip}`}
                                  explanation={fdBadge.tooltip}
                                  trigger={fdBadge.shortLabel}
                                  className={`compact-fd-maturity-tip${fdBadge.isMaturedOrDue ? ' is-matured' : ''}`}
                                />
                              )}
                            </div>
                            <div className="compact-account-meta">
                              {excluded ? (
                                <span className="compact-excluded-badge">
                                  <EyeOff size={11} aria-hidden="true" />
                                  Excluded from totals
                                </span>
                              ) : (
                                <span>{`${percentShare.toFixed(1)}% share`}</span>
                              )}
                              {isStock&&holding.recurringInvestment&&<span className="holding-recurring-tag">Recurring investment · 定投</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td role="cell" className="col-balance">
                        <div className={`compact-balance-group ${String(holding.balance).length > 10 ? 'compact-balance-large' : ''}`}>
                          <button type="button" className="compact-account-amount ui-ghost" onClick={()=>setEditingId(holding.id)} aria-label={`Edit ${holdingName} balance`}>{formatCurrency(holding.balance)}</button>
                          <span className={`compact-yield-text${isStock ? ' compact-market-label' : ''}`}>
                            {isStock ? 'Market value' : isFd ? <><span>+{formatCurrency(fdTermInterest)} /entire term</span><small>{holding.annualRatePercent}% p.a.</small></> : <><span>+{formatCurrency(dailyEarns)}/day</span><small>{holding.annualRatePercent}% p.a.</small></>}
                          </span>
                          <div className="account-workflow-actions compact-account-workflows">
                            {isFd&&holding.balance>0&&<WorkflowButton request={{kind:'fd_mature',sourceId:holding.id}}>Receive maturity</WorkflowButton>}
                            {isStock&&<><WorkflowButton request={{kind:'stock_buy',sourceId:holding.id}}>Buy investment</WorkflowButton><WorkflowButton request={{kind:'stock_sell',sourceId:holding.id}} disabled={holding.balance<=0}>Sell investment</WorkflowButton></>}
                          </div>
                        </div>
                      </td>
                      <td role="cell" className="col-actions">
                        <HoldingRowActions name={holdingName} canMoveUp={index > 0} canMoveDown={index < holdings.length - 1} canRemove={holdings.length > 1}
                          onMove={direction => moveHolding(index, direction)} onRemove={() => removeHolding(index)} conversions={conversions} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot role="rowgroup">
                <tr role="row" className="compact-total-row">
                  <td role="cell" className="compact-total-label">Total portfolio balance</td>
                  <td role="cell" colSpan={2} className="compact-total-value">
                    <strong>{formatCurrency(totalBalance)}</strong>
                    <span>+{formatCurrency(calculatePortfolioDailyInterest(includedHoldings))}/day</span>
                  </td>
                </tr>
              </tfoot>
            </table>
            <HoldingSortFeedback sort={compactSort} />
          </div>
        </div>
      {newHolding && <HoldingEditor capitalAsOfMonth={capitalAsOfMonth} holding={newHolding} isNew onClose={()=>setNewHolding(null)} onSave={next=>onChange(current=>[...current,next])}/>}
      {editingId && holdings.find(item=>item.id===editingId) && <HoldingEditor capitalAsOfMonth={capitalAsOfMonth} holding={holdings.find(item=>item.id===editingId)!} onClose={()=>setEditingId(null)} onSave={next=>updateHolding(holdings.findIndex(item=>item.id===editingId),next)}/>}
      {removedHolding ? (
        <UndoNotice
          message={`Removed ${removedHolding.holding.name || 'cash place'}.`}
          onUndo={undoRemoveHolding}
          onDismiss={() => setRemovedHolding(null)}
        />
      ) : null}
    </section>
  );
}


