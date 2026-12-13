import { useState } from 'react';
import type { FormEvent } from 'react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { commitStockEventWithFinance, defaultMyrAmountForEvent } from '@/src/state/stockFinanceBridge';
import { multiplyShareCost, positionCurrency } from '@/src/state/stockPortfolio';
import type { StockCurrency, StockEventKind, StockPosition } from '@/src/state/stockPortfolio';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { isFinanceLedger, transactionAccount } from '@/src/utils/transactionLedger';

interface StockEventDrawerProps {
  open: boolean;
  currency: StockCurrency;
  positions: StockPosition[];
  fxRate: number;
  initialKind?: StockEventKind;
  initialSymbol?: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function StockEventDrawer({
  open,
  currency,
  positions,
  fxRate,
  initialKind = 'dividend',
  initialSymbol = '',
  onClose,
  onSaved,
}: StockEventDrawerProps) {
  const today = getLocalDateIso();
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const cashAccounts = finance.holdings.filter(transactionAccount);
  const stockAccounts = finance.holdings.filter(h => h.isStock);
  const ledgerActive = isFinanceLedger(finance.ledger);

  const defaultSymbol = initialSymbol || positions[0]?.symbol || (currency === 'MYR' ? 'MYX:' : 'NASDAQ:');
  const [kind, setKind] = useState<StockEventKind>(initialKind);
  const [symbol, setSymbol] = useState(defaultSymbol);
  const [date, setDate] = useState(today);
  const [quantity, setQuantity] = useState('');
  const [pricePerShare, setPricePerShare] = useState('');
  const [amount, setAmount] = useState('');
  const [fees, setFees] = useState('');
  const [note, setNote] = useState('');
  const [updatePosition, setUpdatePosition] = useState(true);
  const [linkFinance, setLinkFinance] = useState(false);
  const [cashAccountId, setCashAccountId] = useState(() => cashAccounts[0]?.id ?? '');
  const [stockAccountId, setStockAccountId] = useState(() => stockAccounts[0]?.id ?? '');
  const [myrAmount, setMyrAmount] = useState('');
  const [stockValueMyr, setStockValueMyr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const normalizedSymbol = symbol.trim().toUpperCase();
  const heldPosition = positions.find(p => p.symbol === normalizedSymbol);
  const qtyNum = Number(quantity);
  const priceNum = Number(pricePerShare);
  const amountNum = Number(amount);
  const feesNum = fees === '' ? 0 : Number(fees);
  const eventCurrency = normalizedSymbol.startsWith('MYX:') ? 'MYR' : 'USD';
  const currencyPrefix = eventCurrency === 'USD' ? 'US$' : 'RM';

  const previewCostBasis = kind === 'sell' && heldPosition && Number.isFinite(qtyNum) && qtyNum > 0
    ? (qtyNum >= heldPosition.quantity - 1e-9
      ? heldPosition.totalCost
      : multiplyShareCost(heldPosition.totalCost, Math.min(1, qtyNum / heldPosition.quantity)))
    : null;
  const previewRealizedPl = previewCostBasis !== null && Number.isFinite(amountNum) && amountNum > 0
    ? amountNum - previewCostBasis
    : null;

  const autoMyr = Number.isFinite(amountNum) && amountNum > 0
    ? defaultMyrAmountForEvent(amountNum, normalizedSymbol || defaultSymbol, fxRate)
    : 0;
  const effectiveMyr = myrAmount === '' ? autoMyr : Number(myrAmount);
  const effectiveStockValMyr = stockValueMyr === ''
    ? (previewCostBasis !== null
      ? defaultMyrAmountForEvent(previewCostBasis, normalizedSymbol || defaultSymbol, fxRate)
      : effectiveMyr)
    : Number(stockValueMyr);

  const selectedCash = cashAccounts.find(a => a.id === cashAccountId) ?? cashAccounts[0];
  const selectedStock = stockAccounts.find(a => a.id === stockAccountId) ?? stockAccounts[0];

  function applyPriceCalculation() {
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isFinite(priceNum) || priceNum < 0) return;
    const gross = multiplyShareCost(qtyNum, priceNum);
    const feeVal = Number.isFinite(feesNum) && feesNum >= 0 ? feesNum : 0;
    const computed = kind === 'sell' ? Math.max(0, gross - feeVal) : gross + feeVal;
    setAmount(String(Math.round(computed * 10000) / 10000));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Enter a positive net amount.');
      return;
    }
    if (linkFinance && (!ledgerActive || !selectedCash)) {
      setError('Enable the transaction ledger in Finance → Activity and select a cash account.');
      return;
    }
    if (linkFinance && kind !== 'dividend' && !selectedStock) {
      setError('Select a Finance stock account or uncheck Finance linking.');
      return;
    }

    setBusy(true);
    try {
      const result = await commitStockEventWithFinance({
        input: {
          kind,
          symbol: normalizedSymbol,
          date,
          ...(kind !== 'dividend' && Number.isFinite(qtyNum) && qtyNum > 0 ? { quantity: qtyNum } : {}),
          ...(Number.isFinite(priceNum) && priceNum >= 0 && pricePerShare !== '' ? { pricePerShare: priceNum } : {}),
          amount: amountNum,
          ...(feesNum > 0 ? { fees: feesNum } : {}),
          ...(eventCurrency === 'USD' ? { fxRate } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
        updatePosition: kind === 'dividend' ? false : updatePosition,
        ...(linkFinance && selectedCash ? {
          financeLink: {
            cashAccountId: selectedCash.id,
            ...(kind !== 'dividend' && selectedStock ? { stockAccountId: selectedStock.id } : {}),
            myrAmount: effectiveMyr,
            ...(kind !== 'dividend' ? { stockValueMyr: effectiveStockValMyr } : {}),
          },
        } : {}),
      });
      onClose();
      const label = kind === 'dividend' ? 'Dividend logged' : kind === 'sell' ? 'Sale & realized P/L logged' : 'Buy trade logged';
      onSaved(result.saved
        ? `${label} for ${result.event.symbol}${result.event.financeRef ? ' and posted to Finance' : ''}.`
        : `${label}; saving to database will retry.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save stock event.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppDrawer
      open={open}
      title="Log dividend or trade"
      onClose={onClose}
      onSubmit={handleSubmit}
      busy={busy}
      footer={<DrawerActions onCancel={onClose} busy={busy} label="Save record" />}
    >
      <div className="ui-fields">
        <div className="stock-event-kind-switch" role="group" aria-label="Event type">
          {([
            { id: 'dividend', label: 'Dividend' },
            { id: 'sell', label: 'Sell · Realized P/L' },
            { id: 'buy', label: 'Buy' },
          ] as const).map(option => (
            <button
              key={option.id}
              type="button"
              className="ui-button"
              aria-pressed={kind === option.id}
              disabled={busy}
              onClick={() => { setKind(option.id); setError(''); }}
            >
              {option.label}
            </button>
          ))}
        </div>

        <label>
          TradingView symbol
          <input
            value={symbol}
            list="stock-held-symbols"
            required
            disabled={busy}
            placeholder={currency === 'MYR' ? 'MYX:1155' : 'NASDAQ:MU'}
            onChange={e => setSymbol(e.target.value.toUpperCase().trim())}
          />
          <datalist id="stock-held-symbols">
            {positions.map(p => <option key={p.symbol} value={p.symbol} />)}
          </datalist>
        </label>

        <label>
          Date
          <input type="date" value={date} max={today} required disabled={busy} onChange={e => setDate(e.target.value)} />
        </label>

        {kind !== 'dividend' && (
          <>
            <div className="stock-event-inline">
              <label>
                Shares {kind === 'sell' ? 'sold' : 'bought'}
                <input
                  type="number"
                  step="any"
                  min="0.000000000001"
                  max={kind === 'sell' && heldPosition && updatePosition ? heldPosition.quantity : undefined}
                  required
                  disabled={busy}
                  value={quantity}
                  onChange={e => setQuantity(e.target.value)}
                />
              </label>
              <label>
                Price per share ({eventCurrency}, optional)
                <input
                  type="number"
                  step="any"
                  min="0"
                  disabled={busy}
                  value={pricePerShare}
                  onChange={e => setPricePerShare(e.target.value)}
                />
              </label>
            </div>
            <div className="stock-event-helpers">
              {kind === 'sell' && heldPosition && (
                <button type="button" className="ui-button ui-secondary" onClick={() => setQuantity(String(heldPosition.quantity))}>
                  Sell all ({heldPosition.quantity})
                </button>
              )}
              <button
                type="button"
                className="ui-button ui-secondary"
                disabled={!Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isFinite(priceNum) || priceNum < 0}
                onClick={applyPriceCalculation}
              >
                Use shares × price
              </button>
            </div>
          </>
        )}

        <div className="stock-event-inline">
          <label>
            {kind === 'dividend' ? `Net dividend (${eventCurrency})` : kind === 'sell' ? `Net proceeds (${eventCurrency})` : `Total cost incl. fees (${eventCurrency})`}
            <input
              type="number"
              step="any"
              min="0.0001"
              required
              disabled={busy}
              value={amount}
              onChange={e => setAmount(e.target.value)}
            />
          </label>
          <label>
            {kind === 'dividend' ? `Tax / fees (${eventCurrency}, optional)` : `Fees (${eventCurrency}, optional)`}
            <input
              type="number"
              step="any"
              min="0"
              disabled={busy}
              value={fees}
              onChange={e => setFees(e.target.value)}
            />
          </label>
        </div>

        {kind === 'sell' && previewCostBasis !== null && (
          <section className="stock-bridge-preview" aria-label="Realized P/L preview">
            <h3>Realized P/L preview</h3>
            <ul>
              <li><span>Cost basis released</span><strong>{currencyPrefix}{previewCostBasis.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></li>
              {previewRealizedPl !== null && (
                <li>
                  <span>Realized P/L</span>
                  <strong className={previewRealizedPl >= 0 ? 'stock-profit' : 'stock-loss'}>
                    {previewRealizedPl >= 0 ? '+' : '−'}{currencyPrefix}{Math.abs(previewRealizedPl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </li>
              )}
            </ul>
          </section>
        )}

        {kind !== 'dividend' && (
          <label className="stock-checkbox-field">
            <input type="checkbox" checked={updatePosition} disabled={busy} onChange={e => setUpdatePosition(e.target.checked)} />
            <span>Update tracked holding quantity &amp; cost{heldPosition ? ` (currently ${heldPosition.quantity} shares)` : ''}</span>
          </label>
        )}

        <label>
          Note (optional)
          <input value={note} maxLength={200} disabled={busy} placeholder={kind === 'dividend' ? 'e.g. Q4 dividend after 30% WHT' : 'Optional note'} onChange={e => setNote(e.target.value)} />
        </label>

        <div className="stock-finance-link-box">
          <label className="stock-checkbox-field">
            <input
              type="checkbox"
              checked={linkFinance}
              disabled={busy || !ledgerActive || !cashAccounts.length}
              onChange={e => setLinkFinance(e.target.checked)}
            />
            <span>Also record in Finance {kind === 'dividend' ? 'Activity (income)' : 'linked workflow'}</span>
          </label>
          {!ledgerActive ? (
            <p className="ui-description">Enable the transaction ledger in Finance → Activity to also credit or debit Finance accounts.</p>
          ) : linkFinance ? (
            <div className="stock-finance-link-fields">
              <label>
                {kind === 'buy' ? 'Pay from cash account' : 'Receive into cash account'}
                <select value={selectedCash?.id ?? ''} disabled={busy} onChange={e => setCashAccountId(e.target.value)}>
                  {cashAccounts.map(h => <option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>)}
                </select>
              </label>
              {kind !== 'dividend' && (
                <label>
                  Finance stock account
                  <select value={selectedStock?.id ?? ''} disabled={busy} onChange={e => setStockAccountId(e.target.value)}>
                    {!stockAccounts.length && <option value="">No Finance stock account yet</option>}
                    {stockAccounts.map(h => <option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>)}
                  </select>
                </label>
              )}
              <label>
                Confirmed MYR cash amount
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required={linkFinance}
                  disabled={busy}
                  value={myrAmount === '' ? (autoMyr > 0 ? String(autoMyr) : '') : myrAmount}
                  onChange={e => setMyrAmount(e.target.value)}
                />
              </label>
              {kind !== 'dividend' && (
                <label>
                  Tracked Finance stock value {kind === 'buy' ? 'added' : 'released'} (RM)
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required={linkFinance}
                    disabled={busy}
                    value={stockValueMyr === '' ? (effectiveStockValMyr > 0 ? String(effectiveStockValMyr) : '') : stockValueMyr}
                    onChange={e => setStockValueMyr(e.target.value)}
                  />
                </label>
              )}
              <p className="ui-description">
                {positionCurrency(normalizedSymbol || defaultSymbol) === 'USD'
                  ? `Prefilled using US$1 = RM${fxRate.toFixed(4)}. Adjust to your broker's exact MYR settlement if needed.`
                  : 'Recorded directly in MYR into your Finance ledger.'}
              </p>
            </div>
          ) : null}
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </AppDrawer>
  );
}
