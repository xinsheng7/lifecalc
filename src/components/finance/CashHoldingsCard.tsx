import { useEffect, useState } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { CashHolding, GoalTag } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import {
  calculateDailyInterest,
  calculateFixedDepositMaturityValue,
  calculatePortfolioAllocation,
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioNextTwelveMonthsInterest,
  calculateWeightedAnnualRate,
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

function getLocalDateIso() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function CashHoldingsCard({ holdings, includeEpf, onIncludeEpfChange, onChange }: CashHoldingsCardProps) {
  const [viewMode, setViewMode] = useState<'compact' | 'detailed'>('compact');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [removedHolding, setRemovedHolding] = useState<{ holding: CashHolding; index: number } | null>(null);
  const hasEpf = holdings.some((holding) => holding.isEpf);
  const includedHoldings = getIncludedHoldings(holdings, includeEpf);
  const totalBalance = calculatePortfolioBalance(includedHoldings);
  const nextTwelveMonthsInterest = calculatePortfolioNextTwelveMonthsInterest(includedHoldings);
  const weightedRate = calculateWeightedAnnualRate(includedHoldings);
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

  const addEpfHolding = () => {
    const id = createHoldingId();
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

  return (
    <section className="cash-holdings-card" aria-labelledby="cash-holdings-title">
      <div className="cash-holdings-heading">
        <div className="cash-holdings-title">
          <p className="eyebrow">Your cash locations</p>
          <h2 id="cash-holdings-title">Where your money is earning</h2>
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
                <small>Available after age 55</small>
              </span>
            </button>
          ) : (
            <button className="add-epf-button" type="button" onClick={addEpfHolding}>+ Add EPF</button>
          )}
          <button className="add-epf-button" type="button" onClick={addFixedDeposit}>+ Add FD</button>
          <button className="add-holding-button" type="button" onClick={addHolding}>+ Add place</button>
        </div>
        <p className="cash-holdings-help">Choose Fixed deposit for money locked into a term, then enter any whole-month tenure such as 3, 6, 9, or 10 months. Rates stay annualized (% p.a.).</p>
      </div>

      {totalBalance > 0 ? (
        <div className="allocation-breakdown" aria-label="Portfolio allocation summary">
          <div
            className="allocation-bar"
            role="img"
            aria-label={`Portfolio allocation: flexible cash ${allocation.flexiblePercent.toFixed(1)}%, fixed deposits ${allocation.fixedDepositPercent.toFixed(1)}%, EPF ${allocation.epfPercent.toFixed(1)}%`}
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
            onClick={() => setViewMode('compact')}
          >
            <span>💰 Compact Balances</span>
            <small>Amount focus</small>
          </button>
          <button
            type="button"
            className={viewMode === 'detailed' ? 'view-mode-btn view-mode-btn-active' : 'view-mode-btn'}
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
            <span>Balance overview</span>
            <small>Drag rows or use the arrows to arrange accounts</small>
          </div>
          <div className="table-scroll">
            <table className="compact-ledger-table">
              <thead>
                <tr>
                  <th className="col-order">Order</th>
                  <th className="col-name">Account / Place</th>
                  <th className="col-type">Type</th>
                  <th className="col-balance">Balance (RM)</th>
                  <th className="col-share">Share</th>
                  <th className="col-yield">Yield</th>
                  <th className="col-actions"></th>
                </tr>
              </thead>
              <tbody>
                {holdings.map((holding, index) => {
                  const isFd = isFixedDeposit(holding);
                  const percentShare = totalBalance > 0 ? (holding.balance / totalBalance) * 100 : 0;
                  const dailyEarns = calculateDailyInterest(holding.balance, holding.annualRatePercent);

                  return (
                    <tr
                      key={holding.id}
                      className={[
                        'compact-row',
                        holding.isEpf ? 'compact-row-epf' : isFd ? 'compact-row-fd' : 'compact-row-flex',
                        draggingId === holding.id ? 'holding-row-dragging' : '',
                        dragOverId === holding.id ? 'holding-row-drop-target' : '',
                      ].filter(Boolean).join(' ')}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        if (draggingId && draggingId !== holding.id && dragOverId !== holding.id) {
                          setDragOverId(holding.id);
                        }
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const draggedId = event.dataTransfer.getData('text/plain') || draggingId;
                        if (draggedId) reorderHolding(draggedId, holding.id);
                        setDraggingId(null);
                        setDragOverId(null);
                      }}
                    >
                      <td className="col-order">
                        <div className="compact-order-controls">
                          <span
                            className="compact-drag-handle"
                            draggable
                            title={`Drag ${holding.name || `account ${index + 1}`} to rearrange`}
                            aria-hidden="true"
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData('text/plain', holding.id);
                              setDraggingId(holding.id);
                            }}
                            onDragEnd={() => {
                              setDraggingId(null);
                              setDragOverId(null);
                            }}
                          />
                          <span className="compact-rank-number">{index + 1}</span>
                          <span className="compact-nudge-buttons">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => moveHolding(index, 'up')}
                              aria-label={`Move ${holding.name || `account ${index + 1}`} up`}
                              title="Move up"
                            >▲</button>
                            <button
                              type="button"
                              disabled={index === holdings.length - 1}
                              onClick={() => moveHolding(index, 'down')}
                              aria-label={`Move ${holding.name || `account ${index + 1}`} down`}
                              title="Move down"
                            >▼</button>
                          </span>
                        </div>
                      </td>
                      <td className="col-name">
                        <input
                          aria-label={`Account ${index + 1} name`}
                          type="text"
                          className="compact-name-input"
                          value={holding.name}
                          onChange={(e) => updateHolding(index, { ...holding, name: e.target.value })}
                          placeholder="Account name"
                        />
                      </td>
                      <td className="col-type">
                        <span className={`compact-type-badge ${isFd ? 'badge-fd' : holding.isEpf ? 'badge-epf' : 'badge-flex'}`}>
                          {holding.isEpf ? 'EPF' : isFd ? `FD ${holding.fixedDepositTenureMonths}M` : 'Flexible'}
                        </span>
                      </td>
                      <td className="col-balance">
                        <div className="compact-balance-input-wrap">
                          <span className="compact-currency-prefix">RM</span>
                          <input
                            aria-label={`${holding.name || `Account ${index + 1}`} balance`}
                            type="number"
                            className="compact-balance-input"
                            value={holding.balance === 0 ? '' : holding.balance}
                            placeholder="0"
                            step={100}
                            min={0}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              updateHolding(index, { ...holding, balance: isNaN(val) ? 0 : val });
                            }}
                          />
                        </div>
                      </td>
                      <td className="col-share">
                        <div className="compact-share-wrap">
                          <div className="compact-share-bar-bg">
                            <div
                              className={`compact-share-bar-fill ${isFd ? 'bar-fd' : holding.isEpf ? 'bar-epf' : 'bar-flex'}`}
                              style={{ width: `${Math.min(100, Math.max(percentShare, 2))}%` }}
                            />
                          </div>
                          <span className="compact-share-text">{percentShare.toFixed(1)}%</span>
                        </div>
                      </td>
                      <td className="col-yield">
                        <span className="compact-yield-text">
                          +{formatCurrency(dailyEarns)}/d
                          <small>{holding.annualRatePercent}%</small>
                        </span>
                      </td>
                      <td className="col-actions">
                        <button
                          className="remove-holding-button"
                          type="button"
                          disabled={holdings.length === 1}
                          onClick={() => removeHolding(index)}
                          aria-label={`Remove ${holding.name}`}
                          title="Remove"
                        >×</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="compact-total-row">
                  <td colSpan={3} className="compact-total-label">Total Portfolio Balance</td>
                  <td className="compact-total-amount">{formatCurrency(totalBalance)}</td>
                  <td className="compact-total-share">100%</td>
                  <td className="compact-total-yield">+{formatCurrency(calculatePortfolioDailyInterest(includedHoldings))}/d</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* Group 1: Flexible Cash */}
          <div className="holdings-section">
            <div className="holdings-section-header">
              <div className="section-title-group">
                <span className="section-icon">💵</span>
                <h3>Flexible & Liquid Cash</h3>
                <span className="section-badge">
                  {holdings.filter((h) => !h.isEpf && !isFixedDeposit(h)).length} {holdings.filter((h) => !h.isEpf && !isFixedDeposit(h)).length === 1 ? 'place' : 'places'} · {formatCurrency(calculatePortfolioBalance(holdings.filter((h) => !h.isEpf && !isFixedDeposit(h))))}
                </span>
              </div>
              <button
                type="button"
                className="section-add-btn"
                onClick={addHolding}
              >
                + Add Cash Place
              </button>
            </div>

            <div className="holding-list">
              {holdings
                .map((holding, index) => ({ holding, index }))
                .filter(({ holding }) => !holding.isEpf && !isFixedDeposit(holding))
                .map(({ holding, index }) => {
                  const holdingName = holding.name.trim() || `Cash place ${index + 1}`;
                  const rowClasses = [
                    'holding-row',
                    'holding-row-flexible',
                    draggingId === holding.id ? 'holding-row-dragging' : '',
                    dragOverId === holding.id ? 'holding-row-drop-target' : '',
                  ].filter(Boolean).join(' ');

                  return (
                    <article
                      className={rowClasses}
                      key={holding.id}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        if (draggingId && draggingId !== holding.id && dragOverId !== holding.id) {
                          setDragOverId(holding.id);
                        }
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const draggedId = event.dataTransfer.getData('text/plain') || draggingId;
                        if (draggedId) reorderHolding(draggedId, holding.id);
                        setDraggingId(null);
                        setDragOverId(null);
                      }}
                    >
                      <div className="holding-order-controls">
                        <span
                          className="holding-drag-handle"
                          draggable
                          title={`Drag ${holdingName} to rearrange`}
                          aria-hidden="true"
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('text/plain', holding.id);
                            setDraggingId(holding.id);
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOverId(null);
                          }}
                        >⋮⋮</span>
                        <div className="holding-nudge-buttons">
                          <button
                            type="button"
                            className="nudge-button"
                            disabled={index === 0}
                            onClick={() => moveHolding(index, 'up')}
                            aria-label={`Move ${holdingName} up`}
                            title="Move up"
                          >▲</button>
                          <button
                            type="button"
                            className="nudge-button"
                            disabled={index === holdings.length - 1}
                            onClick={() => moveHolding(index, 'down')}
                            aria-label={`Move ${holdingName} down`}
                            title="Move down"
                          >▼</button>
                        </div>
                      </div>

                      <div className="input-group holding-name-input">
                        <div className="holding-label-with-tag">
                          <label className="input-label" htmlFor={`holding-${holding.id}-name`}>Place {index + 1}</label>
                          <select
                            id={`holding-${holding.id}-goal`}
                            className="holding-goal-pill"
                            value={holding.goalTag || 'general'}
                            onChange={(e) => updateHolding(index, { ...holding, goalTag: e.target.value as GoalTag })}
                            title="Earmark purpose / goal"
                          >
                            <option value="general">💵 General</option>
                            <option value="emergency">🛡️ Emergency</option>
                            <option value="sinking_fund">🎯 Sinking Fund</option>
                            <option value="investment">📈 Investment</option>
                          </select>
                        </div>
                        <span className="input-control">
                          <input
                            id={`holding-${holding.id}-name`}
                            type="text"
                            value={holding.name}
                            onChange={(e) => updateHolding(index, { ...holding, name: e.target.value })}
                            placeholder="e.g. Savings account"
                          />
                        </span>
                      </div>

                      <NumberInput
                        id={`holding-${holding.id}-balance`}
                        label="Balance"
                        value={holding.balance}
                        onChange={(balance) => updateHolding(index, { ...holding, balance })}
                        prefix="RM"
                        step={100}
                        className="holding-balance-input"
                      />

                      <NumberInput
                        id={`holding-${holding.id}-yield`}
                        label="Annual yield"
                        value={holding.annualRatePercent}
                        onChange={(annualRatePercent) => updateHolding(index, { ...holding, annualRatePercent })}
                        suffix="% p.a."
                        step={0.01}
                        className="holding-yield-input"
                      />

                      <div className="input-group holding-type-input">
                        <span className="input-label" id={`holding-${holding.id}-type-label`}>Type</span>
                        <div className="holding-type-options" role="group" aria-labelledby={`holding-${holding.id}-type-label`}>
                          <button
                            type="button"
                            className="holding-type-option holding-type-option-active"
                            aria-pressed="true"
                          >Flexible</button>
                          <button
                            type="button"
                            className="holding-type-option"
                            aria-pressed="false"
                            onClick={() => updateHolding(index, {
                              ...holding,
                              fixedDepositTenureMonths: 12,
                              placementDate: holding.placementDate || getLocalDateIso(),
                            })}
                          >Convert to FD</button>
                        </div>
                      </div>

                      <div className="holding-daily">
                        <span>Earns / day</span>
                        <strong>{formatCurrency(calculateDailyInterest(holding.balance, holding.annualRatePercent))}</strong>
                      </div>

                      <div className="holding-actions">
                        <button
                          className="remove-holding-button"
                          type="button"
                          disabled={holdings.length === 1}
                          onClick={() => removeHolding(index)}
                          aria-label={`Remove ${holdingName}`}
                          title={holdings.length === 1 ? 'Keep at least one cash place' : 'Remove this cash place'}
                        >×</button>
                      </div>
                    </article>
                  );
                })}
            </div>
          </div>

          {/* Group 2: Fixed Deposits */}
          {holdings.some((h) => !h.isEpf && isFixedDeposit(h)) ? (
            <div className="holdings-section holdings-section-fd">
              <div className="holdings-section-header">
                <div className="section-title-group">
                  <span className="section-icon">🏦</span>
                  <h3>Fixed Deposits & Term Deposits</h3>
                  <span className="section-badge section-badge-fd">
                    {holdings.filter((h) => !h.isEpf && isFixedDeposit(h)).length} {holdings.filter((h) => !h.isEpf && isFixedDeposit(h)).length === 1 ? 'deposit' : 'deposits'} · {formatCurrency(calculatePortfolioBalance(holdings.filter((h) => !h.isEpf && isFixedDeposit(h))))}
                  </span>
                </div>
                <button
                  type="button"
                  className="section-add-btn section-add-btn-fd"
                  onClick={addFixedDeposit}
                >
                  + Add Fixed Deposit
                </button>
              </div>

              <div className="holding-list">
                {holdings
                  .map((holding, index) => ({ holding, index }))
                  .filter(({ holding }) => !holding.isEpf && isFixedDeposit(holding))
                  .map(({ holding, index }) => {
                    const holdingName = holding.name.trim() || `Fixed deposit ${index + 1}`;
                    const rowClasses = [
                      'holding-row',
                      'holding-row-fd-grouped',
                      draggingId === holding.id ? 'holding-row-dragging' : '',
                      dragOverId === holding.id ? 'holding-row-drop-target' : '',
                    ].filter(Boolean).join(' ');

                    return (
                      <article
                        className={rowClasses}
                        key={holding.id}
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = 'move';
                          if (draggingId && draggingId !== holding.id && dragOverId !== holding.id) {
                            setDragOverId(holding.id);
                          }
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          const draggedId = event.dataTransfer.getData('text/plain') || draggingId;
                          if (draggedId) reorderHolding(draggedId, holding.id);
                          setDraggingId(null);
                          setDragOverId(null);
                        }}
                      >
                        <div className="holding-order-controls">
                          <span
                            className="holding-drag-handle"
                            draggable
                            title={`Drag ${holdingName} to rearrange`}
                            aria-hidden="true"
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData('text/plain', holding.id);
                              setDraggingId(holding.id);
                            }}
                            onDragEnd={() => {
                              setDraggingId(null);
                              setDragOverId(null);
                            }}
                          >⋮⋮</span>
                          <div className="holding-nudge-buttons">
                            <button
                              type="button"
                              className="nudge-button"
                              disabled={index === 0}
                              onClick={() => moveHolding(index, 'up')}
                              aria-label={`Move ${holdingName} up`}
                              title="Move up"
                            >▲</button>
                            <button
                              type="button"
                              className="nudge-button"
                              disabled={index === holdings.length - 1}
                              onClick={() => moveHolding(index, 'down')}
                              aria-label={`Move ${holdingName} down`}
                              title="Move down"
                            >▼</button>
                          </div>
                        </div>

                        <div className="input-group holding-name-input">
                          <div className="holding-label-with-tag">
                            <label className="input-label" htmlFor={`holding-${holding.id}-name`}>Place {index + 1}</label>
                            <select
                              id={`holding-${holding.id}-goal`}
                              className="holding-goal-pill"
                              value={holding.goalTag || 'general'}
                              onChange={(e) => updateHolding(index, { ...holding, goalTag: e.target.value as GoalTag })}
                              title="Earmark purpose / goal"
                            >
                              <option value="general">💵 General</option>
                              <option value="emergency">🛡️ Emergency</option>
                              <option value="sinking_fund">🎯 Sinking Fund</option>
                              <option value="investment">📈 Investment</option>
                            </select>
                          </div>
                          <span className="input-control">
                            <input
                              id={`holding-${holding.id}-name`}
                              type="text"
                              value={holding.name}
                              onChange={(e) => updateHolding(index, { ...holding, name: e.target.value })}
                              placeholder="e.g. Maybank FD"
                            />
                          </span>
                        </div>

                        <NumberInput
                          id={`holding-${holding.id}-balance`}
                          label="Principal"
                          value={holding.balance}
                          onChange={(balance) => updateHolding(index, { ...holding, balance })}
                          prefix="RM"
                          step={100}
                          className="holding-balance-input"
                        />

                        <NumberInput
                          id={`holding-${holding.id}-yield`}
                          label="Annual rate"
                          value={holding.annualRatePercent}
                          onChange={(annualRatePercent) => updateHolding(index, { ...holding, annualRatePercent })}
                          suffix="% p.a."
                          step={0.01}
                          className="holding-yield-input"
                        />

                        <NumberInput
                          id={`holding-${holding.id}-tenure`}
                          label="Tenure"
                          value={holding.fixedDepositTenureMonths ?? 12}
                          onChange={(fixedDepositTenureMonths) => updateHolding(index, { ...holding, fixedDepositTenureMonths })}
                          suffix="mo"
                          step={1}
                          min={1}
                          integer
                          className="holding-tenure-input"
                        />

                        <div className="input-group holding-date-field">
                          <label className="input-label" htmlFor={`holding-${holding.id}-placed`}>Placement Date</label>
                          <input
                            id={`holding-${holding.id}-placed`}
                            type="date"
                            className="date-input compact-date-input"
                            value={holding.placementDate || getLocalDateIso()}
                            onChange={(e) => updateHolding(index, { ...holding, placementDate: e.target.value })}
                          />
                        </div>

                        <div className="holding-daily holding-maturity-cell">
                          <span>Maturity value</span>
                          <strong>{formatCurrency(calculateFixedDepositMaturityValue(holding))}</strong>
                        </div>

                        <div className="holding-actions">
                          <button
                            type="button"
                            className="holding-revert-btn"
                            onClick={() => updateHolding(index, { ...holding, fixedDepositTenureMonths: null })}
                            title="Convert back to Flexible cash"
                          >
                            Make flexible
                          </button>
                          <button
                            className="remove-holding-button"
                            type="button"
                            disabled={holdings.length === 1}
                            onClick={() => removeHolding(index)}
                            aria-label={`Remove ${holdingName}`}
                            title="Remove this fixed deposit"
                          >×</button>
                        </div>
                      </article>
                    );
                  })}
              </div>
            </div>
          ) : null}

          {/* Group 3: EPF Holdings */}
          {holdings.some((h) => h.isEpf) ? (
            <div className="holdings-section holdings-section-epf">
              <div className="holdings-section-header">
                <div className="section-title-group">
                  <span className="section-icon">🛡️</span>
                  <h3>Employees Provident Fund (EPF)</h3>
                  <span className="section-badge section-badge-epf">
                    Available after 55 · {formatCurrency(calculatePortfolioBalance(holdings.filter((h) => h.isEpf)))}
                  </span>
                </div>
              </div>

              <div className="holding-list">
                {holdings
                  .map((holding, index) => ({ holding, index }))
                  .filter(({ holding }) => holding.isEpf)
                  .map(({ holding, index }) => {
                    const holdingName = holding.name.trim() || 'EPF';
                    const rowClasses = [
                      'holding-row',
                      'holding-row-epf',
                      !includeEpf ? 'holding-row-epf-excluded' : '',
                    ].filter(Boolean).join(' ');

                    return (
                      <article className={rowClasses} key={holding.id}>
                        <div className="holding-order-controls" />
                        <TextInput
                          id={`holding-${holding.id}-name`}
                          label="Account description"
                          value={holding.name}
                          onChange={(name) => updateHolding(index, { ...holding, name })}
                          className="holding-name-input"
                        />
                        <NumberInput
                          id={`holding-${holding.id}-balance`}
                          label="Balance"
                          value={holding.balance}
                          onChange={(balance) => updateHolding(index, { ...holding, balance })}
                          prefix="RM"
                          step={100}
                          className="holding-balance-input"
                        />
                        <NumberInput
                          id={`holding-${holding.id}-yield`}
                          label="Annual dividend yield"
                          value={holding.annualRatePercent}
                          onChange={(annualRatePercent) => updateHolding(index, { ...holding, annualRatePercent })}
                          suffix="% p.a."
                          step={0.01}
                          className="holding-yield-input"
                        />
                        <div className="holding-daily">
                          <span>{includeEpf ? 'Blended earns / day' : 'Own earnings / day'}</span>
                          <strong>{formatCurrency(calculateDailyInterest(holding.balance, holding.annualRatePercent))}</strong>
                        </div>
                        <div className="holding-actions">
                          <button
                            className="remove-holding-button"
                            type="button"
                            disabled={holdings.length === 1}
                            onClick={() => removeHolding(index)}
                            aria-label={`Remove ${holdingName}`}
                          >×</button>
                        </div>
                      </article>
                    );
                  })}
              </div>
            </div>
          ) : null}
        </>
      )}

      <dl className="portfolio-strip">
        <div><dt>{includeEpf && hasEpf ? 'Balance including EPF' : 'Tracked balance'}</dt><dd>{formatCurrency(totalBalance)}</dd></div>
        <div><dt>Blended annual yield</dt><dd>{weightedRate.toFixed(2)}%</dd></div>
        <div><dt>Interest next 12 months</dt><dd>{formatCurrency(nextTwelveMonthsInterest)}</dd></div>
      </dl>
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
