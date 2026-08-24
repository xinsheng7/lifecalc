import { useState } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import type { CashHolding } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import {
  calculateDailyInterest,
  calculatePortfolioAnnualInterest,
  calculatePortfolioBalance,
  calculateWeightedAnnualRate,
  getIncludedHoldings,
} from '@/src/utils/yieldCalculator';

interface CashHoldingsCardProps {
  holdings: CashHolding[];
  includeEpf: boolean;
  onIncludeEpfChange: (includeEpf: boolean) => void;
  onChange: (holdings: CashHolding[]) => void;
}

function createHoldingId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `cash-place-${Date.now()}`;
}

export function CashHoldingsCard({ holdings, includeEpf, onIncludeEpfChange, onChange }: CashHoldingsCardProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const hasEpf = holdings.some((holding) => holding.isEpf);
  const includedHoldings = getIncludedHoldings(holdings, includeEpf);
  const totalBalance = calculatePortfolioBalance(includedHoldings);
  const annualInterest = calculatePortfolioAnnualInterest(includedHoldings);
  const weightedRate = calculateWeightedAnnualRate(includedHoldings);

  const updateHolding = (index: number, nextHolding: CashHolding) => {
    onChange(holdings.map((holding, holdingIndex) => holdingIndex === index ? nextHolding : holding));
  };

  const addHolding = () => {
    onChange([
      ...holdings,
      {
        id: createHoldingId(),
        name: `Cash place ${holdings.length + 1}`,
        balance: 0,
        annualRatePercent: 0,
        isEpf: false,
      },
    ]);
  };

  const addEpfHolding = () => {
    onChange([
      ...holdings,
      {
        id: createHoldingId(),
        name: 'EPF',
        balance: 0,
        annualRatePercent: 0,
        isEpf: true,
      },
    ]);
  };

  const removeHolding = (index: number) => {
    if (holdings.length === 1) return;
    onChange(holdings.filter((_, holdingIndex) => holdingIndex !== index));
  };

  const reorderHolding = (draggedId: string, targetId: string) => {
    const sourceIndex = holdings.findIndex((holding) => holding.id === draggedId);
    const targetIndex = holdings.findIndex((holding) => holding.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;

    const nextHoldings = [...holdings];
    const [movedHolding] = nextHoldings.splice(sourceIndex, 1);
    nextHoldings.splice(targetIndex, 0, movedHolding);
    onChange(nextHoldings);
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
          <button className="add-holding-button" type="button" onClick={addHolding}>+ Add place</button>
        </div>
        <p className="cash-holdings-help">Add each account with its own annual rate. EPF stays recorded even when excluded from calculations. Drag the grip to rearrange.</p>
      </div>

      <div className="holding-list">
        {holdings.map((holding, index) => {
          const holdingName = holding.name.trim() || `cash place ${index + 1}`;
          const rowClasses = [
            'holding-row',
            holding.isEpf ? 'holding-row-epf' : '',
            holding.isEpf && !includeEpf ? 'holding-row-epf-excluded' : '',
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
              <TextInput
                id={`holding-${holding.id}-name`}
                label={holding.isEpf ? 'EPF · available after 55' : `Place ${index + 1}`}
                value={holding.name}
                onChange={(name) => updateHolding(index, { ...holding, name })}
                placeholder="e.g. Savings account"
              />
              <NumberInput
                id={`holding-${holding.id}-balance`}
                label="Balance"
                value={holding.balance}
                onChange={(balance) => updateHolding(index, { ...holding, balance })}
                prefix="RM"
                step={100}
              />
              <NumberInput
                id={`holding-${holding.id}-yield`}
                label="Annual yield"
                value={holding.annualRatePercent}
                onChange={(annualRatePercent) => updateHolding(index, { ...holding, annualRatePercent })}
                suffix="% p.a."
                step={0.01}
              />
              <div className="holding-daily">
                <span>{holding.isEpf && !includeEpf ? 'Own earnings / day' : 'Earns / day'}</span>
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

      <dl className="portfolio-strip">
        <div><dt>{includeEpf && hasEpf ? 'Balance including EPF' : 'Total liquid cash'}</dt><dd>{formatCurrency(totalBalance)}</dd></div>
        <div><dt>Blended annual yield</dt><dd>{weightedRate.toFixed(2)}%</dd></div>
        <div><dt>Estimated yearly earnings</dt><dd>{formatCurrency(annualInterest)}</dd></div>
      </dl>
    </section>
  );
}
