import { useState } from 'react';
import { ScrollRegion } from '@/src/components/common/ScrollRegion';
import type { FormEvent } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import type { CashHolding } from '@/src/types/finance';
import type { FinancialSnapshot, SnapshotComparison } from '@/src/types/snapshots';
import { formatCurrency } from '@/src/utils/formatters';
import {
  compareFinancialSnapshots, formatSnapshotMonth, getSnapshotMonth,
  isSnapshotMonth, snapshotAssets, snapshotHoldingBalances,
} from '@/src/utils/snapshotCalculator';

interface Props {
  holdings: CashHolding[];
  snapshots: FinancialSnapshot[];
  onChange: (update: (current: FinancialSnapshot[]) => FinancialSnapshot[]) => Promise<boolean>;
}

const BALANCE_FIELDS = [
  ['cash', 'Cash'], ['fixedDeposits', 'Fixed deposits'], ['stocks', 'Stocks / shares'],
  ['epf', 'EPF'], ['liabilities', 'Outstanding liabilities'],
] as const;

function signedCurrency(value: number | null): string {
  return value === null ? '—' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatCurrency(Math.abs(value))}`;
}

function Trend({ rows }: { rows: SnapshotComparison[] }) {
  if (rows.length < 2) return null;
  const monthIndex = (month: string) => {
    const [year, number] = month.split('-').map(Number);
    return year * 12 + number;
  };
  const firstMonth = monthIndex(rows[0].snapshot.month);
  const span = monthIndex(rows[rows.length - 1].snapshot.month) - firstMonth;
  const values = rows.map((row) => row.netWorth);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const padding = Math.max((high - low) * 0.15, Math.abs(high) * 0.02, 1);
  const minimum = low - padding;
  const range = high - low + padding * 2;
  const points = rows.map((row) => ({
    row,
    x: 12 + (monthIndex(row.snapshot.month) - firstMonth) / span * 616,
    y: 138 - (row.netWorth - minimum) / range * 126,
  }));
  return (
    <div className="snapshot-trend">
      <div className="snapshot-trend-labels"><span>Net worth trend</span><span>{formatCurrency(low)} – {formatCurrency(high)}</span></div>
      <svg viewBox="0 0 640 150" role="img" aria-label={`Net worth from ${formatSnapshotMonth(rows[0].snapshot.month)} to ${formatSnapshotMonth(rows[rows.length - 1].snapshot.month)}. Exact values are in snapshot history.`}>
        {minimum < 0 && minimum + range > 0 ? <line x1="12" x2="628" y1={138 - (0 - minimum) / range * 126} y2={138 - (0 - minimum) / range * 126} className="snapshot-zero-line" /> : null}
        <polyline points={points.map(({ x, y }) => `${x},${y}`).join(' ')} fill="none" className="snapshot-trend-line" />
        {points.map(({ row, x, y }) => <circle key={row.snapshot.month} cx={x} cy={y} r="4" className="snapshot-trend-dot"><title>{formatSnapshotMonth(row.snapshot.month)}: {formatCurrency(row.netWorth)}</title></circle>)}
      </svg>
      <div className="snapshot-trend-labels"><span>{formatSnapshotMonth(rows[0].snapshot.month)}</span><span>{formatSnapshotMonth(rows[rows.length - 1].snapshot.month)}</span></div>
    </div>
  );
}

export function MonthlySnapshotsCard({ holdings, snapshots, onChange }: Props) {
  const rows = compareFinancialSnapshots(snapshots);
  const latest = rows[rows.length - 1];
  const [month, setMonth] = useState(getSnapshotMonth);
  const [draftBalances, setBalances] = useState<(ReturnType<typeof snapshotHoldingBalances> & { liabilities: number }) | null>(null);
  const balances = draftBalances ?? { ...snapshotHoldingBalances(holdings), liabilities: latest?.snapshot.liabilities ?? 0 };
  const [contributions, setContributions] = useState('');
  const [notes, setNotes] = useState('');
  const [editingMonth, setEditingMonth] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<FinancialSnapshot | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const previous = [...rows].reverse().find((row) => row.snapshot.month < month);
  const previewAssets = balances.cash + balances.fixedDeposits + balances.stocks + balances.epf;

  const startNew = () => {
    setEditingMonth(null);
    setMonth(getSnapshotMonth());
    setBalances(null);
    setContributions('');
    setNotes('');
    setError('');
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!isSnapshotMonth(month) || month > getSnapshotMonth()) {
      setError('Choose the current month or an earlier month.');
      return;
    }
    if (!editingMonth && snapshots.some((snapshot) => snapshot.month === month)) {
      setError('This month already has a snapshot. Use Edit in the history to update it.');
      return;
    }
    const netContributions = contributions.trim() === '' ? null : Number(contributions);
    if (netContributions !== null && !Number.isFinite(netContributions)) {
      setError('Enter a valid net contribution, or leave it blank if unknown.');
      return;
    }
    const snapshot: FinancialSnapshot = {
      month, capturedAt: new Date().toISOString(), ...balances, netContributions, notes: notes.trim(),
      contributionStartMonth: previous?.snapshot.month ?? null,
    };
    setBusy(true);
    try {
      const persisted = await onChange((current) => {
        // Preserve a snapshot another tab may have created while this form was open.
        if (!editingMonth && current.some((item) => item.month === month)) {
          throw new Error('This month was saved in another tab. Use Edit to update it.');
        }
        const currentPrevious = [...current].sort((a, b) => b.month.localeCompare(a.month))
          .find((item) => item.month < month);
        if ((currentPrevious?.month ?? null) !== (previous?.snapshot.month ?? null)) {
          throw new Error('The previous recorded month changed. Review the contribution period and save again.');
        }
        return [...current.filter((item) => item.month !== month), snapshot]
          .sort((a, b) => a.month.localeCompare(b.month));
      });
      setEditingMonth(month);
      setStatus(persisted ? `${formatSnapshotMonth(month)} snapshot saved.` : 'Save is not confirmed. Check the storage notice before closing LifeCalc.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The snapshot could not be saved. Your form is still available; retry saving.');
    } finally {
      setBusy(false);
    }
  };

  const edit = (snapshot: FinancialSnapshot) => {
    setEditingMonth(snapshot.month);
    setMonth(snapshot.month);
    setBalances({ cash: snapshot.cash, fixedDeposits: snapshot.fixedDeposits, stocks: snapshot.stocks, epf: snapshot.epf, liabilities: snapshot.liabilities });
    const preceding = [...rows].reverse().find((row) => row.snapshot.month < snapshot.month);
    setContributions(snapshot.netContributions === null || snapshot.contributionStartMonth !== (preceding?.snapshot.month ?? null)
      ? '' : String(snapshot.netContributions));
    setNotes(snapshot.notes);
    setError('');
    setStatus(`Editing ${formatSnapshotMonth(snapshot.month)}. Update the form above.`);
    document.getElementById('snapshot-editor-title')?.focus();
  };

  const remove = async (snapshot: FinancialSnapshot) => {
    setBusy(true);
    try {
      const persisted = await onChange((current) => current.filter((item) => item.month !== snapshot.month));
      setDeleted(snapshot);
      if (editingMonth === snapshot.month) startNew();
      setStatus(persisted ? 'Snapshot deleted.' : 'Deletion is not confirmed. Check the storage notice.');
    } catch {
      setError('The snapshot could not be deleted.');
    } finally { setBusy(false); }
  };

  const undo = async () => {
    if (!deleted) return;
    if (snapshots.some((item) => item.month === deleted.month)) {
      setError('This month has a newer snapshot. Delete it before restoring the old one.');
      return;
    }
    setBusy(true);
    try {
      const persisted = await onChange((current) => current.some((item) => item.month === deleted.month)
        ? current : [...current, deleted].sort((a, b) => a.month.localeCompare(b.month)));
      setDeleted(null);
      setStatus(persisted ? 'Snapshot restored.' : 'Restore is not confirmed. Check the storage notice.');
    } catch { setError('The snapshot could not be restored.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="snapshots-workspace">
      <section className="snapshot-card" aria-labelledby="snapshots-title">
        <div className="card-heading-row">
          <div><p className="eyebrow">Your financial history</p><h2 id="snapshots-title">Monthly financial snapshots</h2></div>
          <span className="snapshot-count">{rows.length} {rows.length === 1 ? 'month' : 'months'} recorded</span>
        </div>
        <p className="snapshot-help">Keep one snapshot per month. Historical balances stay fixed when you edit your live holdings. All snapshots include EPF.</p>
        {latest ? (
          <>
            <dl className="snapshot-summary">
              <div><dt>Net worth · {formatSnapshotMonth(latest.snapshot.month)}</dt><dd>{formatCurrency(latest.netWorth)}</dd><small>Assets {formatCurrency(latest.assets)} · Liabilities {formatCurrency(latest.snapshot.liabilities)}</small></div>
              <div><dt>Net worth change</dt><dd>{signedCurrency(latest.netWorthChange)}</dd><small>{latest.previous ? `Since ${formatSnapshotMonth(latest.previous.month)}` : 'First snapshot is your baseline'}</small></div>
              <div><dt>Net added to assets</dt><dd>{signedCurrency(latest.netContributions)}</dd><small>{latest.previous ? latest.netContributions === null ? 'Unknown; edit to confirm this period' : 'Contributions minus withdrawals' : 'Available after your second snapshot'}</small></div>
              <div><dt>Estimated return / other changes</dt><dd>{signedCurrency(latest.estimatedReturn)}</dd><small>Asset change minus net added</small></div>
            </dl>
            {latest.previous ? <p className="snapshot-help">Liabilities {latest.debtReduction! >= 0 ? 'decreased' : 'increased'} by {formatCurrency(Math.abs(latest.debtReduction!))} since {formatSnapshotMonth(latest.previous.month)}. This is separate from asset returns.</p> : null}
            <Trend rows={rows} />
          </>
        ) : <div className="snapshot-empty"><strong>Start with your first month.</strong><p>Save your balances below to establish a baseline. Your next snapshot will show what changed.</p></div>}
      </section>

      <section className="snapshot-card" aria-labelledby="snapshot-editor-title">
        <div className="card-heading-row">
          <div><p className="eyebrow">Record actual balances</p><h2 id="snapshot-editor-title" tabIndex={-1}>{editingMonth ? `Edit ${formatSnapshotMonth(editingMonth)}` : 'Save a monthly snapshot'}</h2></div>
          {editingMonth ? <button className="snapshot-button" type="button" disabled={busy} onClick={startNew}>New snapshot</button> : null}
        </div>
        <form onSubmit={(event) => { void save(event); }}>
          <fieldset disabled={busy} className="snapshot-fieldset">
            <div className="snapshot-form-toolbar">
              <div className="input-group"><label className="input-label" htmlFor="snapshot-month">Snapshot month</label><span className="input-control"><input id="snapshot-month" type="month" required min="0001-01" max={getSnapshotMonth()} disabled={editingMonth !== null} value={month} onChange={(event) => setMonth(event.target.value)} /></span></div>
              <button className="snapshot-button" type="button" onClick={() => setBalances({ ...balances, ...snapshotHoldingBalances(holdings) })}>Use current holdings</button>
            </div>
            <p className="snapshot-help">Balances start from your current holdings. For an earlier month, enter that month’s actual balances. Confirm outstanding debt separately; it includes loans, credit cards and remaining installments.</p>
            <div className="snapshot-fields">
              {BALANCE_FIELDS.map(([key, label]) => <NumberInput key={`${editingMonth ?? 'new'}-${key}`} id={`snapshot-${key}`} label={label} value={balances[key]} prefix="RM" step={0.01} onChange={(value) => setBalances((current) => ({ ...(current ?? balances), [key]: value }))} />)}
              <div className="input-group">
                <label className="input-label" htmlFor="snapshot-contributions">Net added since previous snapshot</label>
                <span className="input-control"><span className="input-affix input-prefix">RM</span><input id="snapshot-contributions" type="number" step="any" value={contributions} onChange={(event) => setContributions(event.target.value)} aria-describedby="snapshot-contributions-hint" placeholder="Unknown" /></span>
                <span className="input-hint" id="snapshot-contributions-hint">{previous ? `Since ${formatSnapshotMonth(previous.snapshot.month)}. ` : 'First snapshot is a baseline. '}Leave blank if unknown; enter 0 for no net additions. Negative means net withdrawals.</span>
              </div>
            </div>
            <p className="snapshot-help">Include new savings and employee/employer EPF contributions; subtract money spent or withdrawn from tracked assets, including debt repayments. Exclude interest, dividends, market gains and transfers between tracked accounts. If months are skipped, enter the total since the previous recorded snapshot.</p>
            <div className="input-group"><label className="input-label" htmlFor="snapshot-notes">Snapshot notes</label><textarea id="snapshot-notes" className="snapshot-notes" rows={2} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional: bonus, withdrawal, updated stock valuation…" /></div>
            <div className="snapshot-save-row"><span>Preview net worth <strong>{formatCurrency(previewAssets - balances.liabilities)}</strong></span><button type="submit" className="snapshot-button snapshot-button-primary">{busy ? 'Saving…' : editingMonth ? 'Save changes' : 'Save snapshot'}</button></div>
          </fieldset>
        </form>
        {error ? <p role="alert" className="snapshot-error">{error}</p> : null}
        <p role="status" className="snapshot-status" aria-live="polite">{status}</p>
      </section>

      {rows.length > 0 ? <section className="snapshot-card" aria-labelledby="snapshot-history-title">
        <div className="card-heading-row"><div><p className="eyebrow">Month by month</p><h2 id="snapshot-history-title">Snapshot history</h2></div></div>
        <p className="snapshot-help">Changes compare with the previous recorded month. Estimated returns include valuation changes and any unrecorded cash flows; they are not a measured investment return. If you insert or delete an earlier month, edit the affected snapshot to confirm net additions for its new period.</p>
        <ScrollRegion className="snapshot-table-scroll" label="Monthly snapshot history table">
          <table className="snapshot-table">
            <caption className="sr-only">Monthly assets, liabilities, net worth and changes in RM</caption>
            <thead><tr><th scope="col">Month / actions</th><th scope="col">Cash</th><th scope="col">FD</th><th scope="col">Stocks</th><th scope="col">EPF</th><th scope="col">Liabilities</th><th scope="col">Net worth</th><th scope="col">Change</th><th scope="col">Net added</th><th scope="col">Est. return / other</th></tr></thead>
            <tbody>{[...rows].reverse().map((row) => <tr key={row.snapshot.month}>
              <th scope="row">{formatSnapshotMonth(row.snapshot.month)}{row.snapshot.notes ? <small>{row.snapshot.notes}</small> : null}<div className="snapshot-row-actions"><button type="button" disabled={busy} onClick={() => edit(row.snapshot)} aria-label={`Edit ${formatSnapshotMonth(row.snapshot.month)} snapshot`}>Edit</button><button type="button" disabled={busy} onClick={() => { void remove(row.snapshot); }} aria-label={`Delete ${formatSnapshotMonth(row.snapshot.month)} snapshot`}>Delete</button></div></th>
              <td>{formatCurrency(row.snapshot.cash)}</td><td>{formatCurrency(row.snapshot.fixedDeposits)}</td><td>{formatCurrency(row.snapshot.stocks)}</td><td>{formatCurrency(row.snapshot.epf)}</td><td>{formatCurrency(row.snapshot.liabilities)}</td>
              <td><strong>{formatCurrency(snapshotAssets(row.snapshot) - row.snapshot.liabilities)}</strong></td><td>{signedCurrency(row.netWorthChange)}</td><td>{signedCurrency(row.netContributions)}</td><td>{signedCurrency(row.estimatedReturn)}</td>
            </tr>)}</tbody>
          </table>
        </ScrollRegion>
      </section> : null}
      {deleted ? <UndoNotice message={`${formatSnapshotMonth(deleted.month)} snapshot deleted.`} onUndo={() => { if (!busy) void undo(); }} onDismiss={() => setDeleted(null)} /> : null}
    </div>
  );
}
