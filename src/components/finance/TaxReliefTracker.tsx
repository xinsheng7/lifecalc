'use client';

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarClock, Copy, Pencil, Plus, Receipt, RefreshCw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_SALARY_STATE,
  normalizeSalaryState,
  SALARY_STORAGE_KEY,
} from '@/src/state/salary';
import type { SalaryState } from '@/src/state/salary';
import {
  createTaxReceipt,
  DEFAULT_TAX_TRACKER_STATE,
  formatTaxYearSummaryText,
  normalizeTaxTrackerState,
  TAX_TRACKER_KEY,
} from '@/src/state/taxTracker';
import type { TaxReceipt, TaxTrackerState } from '@/src/state/taxTracker';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import {
  calculateMalaysiaTaxYearSummary,
  LHDN_CATEGORY_BY_ID,
  LHDN_RELIEF_CATEGORIES,
  mapTaxSummaryToSalaryReliefs,
} from '@/src/utils/malaysiaTax';
import type { LhdnReliefCategoryId } from '@/src/utils/malaysiaTax';
import './tax-tracker.css';

interface ReceiptDraft {
  category: LhdnReliefCategoryId;
  title: string;
  amount: number;
  date: string;
  merchant: string;
  note: string;
}

interface IncomeDraft {
  useManualIncome: boolean;
  annualGrossOverride: number;
  bonusAmount: number;
  useManualPcb: boolean;
  pcbPaidYtd: number;
  autoIncludeSalaryStatutory: boolean;
}

const TAX_YEARS = [2025, 2026, 2027] as const;

function formatReceiptDate(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(parsed);
}

function defaultDateForYear(year: number): string {
  const today = getLocalDateIso();
  if (today.startsWith(`${year}-`)) return today;
  return `${year}-06-15`;
}

export function TaxReliefTracker() {
  const [tracker, setTracker] = useLocalStorage<TaxTrackerState>(
    TAX_TRACKER_KEY,
    DEFAULT_TAX_TRACKER_STATE,
    normalizeTaxTrackerState,
  );
  const [salary, setSalary] = useLocalStorage<SalaryState>(
    SALARY_STORAGE_KEY,
    DEFAULT_SALARY_STATE,
    normalizeSalaryState,
  );

  const [categoryFilter, setCategoryFilter] = useState<'all' | LhdnReliefCategoryId>('all');
  const [search, setSearch] = useState('');
  const [showZeroCategories, setShowZeroCategories] = useState(true);
  const [receiptDrawerOpen, setReceiptDrawerOpen] = useState(false);
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft>(() => ({
    category: 'lifestyle',
    title: '',
    amount: 0,
    date: defaultDateForYear(tracker.selectedYear),
    merchant: '',
    note: '',
  }));
  const [incomeDrawerOpen, setIncomeDrawerOpen] = useState(false);
  const [incomeDraft, setIncomeDraft] = useState<IncomeDraft>({
    useManualIncome: false,
    annualGrossOverride: 0,
    bonusAmount: 0,
    useManualPcb: false,
    pcbPaidYtd: 0,
    autoIncludeSalaryStatutory: true,
  });
  const [formError, setFormError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [undoAction, setUndoAction] = useState<{ message: string; restore: (c: TaxTrackerState) => TaxTrackerState } | null>(null);

  const selectedYear = tracker.selectedYear;
  const yearKey = String(selectedYear);
  const yearConfig = tracker.years[yearKey];

  const summary = useMemo(
    () =>
      calculateMalaysiaTaxYearSummary({
        taxYear: selectedYear,
        receipts: tracker.receipts,
        yearConfig,
        salaryRecords: salary.records,
        salaryReliefs: salary.taxReliefs,
      }),
    [selectedYear, tracker.receipts, yearConfig, salary.records, salary.taxReliefs],
  );

  const yearReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tracker.receipts
      .filter(r => r.taxYear === selectedYear)
      .filter(r => categoryFilter === 'all' || r.category === categoryFilter)
      .filter(r => {
        if (!q) return true;
        const cat = LHDN_CATEGORY_BY_ID[r.category]?.label.toLowerCase() ?? '';
        return (
          r.title.toLowerCase().includes(q)
          || (r.merchant?.toLowerCase().includes(q) ?? false)
          || (r.note?.toLowerCase().includes(q) ?? false)
          || cat.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [tracker.receipts, selectedYear, categoryFilter, search]);

  const visibleCategories = useMemo(
    () => showZeroCategories
      ? summary.categories
      : summary.categories.filter(c => c.claimedAmount > 0 || c.receiptCount > 0),
    [summary.categories, showZeroCategories],
  );

  const selectYear = (year: number) => {
    setStatusMessage('');
    void setTracker(current => ({ ...current, selectedYear: year }));
  };

  const openAddReceipt = (category: LhdnReliefCategoryId = 'lifestyle') => {
    setFormError('');
    setEditingReceiptId(null);
    setReceiptDraft({
      category,
      title: '',
      amount: 0,
      date: defaultDateForYear(selectedYear),
      merchant: '',
      note: '',
    });
    setReceiptDrawerOpen(true);
  };

  const openEditReceipt = (receipt: TaxReceipt) => {
    setFormError('');
    setEditingReceiptId(receipt.id);
    setReceiptDraft({
      category: receipt.category,
      title: receipt.title,
      amount: receipt.amount,
      date: receipt.date,
      merchant: receipt.merchant ?? '',
      note: receipt.note ?? '',
    });
    setReceiptDrawerOpen(true);
  };

  const handleSaveReceipt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!receiptDraft.title.trim()) {
      setFormError('Enter a description for this receipt.');
      return;
    }
    if (!Number.isFinite(receiptDraft.amount) || receiptDraft.amount <= 0) {
      setFormError('Enter a receipt amount greater than RM0.');
      return;
    }
    const receiptYear = Number(receiptDraft.date.slice(0, 4));
    const targetYear = Number.isInteger(receiptYear) && receiptYear >= 2020 && receiptYear <= 2040
      ? receiptYear
      : selectedYear;

    if (editingReceiptId) {
      const targetId = editingReceiptId;
      void setTracker(current => ({
        ...current,
        receipts: current.receipts.map(item =>
          item.id === targetId
            ? {
                ...item,
                taxYear: targetYear,
                category: receiptDraft.category,
                title: receiptDraft.title.trim().slice(0, 140),
                amount: Math.round(receiptDraft.amount * 100) / 100,
                date: receiptDraft.date,
                merchant: receiptDraft.merchant.trim() ? receiptDraft.merchant.trim().slice(0, 100) : undefined,
                note: receiptDraft.note.trim() ? receiptDraft.note.trim().slice(0, 240) : undefined,
              }
            : item,
        ),
      }));
      setReceiptDrawerOpen(false);
      setStatusMessage('Receipt updated.');
      return;
    }

    const created = createTaxReceipt({
      taxYear: targetYear,
      category: receiptDraft.category,
      title: receiptDraft.title,
      amount: receiptDraft.amount,
      date: receiptDraft.date,
      merchant: receiptDraft.merchant,
      note: receiptDraft.note,
    });
    void setTracker(current => ({
      ...current,
      selectedYear: targetYear,
      receipts: [created, ...current.receipts],
    }));
    setReceiptDrawerOpen(false);
    setUndoAction({
      message: `Added ${formatCurrency(created.amount)} under ${LHDN_CATEGORY_BY_ID[created.category].shortLabel}.`,
      restore: current => ({
        ...current,
        receipts: current.receipts.filter(r => r.id !== created.id),
      }),
    });
  };

  const handleDeleteReceipt = (receipt: TaxReceipt) => {
    void setTracker(current => ({
      ...current,
      receipts: current.receipts.filter(r => r.id !== receipt.id),
    }));
    setUndoAction({
      message: `Removed "${receipt.title}" (${formatCurrency(receipt.amount)}).`,
      restore: current => ({
        ...current,
        receipts: current.receipts.some(r => r.id === receipt.id)
          ? current.receipts
          : [receipt, ...current.receipts],
      }),
    });
  };

  const openIncomeDrawer = () => {
    setFormError('');
    setIncomeDraft({
      useManualIncome: yearConfig?.annualGrossOverride !== undefined,
      annualGrossOverride: yearConfig?.annualGrossOverride ?? summary.annualGrossIncome,
      bonusAmount: yearConfig?.bonusAmount ?? 0,
      useManualPcb: yearConfig?.pcbPaidYtd !== undefined,
      pcbPaidYtd: yearConfig?.pcbPaidYtd ?? summary.pcbPaid,
      autoIncludeSalaryStatutory: yearConfig?.autoIncludeSalaryStatutory !== false,
    });
    setIncomeDrawerOpen(true);
  };

  const handleSaveIncomeConfig = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void setTracker(current => {
      const nextYearCfg = {
        ...(incomeDraft.useManualIncome ? { annualGrossOverride: Math.max(0, incomeDraft.annualGrossOverride) } : {}),
        ...(incomeDraft.bonusAmount > 0 ? { bonusAmount: Math.max(0, incomeDraft.bonusAmount) } : {}),
        ...(incomeDraft.useManualPcb ? { pcbPaidYtd: Math.max(0, incomeDraft.pcbPaidYtd) } : {}),
        autoIncludeSalaryStatutory: incomeDraft.autoIncludeSalaryStatutory,
      };
      return {
        ...current,
        years: {
          ...current.years,
          [yearKey]: nextYearCfg,
        },
      };
    });
    setIncomeDrawerOpen(false);
    setStatusMessage(`Updated YA ${selectedYear} income settings.`);
  };

  const handleSyncToSalary = async () => {
    const mapped = mapTaxSummaryToSalaryReliefs(summary);
    await setSalary(current => ({
      ...current,
      taxReliefs: mapped,
    }));
    setStatusMessage(`Synced YA ${selectedYear} relief totals to the Salary PCB estimator.`);
  };

  const handleCopySummary = async () => {
    const text = formatTaxYearSummaryText(summary, tracker.receipts);
    try {
      await navigator.clipboard.writeText(text);
      setStatusMessage(`Copied YA ${selectedYear} MyTax summary to clipboard.`);
    } catch {
      setStatusMessage('Clipboard unavailable in this browser.');
    }
  };

  const incomeSourceLabel = summary.incomeSource === 'manual'
    ? 'Manual YA income'
    : summary.incomeSource === 'salary-records'
      ? `${summary.salaryMonthsRecorded} months from Salary`
      : summary.incomeSource === 'salary-annualized'
        ? `Annualized from ${summary.salaryMonthsRecorded} Salary ${summary.salaryMonthsRecorded === 1 ? 'month' : 'months'}`
        : 'No income set yet';

  return (
    <div className="tax-tracker-workspace">
      <div className="tax-toolbar-bar">
        <div className="tax-year-group">
          <div className="tax-year-pills" role="group" aria-label="Year of Assessment">
            {TAX_YEARS.map(year => (
              <button
                key={year}
                type="button"
                className="tax-year-pill"
                aria-pressed={selectedYear === year}
                onClick={() => selectYear(year)}
              >
                YA {year}
              </button>
            ))}
          </div>
          <span className="tax-deadline-badge">
            <CalendarClock size={14} aria-hidden="true" />
            <span>
              {summary.daysLeftInYear > 0
                ? `${summary.daysLeftInYear} days left to claim for YA ${selectedYear}`
                : `YA ${selectedYear} claim window closed`}
            </span>
          </span>
        </div>

        <div className="tax-toolbar-actions">
          <button type="button" className="ui-button ui-secondary" onClick={openIncomeDrawer}>
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>YA income &amp; PCB</span>
          </button>
          <button type="button" className="ui-button ui-secondary" onClick={() => void handleSyncToSalary()}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>Sync to Salary</span>
          </button>
          <button type="button" className="ui-button ui-secondary" onClick={() => void handleCopySummary()}>
            <Copy size={15} aria-hidden="true" />
            <span>Copy MyTax summary</span>
          </button>
          <button type="button" className="ui-button ui-primary" onClick={() => openAddReceipt()}>
            <Plus size={16} aria-hidden="true" />
            <span>Add receipt</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <p className="tax-status-note" role="status" aria-live="polite">
          {statusMessage}
        </p>
      )}

      <div className="finance-kpis tax-kpis">
        <section className="finance-kpi" aria-labelledby="tax-kpi-payable">
          <h3 id="tax-kpi-payable">Est. YA {selectedYear} tax</h3>
          <strong>{formatCurrency(summary.estimatedAnnualTax)}</strong>
          <small>Effective rate {summary.effectiveRate.toFixed(1)}% of annual income</small>
        </section>

        <section className="finance-kpi" data-tone="positive" aria-labelledby="tax-kpi-saved">
          <h3 id="tax-kpi-saved">Tax saved by reliefs</h3>
          <strong>{formatCurrency(summary.totalTaxSavedByReliefs)}</strong>
          <small>
            {summary.potentialExtraSavings > 0
              ? `Up to ${formatCurrency(summary.potentialExtraSavings)} more available`
              : 'All relief savings captured'}
          </small>
        </section>

        <section className="finance-kpi" aria-labelledby="tax-kpi-chargeable">
          <h3 id="tax-kpi-chargeable">Chargeable income</h3>
          <strong>{formatCurrency(summary.chargeableIncome)}</strong>
          <small>Marginal bracket {(summary.marginalRate * 100).toFixed(0)}%</small>
        </section>

        <section
          className="finance-kpi"
          data-tone={summary.pcbPaid > 0 ? (summary.estimatedBalance >= 0 ? 'positive' : 'negative') : undefined}
          aria-labelledby="tax-kpi-balance"
        >
          <h3 id="tax-kpi-balance">
            {summary.pcbPaid > 0
              ? summary.estimatedBalance >= 0
                ? 'Est. tax refund'
                : 'Est. balance payable'
              : 'Total reliefs claimed'}
          </h3>
          <strong>
            {summary.pcbPaid > 0
              ? formatCurrency(Math.abs(summary.estimatedBalance))
              : formatCurrency(summary.totalReliefs)}
          </strong>
          <small>
            {summary.pcbPaid > 0
              ? summary.pcbSource === 'salary-estimated'
                ? `Against ${formatCurrency(summary.pcbPaid)} est. PCB paid`
                : `Against ${formatCurrency(summary.pcbPaid)} PCB paid`
              : `Includes RM9,000 individual relief`}
          </small>
        </section>
      </div>

      <section className="tax-income-strip" aria-label="Tax year income basis">
        <dl className="tax-income-facts">
          <div>
            <dt>Annual income basis</dt>
            <dd>{formatCurrency(summary.totalAnnualIncome)}</dd>
          </div>
          <div>
            <dt>Individual relief (auto)</dt>
            <dd>{formatCurrency(summary.individualRelief)}</dd>
          </div>
          <div>
            <dt>Optional reliefs claimed</dt>
            <dd>{formatCurrency(summary.totalOptionalReliefs)}</dd>
          </div>
          {summary.zakatRebate > 0 && (
            <div>
              <dt>Zakat rebate</dt>
              <dd>{formatCurrency(summary.zakatRebate)}</dd>
            </div>
          )}
        </dl>
        <span className="tax-source-chip">{incomeSourceLabel}</span>
      </section>

      <section className="finance-panel" aria-labelledby="tax-relief-quotas-title">
        <div className="finance-panel-head">
          <div>
            <h2 id="tax-relief-quotas-title">LHDN relief caps and remaining quota</h2>
            <p>Track deductible receipts against YA {selectedYear} statutory limits.</p>
          </div>
          <label className="tax-checkbox-row">
            <input
              type="checkbox"
              checked={showZeroCategories}
              onChange={event => setShowZeroCategories(event.currentTarget.checked)}
            />
            <span>Show unused categories</span>
          </label>
        </div>

        <div className="tax-categories-grid">
          {visibleCategories.map(cat => {
            const isFull = cat.remainingQuota !== null && cat.remainingQuota <= 0;
            return (
              <article
                key={cat.meta.id}
                className={`tax-category-card${isFull ? ' is-full' : ''}`}
                aria-label={cat.meta.label}
              >
                <div className="tax-category-head">
                  <div className="tax-category-title">
                    <h3>{cat.meta.label}</h3>
                    <small>{cat.meta.examples}</small>
                  </div>
                  <button
                    type="button"
                    className="ui-button ui-secondary tax-category-add"
                    aria-label={`Add receipt for ${cat.meta.label}`}
                    onClick={() => openAddReceipt(cat.meta.id)}
                  >
                    + Add
                  </button>
                </div>

                <div className="tax-category-amounts">
                  <strong>{formatCurrency(cat.claimedAmount)}</strong>
                  <span>
                    {cat.meta.cap === null
                      ? '100% direct rebate'
                      : `of ${formatCurrency(cat.meta.cap)} cap`}
                  </span>
                </div>

                {cat.meta.cap !== null && (
                  <div
                    className="tax-progress-track"
                    role="progressbar"
                    aria-label={`${cat.meta.label} relief usage`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={cat.utilizationPercent}
                  >
                    <span className="tax-progress-fill" style={{ width: `${cat.utilizationPercent}%` }} />
                  </div>
                )}

                <div className="tax-category-meta">
                  <span>
                    {cat.meta.cap === null
                      ? `${cat.receiptCount} ${cat.receiptCount === 1 ? 'entry' : 'entries'}`
                      : isFull
                        ? 'Cap reached'
                        : `${formatCurrency(cat.remainingQuota ?? 0)} remaining`}
                  </span>
                  <span className="tax-category-saved">
                    {cat.estimatedTaxSaved > 0
                      ? `Saves ${formatCurrency(cat.estimatedTaxSaved)}`
                      : cat.potentialExtraSavings > 0
                        ? `Up to ${formatCurrency(cat.potentialExtraSavings)} tax saved`
                        : 'No tax impact yet'}
                  </span>
                </div>

                {cat.autoStatutoryAmount > 0 && (
                  <span className="tax-category-auto-note">
                    Includes {formatCurrency(cat.autoStatutoryAmount)} estimated from Salary statutory contributions
                  </span>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="finance-panel" aria-labelledby="tax-receipts-title">
        <div className="finance-panel-head">
          <div>
            <h2 id="tax-receipts-title">Deductible receipts ({yearReceipts.length})</h2>
            <p>Actual receipts recorded for YA {selectedYear}. Keep official invoices for 7 years per LHDN rules.</p>
          </div>
          <button type="button" className="ui-button ui-secondary" onClick={() => openAddReceipt()}>
            <Receipt size={15} aria-hidden="true" />
            <span>Log receipt</span>
          </button>
        </div>

        <div className="tax-receipts-controls">
          <input
            type="search"
            aria-label="Filter tax receipts"
            placeholder="Search description, merchant, or category"
            value={search}
            onChange={event => setSearch(event.currentTarget.value)}
          />
          <select
            aria-label="Filter by relief category"
            value={categoryFilter}
            onChange={event => setCategoryFilter(event.currentTarget.value as 'all' | LhdnReliefCategoryId)}
          >
            <option value="all">All categories</option>
            {LHDN_RELIEF_CATEGORIES.map(cat => (
              <option key={cat.id} value={cat.id}>{cat.label}</option>
            ))}
          </select>
        </div>

        {yearReceipts.length > 0 ? (
          <ul className="finance-row-list">
            {yearReceipts.map(receipt => {
              const catMeta = LHDN_CATEGORY_BY_ID[receipt.category];
              return (
                <li key={receipt.id} className="tax-receipt-row">
                  <div className="finance-row-copy">
                    <strong>{receipt.title}</strong>
                    <div className="tax-receipt-meta">
                      <span className="tax-receipt-cat-badge">{catMeta?.shortLabel ?? receipt.category}</span>
                      <span>{formatReceiptDate(receipt.date)}</span>
                      {receipt.merchant && <span>{receipt.merchant}</span>}
                      {receipt.note && <span>{receipt.note}</span>}
                    </div>
                  </div>
                  <div className="tax-receipt-end">
                    <strong>{formatCurrency(receipt.amount)}</strong>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Edit receipt ${receipt.title}`}
                      title="Edit receipt"
                      onClick={() => openEditReceipt(receipt)}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="ui-icon-button"
                      aria-label={`Delete receipt ${receipt.title}`}
                      title="Delete receipt"
                      onClick={() => handleDeleteReceipt(receipt)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="finance-panel-empty">
            No receipts logged for YA {selectedYear} yet. Add lifestyle, medical, sports, insurance, or SSPN receipts to calculate your exact LHDN tax savings.
          </p>
        )}

        <details className="tax-methodology">
          <summary>How LHDN tax and relief savings are estimated</summary>
          <p>
            Calculations use Malaysian resident individual progressive tax rates (0% up to RM5,000 through 30% above RM2,000,000), the automatic RM9,000 individual relief, and the RM400 small-income tax rebate when chargeable income is RM35,000 or below.
          </p>
          <p>
            Relief caps follow YA 2025/2026 LHDN guidelines. Sub-limits inside combined categories (such as dental or full medical checkup caps) are not enforced separately. Confirm final eligibility on MyTax before e-Filing.
          </p>
        </details>
      </section>

      <AppDrawer
        open={receiptDrawerOpen}
        title={editingReceiptId ? 'Edit tax receipt' : 'Add deductible receipt'}
        subtitle={`Saved locally for YA ${selectedYear}`}
        onClose={() => setReceiptDrawerOpen(false)}
        onSubmit={handleSaveReceipt}
        footer={
          <DrawerActions
            onCancel={() => setReceiptDrawerOpen(false)}
            label={editingReceiptId ? 'Save changes' : 'Add receipt'}
          />
        }
      >
        <div className="ui-fields">
          {formError && <p className="overview-balance-error" role="alert">{formError}</p>}
          <label htmlFor="tax-receipt-category">
            LHDN relief category
            <select
              id="tax-receipt-category"
              value={receiptDraft.category}
              onChange={event => {
                const category = event.currentTarget.value as LhdnReliefCategoryId;
                setReceiptDraft(c => ({ ...c, category }));
              }}
            >
              {LHDN_RELIEF_CATEGORIES.map(cat => (
                <option key={cat.id} value={cat.id}>
                  {cat.label} ({cat.cap === null ? 'Rebate' : `max ${formatCurrency(cat.cap)}`})
                </option>
              ))}
            </select>
          </label>
          <p className="ui-description">{LHDN_CATEGORY_BY_ID[receiptDraft.category]?.examples}</p>
          <label htmlFor="tax-receipt-title">
            Description
            <input
              id="tax-receipt-title"
              type="text"
              required
              maxLength={140}
              placeholder="e.g. Unifi broadband, running shoes, dental checkup"
              value={receiptDraft.title}
              onChange={event => {
                const title = event.currentTarget.value;
                setFormError('');
                setReceiptDraft(c => ({ ...c, title }));
              }}
            />
          </label>
          <NumberInput
            id="tax-receipt-amount"
            label="Receipt amount"
            value={receiptDraft.amount}
            prefix="RM"
            min={0}
            step={10}
            onChange={amount => {
              setFormError('');
              setReceiptDraft(c => ({ ...c, amount }));
            }}
          />
          <label htmlFor="tax-receipt-date">
            Receipt date
            <input
              id="tax-receipt-date"
              type="date"
              required
              value={receiptDraft.date}
              onChange={event => {
                const date = event.currentTarget.value;
                setReceiptDraft(c => ({ ...c, date }));
              }}
            />
          </label>
          <label htmlFor="tax-receipt-merchant">
            Merchant / provider (optional)
            <input
              id="tax-receipt-merchant"
              type="text"
              maxLength={100}
              placeholder="e.g. Apple Malaysia, Clinic, PTPTN"
              value={receiptDraft.merchant}
              onChange={event => {
                const merchant = event.currentTarget.value;
                setReceiptDraft(c => ({ ...c, merchant }));
              }}
            />
          </label>
          <label htmlFor="tax-receipt-note">
            Receipt reference or note (optional)
            <input
              id="tax-receipt-note"
              type="text"
              maxLength={240}
              placeholder="e.g. Invoice #1234, kept in Google Drive"
              value={receiptDraft.note}
              onChange={event => {
                const note = event.currentTarget.value;
                setReceiptDraft(c => ({ ...c, note }));
              }}
            />
          </label>
        </div>
      </AppDrawer>

      <AppDrawer
        open={incomeDrawerOpen}
        title={`YA ${selectedYear} income and PCB`}
        subtitle="Configure income basis for tax bracket calculations"
        onClose={() => setIncomeDrawerOpen(false)}
        onSubmit={handleSaveIncomeConfig}
        footer={
          <DrawerActions
            onCancel={() => setIncomeDrawerOpen(false)}
            label="Save settings"
          />
        }
      >
        <div className="ui-fields">
          <label className="tax-checkbox-row">
            <input
              type="checkbox"
              checked={incomeDraft.useManualIncome}
              onChange={event => {
                const useManualIncome = event.currentTarget.checked;
                setIncomeDraft(c => ({ ...c, useManualIncome }));
              }}
            />
            <span>Enter manual annual gross income instead of reading Salary records</span>
          </label>
          {incomeDraft.useManualIncome && (
            <NumberInput
              id="tax-annual-gross"
              label="Annual gross salary (excluding bonus)"
              value={incomeDraft.annualGrossOverride}
              prefix="RM"
              min={0}
              step={1000}
              onChange={annualGrossOverride => setIncomeDraft(c => ({ ...c, annualGrossOverride }))}
            />
          )}
          <NumberInput
            id="tax-annual-bonus"
            label="Additional annual bonus / taxable allowance"
            value={incomeDraft.bonusAmount}
            prefix="RM"
            min={0}
            step={500}
            onChange={bonusAmount => setIncomeDraft(c => ({ ...c, bonusAmount }))}
          />
          <label className="tax-checkbox-row">
            <input
              type="checkbox"
              checked={incomeDraft.autoIncludeSalaryStatutory}
              onChange={event => {
                const autoIncludeSalaryStatutory = event.currentTarget.checked;
                setIncomeDraft(c => ({ ...c, autoIncludeSalaryStatutory }));
              }}
            />
            <span>Auto-include employee EPF (up to RM4,000) and SOCSO/EIS (up to RM350)</span>
          </label>
          <label className="tax-checkbox-row">
            <input
              type="checkbox"
              checked={incomeDraft.useManualPcb}
              onChange={event => {
                const useManualPcb = event.currentTarget.checked;
                setIncomeDraft(c => ({ ...c, useManualPcb }));
              }}
            />
            <span>Enter total PCB / MTD already deducted (from EA form or payslips)</span>
          </label>
          {incomeDraft.useManualPcb && (
            <NumberInput
              id="tax-pcb-paid"
              label="Total PCB / MTD paid for year"
              value={incomeDraft.pcbPaidYtd}
              prefix="RM"
              min={0}
              step={100}
              onChange={pcbPaidYtd => setIncomeDraft(c => ({ ...c, pcbPaidYtd }))}
            />
          )}
        </div>
      </AppDrawer>

      {undoAction && (
        <UndoNotice
          message={undoAction.message}
          onUndo={() => {
            const action = undoAction;
            setUndoAction(null);
            void setTracker(action.restore);
          }}
          onDismiss={() => setUndoAction(null)}
        />
      )}
    </div>
  );
}
