import { useState } from 'react';
import type { FormEvent } from 'react';
import { AppDrawer } from '@/src/components/common/AppDrawer';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { syncStockPortfolioToFinance } from '@/src/state/stockFinanceBridge';
import type { StockCurrency } from '@/src/state/stockPortfolio';
import { formatCurrency } from '@/src/utils/formatters';
import { isFinanceLedger } from '@/src/utils/transactionLedger';

interface StockFinanceSyncDrawerProps {
  open: boolean;
  currency: StockCurrency;
  marketValue: number | null;
  marketValueMyr: number | null;
  totalCostMyr: number;
  fxRate: number;
  onClose: () => void;
  onSynced: (message: string) => void;
}

export function StockFinanceSyncDrawer({
  open,
  currency,
  marketValue,
  marketValueMyr,
  totalCostMyr,
  fxRate,
  onClose,
  onSynced,
}: StockFinanceSyncDrawerProps) {
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const stockHoldings = finance.holdings.filter(h => h.isStock);
  const [targetId, setTargetId] = useState<string>(() => stockHoldings[0]?.id ?? 'new');
  const [newName, setNewName] = useState(() => currency === 'USD' ? 'Moomoo US Stocks' : 'Bursa Malaysia Stocks');
  const [syncCapital, setSyncCapital] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedId = targetId === 'new' || stockHoldings.some(h => h.id === targetId)
    ? targetId
    : (stockHoldings[0]?.id ?? 'new');
  const selectedHolding = stockHoldings.find(h => h.id === selectedId);
  const beforeBalance = selectedHolding?.balance ?? 0;
  const afterBalance = marketValueMyr !== null ? Math.round(marketValueMyr * 100) / 100 : null;
  const delta = afterBalance !== null ? afterBalance - beforeBalance : null;
  const ledgerActive = isFinanceLedger(finance.ledger);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || afterBalance === null) return;
    setBusy(true);
    setError('');
    try {
      const result = await syncStockPortfolioToFinance({
        targetHoldingId: selectedId,
        newHoldingName: selectedId === 'new' ? newName : undefined,
        marketValueMyr: afterBalance,
        syncInvestedCapital: syncCapital,
        investedCapitalMyr: totalCostMyr,
      });
      onClose();
      onSynced(
        result.saved
          ? `Synced ${formatCurrency(result.afterBalance)} to Finance (${result.targetName}).`
          : 'Sync queued for save; check the storage notice if it stays pending.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sync balance to Finance.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppDrawer
      open={open}
      title="Sync portfolio to Finance"
      onClose={onClose}
      onSubmit={handleSubmit}
      busy={busy}
      footer={
        <>
          <button type="button" className="ui-button ui-secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="ui-button ui-primary" disabled={busy || afterBalance === null}>
            {busy ? 'Syncing…' : 'Sync to Finance'}
          </button>
        </>
      }
    >
      <div className="ui-fields">
        <p className="ui-description">
          Updates a Finance stock account with your current {currency} holdings market value in MYR.
          {currency === 'USD' && marketValue !== null ? ` Calculated as US$${marketValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} × ${fxRate.toFixed(4)}.` : ''}
        </p>
        <label>
          Target Finance stock account
          <select value={selectedId} disabled={busy} onChange={e => setTargetId(e.target.value)}>
            {stockHoldings.map(h => (
              <option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>
            ))}
            <option value="new">+ Create new Finance stock account</option>
          </select>
        </label>
        {selectedId === 'new' && (
          <label>
            New stock account name
            <input
              value={newName}
              maxLength={100}
              required
              disabled={busy}
              placeholder={currency === 'USD' ? 'Moomoo US Stocks' : 'Bursa Malaysia Stocks'}
              onChange={e => setNewName(e.target.value)}
            />
          </label>
        )}
        <label className="stock-checkbox-field">
          <input type="checkbox" checked={syncCapital} disabled={busy} onChange={e => setSyncCapital(e.target.checked)} />
          <span>Also update recorded invested capital ({formatCurrency(totalCostMyr)})</span>
        </label>
        <section className="stock-bridge-preview" aria-label="Sync preview">
          <h3>Finance account preview</h3>
          {afterBalance === null ? (
            <p className="ui-description">Complete quotes for all holdings in this currency are required before syncing.</p>
          ) : (
            <ul>
              <li>
                <span>{selectedId === 'new' ? (newName.trim() || 'New stock account') : selectedHolding?.name}</span>
                <strong>
                  {formatCurrency(beforeBalance)} → {formatCurrency(afterBalance)}
                  {delta !== null && delta !== 0 ? ` (${delta >= 0 ? '+' : '−'}${formatCurrency(Math.abs(delta))})` : ' (No change)'}
                </strong>
              </li>
            </ul>
          )}
          <p className="ui-description">
            {ledgerActive
              ? 'Finance Activity ledger is active: this records an auditable balance adjustment entry.'
              : 'Updates the Finance stock balance directly without changing cash accounts.'}
          </p>
        </section>
        {error && <p role="alert">{error}</p>}
      </div>
    </AppDrawer>
  );
}
