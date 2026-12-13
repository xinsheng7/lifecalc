import { useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { AppDrawer } from '@/src/components/common/AppDrawer';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { FinanceState, SpendingCategory } from '@/src/types/finance';
import { applyImportedCsvRows, parseBankCsv } from '@/src/utils/csvBankImport';
import type { BankCsvFormat, ParsedBankCsvRow } from '@/src/utils/csvBankImport';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { SPENDING_CATEGORIES, SPENDING_CATEGORY_LABELS, transactionAccount } from '@/src/utils/transactionLedger';

interface CsvImportDrawerProps {
  open: boolean;
  finance: FinanceState;
  onClose: () => void;
  onImport: (update: LocalStorageUpdate<FinanceState>) => Promise<boolean>;
  onImported: (message: string) => void;
}

export function CsvImportDrawer({ open, finance, onClose, onImport, onImported }: CsvImportDrawerProps) {
  const today = getLocalDateIso();
  const cashAccounts = finance.holdings.filter(transactionAccount);
  const [format, setFormat] = useState<BankCsvFormat>('auto');
  const [accountId, setAccountId] = useState(() => cashAccounts[0]?.id ?? '');
  const [csvText, setCsvText] = useState('');
  const [edits, setEdits] = useState<Record<number, { selected?: boolean; category?: SpendingCategory }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedAccountId = cashAccounts.some(a => a.id === accountId) ? accountId : (cashAccounts[0]?.id ?? '');

  const parsedRows = useMemo<ParsedBankCsvRow[]>(() => {
    if (!csvText.trim() || !selectedAccountId) return [];
    return parseBankCsv(csvText, format, finance, selectedAccountId, today).map(row => {
      const override = edits[row.rowIndex];
      return {
        ...row,
        selected: override?.selected ?? row.selected,
        category: override?.category ?? row.category,
      };
    });
  }, [csvText, edits, finance, format, selectedAccountId, today]);

  const selectedCount = parsedRows.filter(r => r.selected && !r.outOfRange).length;
  const duplicateCount = parsedRows.filter(r => r.duplicate).length;

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('CSV file must be 2 MB or smaller.');
      return;
    }
    setError('');
    setEdits({});
    setCsvText(await file.text());
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !selectedAccountId || selectedCount === 0) return;
    setBusy(true);
    setError('');
    try {
      let imported = 0;
      const saved = await onImport(current => {
        const res = applyImportedCsvRows(current, selectedAccountId, parsedRows, today);
        imported = res.importedCount;
        return res.nextFinance;
      });
      onClose();
      onImported(saved
        ? `Imported ${imported} ${imported === 1 ? 'transaction' : 'transactions'} from CSV.`
        : `Imported ${imported} transactions in this session; saving will retry.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to import CSV transactions.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppDrawer
      open={open}
      title="Import bank CSV"
      subtitle="Maybank, CIMB, Touch 'n Go eWallet, MAE, or standard CSV."
      onClose={onClose}
      onSubmit={handleSubmit}
      busy={busy}
      className="finance-page"
      footer={
        <>
          <button type="button" className="ui-button ui-secondary" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="ui-button ui-primary" disabled={busy || selectedCount === 0}>
            {busy ? 'Importing…' : `Import ${selectedCount} ${selectedCount === 1 ? 'row' : 'rows'}`}
          </button>
        </>
      }
    >
      <div className="ui-fields">
        <label>
          Bank / eWallet format
          <select value={format} disabled={busy} onChange={e => { setFormat(e.target.value as BankCsvFormat); setEdits({}); }}>
            <option value="auto">Auto-detect columns</option>
            <option value="maybank">Maybank</option>
            <option value="mae">MAE by Maybank</option>
            <option value="cimb">CIMB Clicks</option>
            <option value="tng">Touch &apos;n Go eWallet</option>
          </select>
        </label>
        <label>
          Target cash account
          <select value={selectedAccountId} disabled={busy} onChange={e => { setAccountId(e.target.value); setEdits({}); }}>
            {cashAccounts.map(h => <option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>)}
          </select>
        </label>
        <label>
          Upload CSV file
          <input type="file" accept=".csv,text/csv" disabled={busy} onChange={e => void handleFileChange(e)} />
        </label>
        <label>
          Or paste CSV text
          <textarea
            rows={4}
            value={csvText}
            disabled={busy}
            placeholder="Date,Description,Debit,Credit&#10;2026-11-20,Petronas Setel,50.00,"
            onChange={e => { setCsvText(e.target.value); setEdits({}); setError(''); }}
          />
        </label>

        {parsedRows.length > 0 && (
          <div className="csv-preview-box">
            <div className="csv-preview-head">
              <strong>{parsedRows.length} rows parsed</strong>
              <span>{selectedCount} selected{duplicateCount > 0 ? ` · ${duplicateCount} duplicate(s) skipped` : ''}</span>
            </div>
            <ul className="csv-preview-list">
              {parsedRows.slice(0, 60).map(row => (
                <li key={row.rowIndex} className={`csv-preview-row${row.duplicate ? ' is-duplicate' : ''}${row.outOfRange ? ' is-out-of-range' : ''}`}>
                  <label className="csv-preview-check">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      disabled={busy || row.outOfRange}
                      onChange={e => setEdits(prev => ({ ...prev, [row.rowIndex]: { ...prev[row.rowIndex], selected: e.target.checked } }))}
                    />
                    <span className="csv-preview-copy">
                      <strong>{row.description}</strong>
                      <small>
                        {row.date} · {row.kind === 'expense' ? `−${formatCurrency(row.amountCents / 100)}` : `+${formatCurrency(row.amountCents / 100)}`}
                        {row.duplicate ? ' · Possible duplicate' : ''}
                        {row.outOfRange ? ' · Outside ledger dates' : ''}
                      </small>
                    </span>
                  </label>
                  {row.kind === 'expense' && (
                    <select
                      aria-label={`Category for ${row.description}`}
                      value={row.category}
                      disabled={busy || row.outOfRange}
                      onChange={e => setEdits(prev => ({ ...prev, [row.rowIndex]: { ...prev[row.rowIndex], category: e.target.value as SpendingCategory } }))}
                    >
                      {SPENDING_CATEGORIES.map(cat => <option key={cat} value={cat}>{SPENDING_CATEGORY_LABELS[cat]}</option>)}
                    </select>
                  )}
                </li>
              ))}
            </ul>
            {parsedRows.length > 60 && <p className="ui-description">Showing first 60 rows in preview; all {selectedCount} selected rows will be imported.</p>}
          </div>
        )}
        {csvText.trim() && parsedRows.length === 0 && (
          <p className="ui-description">No valid rows found. Ensure the CSV has Date, Description, and Debit/Credit or Amount columns.</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </AppDrawer>
  );
}
