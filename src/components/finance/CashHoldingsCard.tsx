import { useEffect, useState } from 'react';
import { HoldingAccount } from './HoldingAccount';
import { HoldingRowActions } from './HoldingRowActions';
import { HoldingDragHandle, HoldingSortFeedback, SortableHoldingList, useHoldingSort } from './HoldingSort';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { CashHolding } from '@/src/types/finance';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import {
  calculatePortfolioAllocation,
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  getIncludedHoldings,
  isFixedDeposit,
} from '@/src/utils/yieldCalculator';

interface CashHoldingsCardProps {
  holdings: CashHolding[];
  includeEpf: boolean;
  onIncludeEpfChange: (includeEpf: boolean) => void;
  onChange: (update: LocalStorageUpdate<CashHolding[]>) => void;
}

function createHoldingId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `cash-place-${Date.now()}`;
}

export function CashHoldingsCard({ holdings, includeEpf, onIncludeEpfChange, onChange }: CashHoldingsCardProps) {
  const [viewMode, setViewMode] = useState<'compact' | 'detailed'>('compact');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [removedHolding, setRemovedHolding] = useState<{ holding: CashHolding; index: number } | null>(null);
  const hasEpf = holdings.some((holding) => holding.isEpf);
  const includedHoldings = getIncludedHoldings(holdings, includeEpf);
  const totalBalance = calculatePortfolioBalance(includedHoldings);
  const allocation = calculatePortfolioAllocation(holdings, includeEpf);

  const updateHolding = (index: number, nextHolding: CashHolding) => {
    const previousHolding = holdings[index];
    if (!previousHolding) return;
    const changedFields = (Object.keys(nextHolding) as Array<keyof CashHolding>)
      .filter((field) => nextHolding[field] !== previousHolding[field]);
    const updates = changedFields.reduce<Partial<CashHolding>>(
      (result, field) => ({ ...result, [field]: nextHolding[field] }),
      {},
    );
    onChange((currentHoldings) => currentHoldings.map((holding) => holding.id === previousHolding.id
      ? { ...holding, ...updates }
      : holding));
  };

  const addHolding = () => {
    const id = createHoldingId();
    setExpandedIds(current => new Set([...current, id]));
    onChange((currentHoldings) => [
      ...currentHoldings,
      {
        id,
        name: `Cash place ${currentHoldings.length + 1}`,
        balance: 0,
        annualRatePercent: 0,
        isEpf: false,
        fixedDepositTenureMonths: null,
      },
    ]);
  };

  const addFixedDeposit = () => {
    const id = createHoldingId();
    setExpandedIds(current => new Set([...current, id]));
    const placementDate = getLocalDateIso();
    onChange((currentHoldings) => [
      ...currentHoldings,
      {
        id,
        name: `Fixed deposit ${currentHoldings.filter(isFixedDeposit).length + 1}`,
        balance: 0,
        annualRatePercent: 0,
        isEpf: false,
        fixedDepositTenureMonths: 12,
        placementDate,
      },
    ]);
  };

  const addStock = () => {
    const id = createHoldingId();
    setExpandedIds(current => new Set([...current, id]));
    onChange((currentHoldings) => [
      ...currentHoldings,
      {
        id,
        name: `Stock / share ${currentHoldings.filter((holding) => holding.isStock).length + 1}`,
        balance: 0,
        annualRatePercent: 0,
        isEpf: false,
        isStock: true,
        fixedDepositTenureMonths: null,
        goalTag: 'investment',
      },
    ]);
  };

  const addEpfHolding = () => {
    const id = createHoldingId();
    setExpandedIds(current => new Set([...current, id]));
    onChange((currentHoldings) => [
      ...currentHoldings,
      {
        id,
        name: 'EPF',
        balance: 0,
        annualRatePercent: 0,
        isEpf: true,
        fixedDepositTenureMonths: null,
      },
    ]);
  };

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
          <p className="eyebrow">Your holdings</p>
          <h2 id="cash-holdings-title">Where your money is held</h2>
        </div>
        <div className="cash-holdings-controls">
          {hasEpf ? (
            <button
              className={includeEpf ? 'epf-include-toggle epf-include-toggle-active' : 'epf-include-toggle'}
              type="button"
              role="switch"
              aria-checked={includeEpf}
              onClick={() => onIncludeEpfChange(!includeEpf)}
            >
              <span className="epf-toggle-track" aria-hidden="true" />
              <span className="epf-toggle-copy">
                <strong>{includeEpf ? 'EPF included' : 'EPF excluded'}</strong>
                <small>Totals & forecast only</small>
              </span>
            </button>
          ) : (
            <button className="add-epf-button" type="button" onClick={addEpfHolding}>+ Add EPF</button>
          )}
          <button className="add-epf-button" type="button" onClick={addFixedDeposit}>+ Add FD</button>
          <button className="add-epf-button" type="button" onClick={addStock}>+ Add Stock/Share</button>
          <button className="add-holding-button" type="button" onClick={addHolding}>+ Add place</button>
        </div>
        <p className="cash-holdings-help">Choose Fixed deposit for money locked into a term. Stock/Share uses its current market value; future gains are not projected.</p>
      </div>

      {totalBalance > 0 ? (
        <div className="allocation-breakdown" aria-label="Portfolio allocation summary">
          <div
            className="allocation-bar"
            role="img"
            aria-label={`Portfolio allocation: flexible cash ${allocation.flexiblePercent.toFixed(1)}%, fixed deposits ${allocation.fixedDepositPercent.toFixed(1)}%, stocks and shares ${allocation.stockPercent.toFixed(1)}%, EPF ${allocation.epfPercent.toFixed(1)}%`}
          >
            {allocation.flexiblePercent > 0 ? (
              <div
                className="allocation-segment allocation-segment-flex"
                style={{ width: `${allocation.flexiblePercent}%` }}
                title={`Flexible Cash: ${formatCurrency(allocation.flexibleBalance)} (${allocation.flexiblePercent.toFixed(1)}%)`}
              />
            ) : null}
            {allocation.fixedDepositPercent > 0 ? (
              <div
                className="allocation-segment allocation-segment-fd"
                style={{ width: `${allocation.fixedDepositPercent}%` }}
                title={`Fixed Deposits: ${formatCurrency(allocation.fixedDepositBalance)} (${allocation.fixedDepositPercent.toFixed(1)}%)`}
              />
            ) : null}
            {allocation.stockPercent > 0 ? (
              <div
                className="allocation-segment allocation-segment-stock"
                style={{ width: `${allocation.stockPercent}%` }}
                title={`Stocks / Shares: ${formatCurrency(allocation.stockBalance)} (${allocation.stockPercent.toFixed(1)}%)`}
              />
            ) : null}
            {allocation.epfPercent > 0 ? (
              <div
                className="allocation-segment allocation-segment-epf"
                style={{ width: `${allocation.epfPercent}%` }}
                title={`EPF: ${formatCurrency(allocation.epfBalance)} (${allocation.epfPercent.toFixed(1)}%)`}
              />
            ) : null}
          </div>
          <div className="allocation-legend">
            {allocation.flexiblePercent > 0 ? (
              <span className="legend-item legend-item-flex">
                <span className="legend-dot" aria-hidden="true" />
                <span>Flexible: <strong>{allocation.flexiblePercent.toFixed(0)}%</strong> ({formatCurrency(allocation.flexibleBalance)})</span>
              </span>
            ) : null}
            {allocation.fixedDepositPercent > 0 ? (
              <span className="legend-item legend-item-fd">
                <span className="legend-dot" aria-hidden="true" />
                <span>FDs: <strong>{allocation.fixedDepositPercent.toFixed(0)}%</strong> ({formatCurrency(allocation.fixedDepositBalance)})</span>
              </span>
            ) : null}
            {allocation.stockPercent > 0 ? (
              <span className="legend-item legend-item-stock">
                <span className="legend-dot" aria-hidden="true" />
                <span>Stocks/Shares: <strong>{allocation.stockPercent.toFixed(0)}%</strong> ({formatCurrency(allocation.stockBalance)})</span>
              </span>
            ) : null}
            {allocation.epfPercent > 0 ? (
              <span className="legend-item legend-item-epf">
                <span className="legend-dot" aria-hidden="true" />
                <span>EPF: <strong>{allocation.epfPercent.toFixed(0)}%</strong> ({formatCurrency(allocation.epfBalance)})</span>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="view-mode-bar">
        <div className="view-mode-toggle" role="group" aria-label="Holdings view mode">
          <button
            type="button"
            className={viewMode === 'compact' ? 'view-mode-btn view-mode-btn-active' : 'view-mode-btn'}
            aria-pressed={viewMode === 'compact'}
            onClick={() => setViewMode('compact')}
          >
            <span>💰 Compact Balances</span>
            <small>Amount focus</small>
          </button>
          <button
            type="button"
            className={viewMode === 'detailed' ? 'view-mode-btn view-mode-btn-active' : 'view-mode-btn'}
            aria-pressed={viewMode === 'detailed'}
            onClick={() => setViewMode('detailed')}
          >
            <span>⚙️ Full Details</span>
            <small>Rates & tenures</small>
          </button>
        </div>
      </div>

      {viewMode === 'compact' ? (
        <div className="compact-amounts-ledger">
          <div className="compact-ledger-toolbar">
            <span>Balance overview <small>{holdings.length} {holdings.length === 1 ? 'account' : 'accounts'}</small></span>
            <small>Drag handles to reorder · Edit balances inline · Account actions in ⋯</small>
          </div>
          <div ref={attachCompactRoot} className="compact-ledger-content holding-sort-root" role="region" aria-label="Cash holdings" data-sorting={compactSort.preview ? 'true' : undefined}>
            <table className="compact-ledger-table" role="table" aria-label="Cash holdings balances">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader" className="col-name">Account / allocation</th>
                  <th scope="col" role="columnheader" className="col-balance">Balance / daily yield</th>
                  <th scope="col" role="columnheader" className="col-actions" aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {holdings.map((holding, index) => {
                  const isFd = isFixedDeposit(holding);
                  const isStock = holding.isStock === true;
                  const holdingName = holding.name.trim() || `Account ${index + 1}`;
                  const percentShare = totalBalance > 0 && (!holding.isEpf || includeEpf) ? (holding.balance / totalBalance) * 100 : 0;
                  const dailyEarns = calculatePortfolioDailyInterest([holding]);
                  return (
                    <tr role="row" key={holding.id} className="compact-row" {...compactSort.rowProps(holding.id)}>
                      <td role="cell" className="col-name">
                        <div className="compact-account">
                          <HoldingDragHandle sort={compactSort} id={holding.id} />
                          <div className="compact-account-copy">
                            <input aria-label={`Account ${index + 1} name`} title={holdingName} type="text" className="compact-name-input"
                              value={holding.name} onChange={event => updateHolding(index, { ...holding, name: event.target.value })} placeholder="Account name" />
                            <div className="compact-account-meta">
                              <span className={`compact-type-badge ${holding.isEpf ? 'badge-epf' : isStock ? 'badge-stock' : isFd ? 'badge-fd' : 'badge-flex'}`}>
                                {holding.isEpf ? 'EPF' : isStock ? 'Stock/Share' : isFd ? `FD ${holding.fixedDepositTenureMonths}M` : 'Flexible'}
                              </span>
                              <span>{holding.isEpf && !includeEpf ? 'Excluded from totals' : `${percentShare.toFixed(1)}% share`}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td role="cell" className="col-balance">
                        <div className={`compact-balance-group ${String(holding.balance).length > 10 ? 'compact-balance-large' : ''}`}>
                          <div className="compact-balance-input-wrap">
                            <span className="compact-currency-prefix">RM</span>
                            <input aria-label={`${holdingName} balance`} type="number" inputMode="decimal" className="compact-balance-input"
                              value={holding.balance === 0 ? '' : holding.balance} placeholder="0" step={100} min={0}
                              onChange={event => updateHolding(index, { ...holding, balance: Number.parseFloat(event.target.value) || 0 })} />
                          </div>
                          <span className="compact-yield-text">
                            {isStock ? 'Market value' : <><span>+{formatCurrency(dailyEarns)}/day</span><small>{holding.annualRatePercent}% p.a.</small></>}
                          </span>
                        </div>
                      </td>
                      <td role="cell" className="col-actions">
                        <HoldingRowActions name={holdingName} canMoveUp={index > 0} canMoveDown={index < holdings.length - 1} canRemove={holdings.length > 1}
                          onMove={direction => moveHolding(index, direction)} onRemove={() => removeHolding(index)} />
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
      ) : (
        <div className="detailed-accounts">
          <div className="accounts-toolbar"><span>Drag handles to reorder within each category · Edit balances inline · Open an account for all details</span><div>
            <button type="button" className="section-add-btn" onClick={() => setExpandedIds(new Set(holdings.map(h => h.id)))}>Expand all</button>
            <button type="button" className="section-add-btn" onClick={() => setExpandedIds(new Set())}>Collapse all</button>
          </div></div>
          {[
            { key: 'flex', title: 'Flexible & Liquid Cash', filter: (h: CashHolding) => !h.isEpf && !h.isStock && !isFixedDeposit(h), add: addHolding, label: '+ Add Cash Place' },
            { key: 'fd', title: 'Fixed Deposits', filter: isFixedDeposit, add: addFixedDeposit, label: '+ Add Fixed Deposit' },
            { key: 'stock', title: 'Stocks / Shares', filter: (h: CashHolding) => h.isStock === true, add: addStock, label: '+ Add Stock/Share' },
            { key: 'epf', title: 'EPF · Retirement', filter: (h: CashHolding) => h.isEpf, add: addEpfHolding, label: '+ Add EPF' },
          ].map(group => {
            const accounts = holdings.map((holding, index) => ({ holding, index })).filter(({ holding }) => group.filter(holding));
            return <section className={'holdings-section category-' + group.key} key={group.key} aria-label={group.title}>
              <div className="holdings-section-header"><div className="section-title-group"><h3>{group.title}</h3><span className="section-badge">{accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}</span></div>
                <button type="button" className="section-add-btn" onClick={group.add}>{group.label}</button></div>
              <SortableHoldingList holdings={accounts.map(({ holding }) => holding)} onReorder={reorderHolding}>{sort => accounts.map(({ holding, index }) => <HoldingAccount key={holding.id} holding={holding} includeEpf={includeEpf} sort={sort}
                expanded={expandedIds.has(holding.id)} onToggle={() => setExpandedIds(current => { const next = new Set(current); if (next.has(holding.id)) next.delete(holding.id); else next.add(holding.id); return next; })}
                onUpdate={next => updateHolding(index, next)} canMoveUp={index > 0} canMoveDown={index < holdings.length - 1} canRemove={holdings.length > 1}
                onMove={direction => moveHolding(index, direction)} onRemove={() => removeHolding(index)}
              />)}</SortableHoldingList>
              {!accounts.length && <p className="account-note">No accounts yet.</p>}
            </section>;
          })}
        </div>
      )}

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
