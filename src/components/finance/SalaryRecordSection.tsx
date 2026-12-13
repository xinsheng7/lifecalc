'use client';

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowUpRight, ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { TaxReliefTracker } from '@/src/components/finance/TaxReliefTracker';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import {
  createSalaryRecord,
  DEFAULT_SALARY_STATE,
  formatSalaryMonth,
  getCurrentSalaryMonth,
  isValidSalaryMonth,
  normalizeSalaryState,
  QUICK_ADD_SALARY_AMOUNT,
  SALARY_STORAGE_KEY,
  summarizeSalaryRecords,
} from '@/src/state/salary';
import type { SalaryRecord, SalaryState } from '@/src/state/salary';
import { commitSalaryToFinance } from '@/src/state/salaryFinanceBridge';
import {
  DEFAULT_TAX_TRACKER_STATE,
  normalizeTaxTrackerState,
  TAX_TRACKER_KEY,
} from '@/src/state/taxTracker';
import type { TaxTrackerState } from '@/src/state/taxTracker';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import {
  calculateMalaysiaStatutory,
  calculateMalaysiaTaxYearSummary,
  DEFAULT_TAX_RELIEFS,
  summarizeSalaryPcb,
} from '@/src/utils/malaysiaTax';
import type { MalaysiaTaxReliefs } from '@/src/utils/malaysiaTax';
import { isFinanceLedger, transactionAccount } from '@/src/utils/transactionLedger';

interface SalaryDraft {
  month: string;
  amount: number;
  note: string;
  pcbInput: string;
  grossAmount?: number;
  epfEmployeeRate: number;
  includeBreakdown: boolean;
}

interface UndoAction {
  message: string;
  restore: (current: SalaryState) => SalaryState;
}

function formatRecordedDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }).format(parsed);
}

export function SalaryRecordSection() {
  const [state, setState] = useLocalStorage<SalaryState>(
    SALARY_STORAGE_KEY,
    DEFAULT_SALARY_STATE,
    normalizeSalaryState,
  );
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const [taxTracker] = useLocalStorage<TaxTrackerState>(
    TAX_TRACKER_KEY,
    DEFAULT_TAX_TRACKER_STATE,
    normalizeTaxTrackerState,
  );
  const [taxPanelOpen, setTaxPanelOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'add' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SalaryDraft>(() => ({
    month: getCurrentSalaryMonth(),
    amount: QUICK_ADD_SALARY_AMOUNT,
    note: '',
    pcbInput: '',
    grossAmount: undefined,
    epfEmployeeRate: 11,
    includeBreakdown: false,
  }));
  const [estimatorGross, setEstimatorGross] = useState<number | null>(null);
  const [postTarget, setPostTarget] = useState<SalaryRecord | null>(null);
  const [postCashId, setPostCashId] = useState('');
  const [postEpfId, setPostEpfId] = useState('');
  const [postEpfAmount, setPostEpfAmount] = useState(0);
  const [postDate, setPostDate] = useState(() => getLocalDateIso());
  const [postBusy, setPostBusy] = useState(false);
  const [postError, setPostError] = useState('');
  const [postStatus, setPostStatus] = useState('');
  const [formError, setFormError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [undoNotice, setUndoNotice] = useState<UndoAction | null>(null);

  const currentMonth = getCurrentSalaryMonth();
  const summary = useMemo(
    () => summarizeSalaryRecords(state.records, currentMonth),
    [state.records, currentMonth],
  );
  const reliefs: MalaysiaTaxReliefs = state.taxReliefs ?? DEFAULT_TAX_RELIEFS;
  const pcbSummary = useMemo(
    () => summarizeSalaryPcb(state.records, reliefs, currentMonth),
    [state.records, reliefs, currentMonth],
  );
  const monthPcbByKey = useMemo(
    () => new Map(pcbSummary.months.map(entry => [entry.month, entry])),
    [pcbSummary.months],
  );
  const taxSummary = useMemo(
    () =>
      calculateMalaysiaTaxYearSummary({
        taxYear: taxTracker.selectedYear,
        receipts: taxTracker.receipts,
        yearConfig: taxTracker.years[String(taxTracker.selectedYear)],
        salaryRecords: state.records,
        salaryReliefs: reliefs,
      }),
    [taxTracker, state.records, reliefs],
  );
  const draftStatutory = useMemo(
    () => calculateMalaysiaStatutory({ grossMonthly: draft.grossAmount ?? 0, epfEmployeePercent: draft.epfEmployeeRate, reliefs }),
    [draft.epfEmployeeRate, draft.grossAmount, reliefs],
  );
  const drawerEstimatedPcb = useMemo(
    () =>
      draft.includeBreakdown && (draft.grossAmount ?? 0) > 0
        ? draftStatutory.estimatedMonthlyPcb
        : calculateMalaysiaStatutory({ grossMonthly: draft.amount, reliefs }).estimatedMonthlyPcb,
    [draft.amount, draft.grossAmount, draft.includeBreakdown, draftStatutory.estimatedMonthlyPcb, reliefs],
  );
  const latestRecord = summary.sortedRecords[0];
  const activeGross = estimatorGross ?? latestRecord?.grossAmount ?? (summary.monthlySalaryAmount > 0 ? summary.monthlySalaryAmount : 6000);
  const estimatorResult = useMemo(
    () => calculateMalaysiaStatutory({ grossMonthly: activeGross, reliefs }),
    [activeGross, reliefs],
  );
  const cashAccounts = finance.holdings.filter(transactionAccount);
  const epfAccounts = finance.holdings.filter(h => h.isEpf);
  const ledgerActive = isFinanceLedger(finance.ledger);

  const handleQuickAdd = () => {
    setSaveError('');
    const record = createSalaryRecord(QUICK_ADD_SALARY_AMOUNT, currentMonth);
    void setState(current => ({
      ...current,
      records: [record, ...current.records],
    }))
      .then(() => {
        setUndoNotice({
          message: `Added ${formatCurrency(record.amount)} salary for ${formatSalaryMonth(record.month)}.`,
          restore: current => ({
            ...current,
            records: current.records.filter(entry => entry.id !== record.id),
          }),
        });
      })
      .catch(error => {
        setSaveError(error instanceof Error ? error.message : 'Could not save salary record.');
      });
  };

  const openAddDrawer = () => {
    setFormError('');
    setEditingId(null);
    setDraft({
      month: currentMonth,
      amount: QUICK_ADD_SALARY_AMOUNT,
      note: '',
      pcbInput: '',
      grossAmount: undefined,
      epfEmployeeRate: 11,
      includeBreakdown: false,
    });
    setDrawerMode('add');
  };

  const openEditDrawer = (record: SalaryRecord) => {
    setFormError('');
    setEditingId(record.id);
    setDraft({
      month: record.month,
      amount: record.amount,
      note: record.note,
      pcbInput: record.pcb !== undefined ? String(record.pcb) : '',
      grossAmount: record.grossAmount,
      epfEmployeeRate: 11,
      includeBreakdown: record.grossAmount !== undefined,
    });
    setDrawerMode('edit');
  };

  const openPostDrawer = (record: SalaryRecord) => {
    const est = calculateMalaysiaStatutory({ grossMonthly: record.grossAmount ?? record.amount, reliefs });
    const defaultEpf = record.epfEmployee !== undefined && record.epfEmployer !== undefined
      ? Math.round((record.epfEmployee + record.epfEmployer) * 100) / 100
      : est.epfTotal;
    setPostTarget(record);
    setPostCashId(cashAccounts[0]?.id ?? '');
    setPostEpfId(epfAccounts[0]?.id ?? '');
    setPostEpfAmount(defaultEpf);
    setPostDate(getLocalDateIso());
    setPostError('');
  };

  const updateRelief = (field: keyof MalaysiaTaxReliefs, value: number) => {
    setSaveError('');
    void setState(current => ({
      ...current,
      taxReliefs: {
        ...(current.taxReliefs ?? DEFAULT_TAX_RELIEFS),
        [field]: Math.max(0, Number.isFinite(value) ? value : 0),
      },
    }));
  };

  const handlePostToFinance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!postTarget || postBusy) return;
    setPostBusy(true);
    setPostError('');
    try {
      const selectedCash = cashAccounts.find(a => a.id === postCashId) ?? cashAccounts[0];
      if (!selectedCash) throw new Error('Choose a flexible cash account in Finance.');
      const selectedEpf = epfAccounts.find(e => e.id === postEpfId) ?? epfAccounts[0];
      const result = await commitSalaryToFinance({
        recordId: postTarget.id,
        cashAccountId: selectedCash.id,
        epfHoldingId: selectedEpf?.id,
        epfAddition: postEpfAmount,
        postDate,
      });
      setPostTarget(null);
      setPostStatus(result.saved
        ? `Posted ${formatCurrency(result.record.amount)} (${formatSalaryMonth(result.record.month)}) to Finance${selectedEpf && postEpfAmount > 0 ? ` and added ${formatCurrency(postEpfAmount)} to ${selectedEpf.name}` : ''}.`
        : 'Salary post is pending save; check the storage status.');
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Unable to post salary to Finance.');
    } finally {
      setPostBusy(false);
    }
  };

  const closeDrawer = () => {
    setDrawerMode(null);
    setEditingId(null);
    setFormError('');
  };

  const handleSubmitDrawer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidSalaryMonth(draft.month)) {
      setFormError('Select a valid month.');
      return;
    }
    if (!Number.isFinite(draft.amount) || draft.amount < 0) {
      setFormError('Enter a valid non-negative salary amount.');
      return;
    }
    const trimmedPcb = draft.pcbInput.trim();
    let parsedExplicitPcb: number | undefined;
    if (trimmedPcb !== '') {
      const parsed = Number(trimmedPcb);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setFormError('Enter a valid non-negative PCB amount.');
        return;
      }
      parsedExplicitPcb = Math.round(parsed * 100) / 100;
    }
    setSaveError('');
    const cleanAmount = Math.round(draft.amount * 100) / 100;
    const cleanNote = draft.note.trim();
    const breakdownFields = draft.includeBreakdown && draft.grossAmount && draft.grossAmount > 0
      ? {
          grossAmount: Math.round(draft.grossAmount * 100) / 100,
          epfEmployee: draftStatutory.epfEmployee,
          epfEmployer: draftStatutory.epfEmployer,
          socsoEmployee: draftStatutory.socsoEmployee,
          eisEmployee: draftStatutory.eisEmployee,
        }
      : {};
    const finalPcb = parsedExplicitPcb !== undefined
      ? parsedExplicitPcb
      : draft.includeBreakdown && draft.grossAmount && draft.grossAmount > 0
        ? draftStatutory.estimatedMonthlyPcb
        : undefined;

    if (drawerMode === 'edit' && editingId) {
      const targetId = editingId;
      void setState(current => ({
        ...current,
        records: current.records.map(entry => {
          if (entry.id !== targetId) return entry;
          const nextEntry: SalaryRecord = {
            ...entry,
            month: draft.month,
            amount: cleanAmount,
            note: cleanNote,
            ...breakdownFields,
          };
          if (finalPcb !== undefined) nextEntry.pcb = finalPcb;
          else delete nextEntry.pcb;
          return nextEntry;
        }),
      }))
        .then(() => {
          closeDrawer();
        })
        .catch(error => {
          setFormError(error instanceof Error ? error.message : 'Could not update salary record.');
        });
      return;
    }

    const created: SalaryRecord = {
      ...createSalaryRecord(cleanAmount, draft.month, cleanNote),
      ...breakdownFields,
      ...(finalPcb !== undefined ? { pcb: finalPcb } : {}),
    };
    void setState(current => ({
      ...current,
      records: [created, ...current.records],
    }))
      .then(() => {
        closeDrawer();
        setUndoNotice({
          message: `Added ${formatCurrency(created.amount)} salary for ${formatSalaryMonth(created.month)}.`,
          restore: current => ({
            ...current,
            records: current.records.filter(entry => entry.id !== created.id),
          }),
        });
      })
      .catch(error => {
        setFormError(error instanceof Error ? error.message : 'Could not save salary record.');
      });
  };

  const handleDelete = (record: SalaryRecord) => {
    setSaveError('');
    void setState(current => ({
      ...current,
      records: current.records.filter(entry => entry.id !== record.id),
    }))
      .then(() => {
        setUndoNotice({
          message: `Removed ${formatCurrency(record.amount)} (${formatSalaryMonth(record.month)}).`,
          restore: current => ({
            ...current,
            records: current.records.some(entry => entry.id === record.id)
              ? current.records
              : [record, ...current.records],
          }),
        });
      })
      .catch(error => {
        setSaveError(error instanceof Error ? error.message : 'Could not delete salary record.');
      });
  };

  const handleUndo = () => {
    if (!undoNotice) return;
    const action = undoNotice;
    setUndoNotice(null);
    void setState(action.restore).catch(error => {
      setSaveError(error instanceof Error ? error.message : 'Could not undo last salary change.');
    });
  };

  const monthlySubtitle = summary.latestMonth
    ? `${summary.latestMonth === currentMonth ? formatSalaryMonth(summary.latestMonth) : `Latest: ${formatSalaryMonth(summary.latestMonth)}`}${summary.latestMonthCount > 1 ? ` · ${summary.latestMonthCount} entries` : ''}`
    : 'No monthly salary recorded yet';

  const accumulatedSubtitle = summary.sortedRecords.length > 0
    ? `${summary.sortedRecords.length} ${summary.sortedRecords.length === 1 ? 'record' : 'records'} across ${summary.distinctMonthsCount} ${summary.distinctMonthsCount === 1 ? 'month' : 'months'}`
    : 'Standalone record, not linked to other modules';

  const pcbSubtitle = pcbSummary.months.length === 0
    ? 'Estimated automatically as you log monthly salary'
    : pcbSummary.pcbSource === 'recorded'
      ? `Logged ${formatCurrency(pcbSummary.latestMonthPcb)}/mo across ${pcbSummary.months.length} ${pcbSummary.months.length === 1 ? 'month' : 'months'}`
      : pcbSummary.pcbSource === 'estimated'
        ? `Est. ${formatCurrency(pcbSummary.latestMonthPcb)}/mo across ${pcbSummary.months.length} ${pcbSummary.months.length === 1 ? 'month' : 'months'}`
        : `Latest ${formatCurrency(pcbSummary.latestMonthPcb)}/mo (${pcbSummary.recordedMonthsCount} logged, ${pcbSummary.estimatedMonthsCount} est.)`;

  const taxSummaryDescription = taxSummary.totalAnnualIncome > 0
    ? `YA ${taxSummary.taxYear}: Est. annual tax ${formatCurrency(taxSummary.estimatedAnnualTax)}${taxSummary.pcbPaid > 0 ? ` against ${formatCurrency(taxSummary.pcbPaid)} ${taxSummary.pcbSource === 'salary-estimated' ? 'est. ' : ''}PCB paid (${taxSummary.estimatedBalance >= 0 ? `est. refund ${formatCurrency(taxSummary.estimatedBalance)}` : `est. balance ${formatCurrency(Math.abs(taxSummary.estimatedBalance))}`})` : ''}.`
    : `Track YA ${taxSummary.taxYear} LHDN reliefs, deductible receipts, and PCB balance.`;

  return (
    <div className="finance-salary-workspace">
      {saveError && <p className="overview-balance-error" role="alert">{saveError}</p>}

      <div className="finance-kpis finance-salary-kpis">
        <section className="finance-kpi" aria-labelledby="salary-monthly-kpi">
          <h3 id="salary-monthly-kpi">Monthly salary</h3>
          <strong>{formatCurrency(summary.monthlySalaryAmount)}</strong>
          <small>{monthlySubtitle}</small>
        </section>

        <section className="finance-kpi finance-salary-kpi-total" aria-labelledby="salary-total-kpi">
          <h3 id="salary-total-kpi">Total accumulated income</h3>
          <strong>{formatCurrency(summary.totalAccumulated)}</strong>
          <small>{accumulatedSubtitle}</small>
        </section>

        <section className="finance-kpi finance-salary-kpi-pcb" aria-labelledby="salary-pcb-kpi">
          <h3 id="salary-pcb-kpi">Total PCB paid</h3>
          <strong>{formatCurrency(pcbSummary.totalPcbPaid)}</strong>
          <small>{pcbSubtitle}</small>
        </section>
      </div>

      <section className="finance-panel finance-salary-panel" aria-labelledby="salary-records-title">
        <div className="finance-panel-head finance-salary-head">
          <div>
            <h2 id="salary-records-title">Monthly salary records</h2>
            <p>Simple standalone income log. Changes here do not affect other Finance modules.</p>
          </div>
          <div className="finance-salary-actions">
            <button
              type="button"
              className="ui-button ui-primary"
              data-salary-quick-add="true"
              onClick={handleQuickAdd}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add RM5,100</span>
            </button>
            <button
              type="button"
              className="ui-button ui-secondary"
              onClick={openAddDrawer}
            >
              Add custom entry
            </button>
          </div>
        </div>

        {summary.sortedRecords.length > 0 ? (
          <ul className="finance-row-list finance-salary-list">
            {summary.sortedRecords.map(record => {
              const monthLabel = formatSalaryMonth(record.month);
              const recordedLabel = formatRecordedDate(record.recordedAt);
              const monthPcb = monthPcbByKey.get(record.month);
              const pcbText = record.pcb !== undefined
                ? `PCB ${formatCurrency(record.pcb)}`
                : monthPcb
                  ? `${monthPcb.recordCount > 1 ? 'Month est. PCB' : 'Est. PCB'} ${formatCurrency(monthPcb.pcbAmount)}`
                  : '';
              const metadataText = [
                record.note,
                record.grossAmount !== undefined
                  ? `Gross ${formatCurrency(record.grossAmount)}, EPF +${formatCurrency((record.epfEmployee ?? 0) + (record.epfEmployer ?? 0))}`
                  : '',
                pcbText,
                record.postedToFinanceAt ? 'Posted to Finance' : '',
                recordedLabel ? `Recorded ${recordedLabel}` : 'Saved locally',
              ].filter(Boolean).join(', ');
              return (
                <li key={record.id} className="finance-salary-row">
                  <div className="finance-row-copy">
                    <span className="finance-salary-month">{monthLabel}</span>
                    <small>{metadataText}</small>
                  </div>
                  <div className="finance-salary-row-end">
                    <strong className="finance-row-value">{formatCurrency(record.amount)}</strong>
                    <div className="finance-salary-row-actions">
                      {!record.postedToFinanceAt && cashAccounts.length > 0 && (
                        <button
                          type="button"
                          className="ui-button ui-secondary finance-salary-post-btn"
                          title="Post salary to Finance Activity and update EPF balance"
                          onClick={() => openPostDrawer(record)}
                        >
                          <ArrowUpRight size={14} aria-hidden="true" />
                          <span>Post to Finance</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="ui-icon-button"
                        aria-label={`Edit ${monthLabel} salary record`}
                        title="Edit record"
                        onClick={() => openEditDrawer(record)}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ui-icon-button finance-salary-delete-btn"
                        aria-label={`Delete ${monthLabel} salary record`}
                        title="Delete record"
                        onClick={() => handleDelete(record)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="finance-panel-empty">
            No salary records yet. Click <strong>Add RM5,100</strong> to record this month&apos;s salary immediately, or use <strong>Add custom entry</strong> for another amount or month.
          </p>
        )}
        {postStatus && <p className="ui-description" role="status">{postStatus}</p>}
      </section>

      <section className="finance-panel finance-salary-lhdn-header" aria-labelledby="salary-lhdn-title">
        <div className="finance-panel-head finance-salary-head">
          <div>
            <h2 id="salary-lhdn-title">Tax &amp; LHDN</h2>
            <p>{taxSummaryDescription}</p>
          </div>
          <button
            type="button"
            className="ui-button ui-secondary finance-salary-lhdn-toggle"
            aria-expanded={taxPanelOpen}
            onClick={() => setTaxPanelOpen(open => !open)}
          >
            <span>{taxPanelOpen ? 'Hide Tax & LHDN' : 'Show Tax & LHDN'}</span>
            {taxPanelOpen
              ? <ChevronUp size={15} aria-hidden="true" />
              : <ChevronDown size={15} aria-hidden="true" />}
          </button>
        </div>
      </section>

      {taxPanelOpen && (
        <>
          <TaxReliefTracker />

          <details className="finance-panel salary-estimator-disclosure">
            <summary>Monthly statutory &amp; LHDN tax estimator (EPF, SOCSO, EIS, PCB)</summary>
            <div className="salary-estimator-grid">
              <div className="salary-estimator-inputs">
                <NumberInput
                  id="salary-estimator-gross"
                  label="Gross monthly salary"
                  value={activeGross}
                  prefix="RM"
                  min={0}
                  step={100}
                  onChange={val => setEstimatorGross(val)}
                />
                <div className="salary-relief-grid">
                  <NumberInput id="relief-lifestyle" label="Lifestyle relief (max RM2,500)" value={reliefs.lifestyle} prefix="RM" min={0} step={100} onChange={val => updateRelief('lifestyle', Math.min(2500, val))} />
                  <NumberInput id="relief-medical" label="Medical & parents (max RM10,000)" value={reliefs.medical} prefix="RM" min={0} step={100} onChange={val => updateRelief('medical', Math.min(10000, val))} />
                  <NumberInput id="relief-sspn" label="SSPN education (max RM8,000)" value={reliefs.sspn} prefix="RM" min={0} step={100} onChange={val => updateRelief('sspn', Math.min(8000, val))} />
                  <NumberInput id="relief-ev-sport" label="EV / Sport (max RM3,500)" value={reliefs.evAndSport} prefix="RM" min={0} step={100} onChange={val => updateRelief('evAndSport', Math.min(3500, val))} />
                  <NumberInput id="relief-zakat" label="Annual Zakat rebate (100%)" value={reliefs.zakat} prefix="RM" min={0} step={50} onChange={val => updateRelief('zakat', val)} />
                </div>
              </div>
              <div className="salary-estimator-summary">
                <dl className="salary-breakdown-list">
                  <div><dt>Estimated net take-home</dt><dd className="is-positive"><strong>{formatCurrency(estimatorResult.estimatedNetMonthly)}</strong></dd></div>
                  <div><dt>EPF employee (11%)</dt><dd>−{formatCurrency(estimatorResult.epfEmployee)}</dd></div>
                  <div><dt>EPF employer ({activeGross <= 5000 ? '13%' : '12%'})</dt><dd>+{formatCurrency(estimatorResult.epfEmployer)}</dd></div>
                  <div><dt>Total EPF added / month</dt><dd><strong>{formatCurrency(estimatorResult.epfTotal)}</strong></dd></div>
                  <div><dt>SOCSO + EIS (employee)</dt><dd>−{formatCurrency(estimatorResult.socsoEmployee + estimatorResult.eisEmployee)}</dd></div>
                  <div><dt>Est. monthly PCB / MTD</dt><dd>−{formatCurrency(estimatorResult.estimatedMonthlyPcb)}</dd></div>
                  <div><dt>Annual total reliefs (incl. RM9k self + EPF)</dt><dd>{formatCurrency(estimatorResult.totalReliefs)}</dd></div>
                  <div><dt>Chargeable annual income</dt><dd>{formatCurrency(estimatorResult.chargeableIncome)}</dd></div>
                  <div><dt>Est. annual LHDN tax</dt><dd><strong>{formatCurrency(estimatorResult.estimatedAnnualTax)}</strong></dd></div>
                </dl>
              </div>
            </div>
          </details>
        </>
      )}

      <AppDrawer
        open={drawerMode !== null}
        title={drawerMode === 'edit' ? 'Edit salary record' : 'Add salary record'}
        subtitle="Saved locally in your standalone Salary log."
        onClose={closeDrawer}
        onSubmit={handleSubmitDrawer}
        footer={
          <DrawerActions
            onCancel={closeDrawer}
            label={drawerMode === 'edit' ? 'Save changes' : 'Add record'}
          />
        }
      >
        <div className="ui-fields">
          {formError && <p className="overview-balance-error" role="alert">{formError}</p>}
          <label htmlFor="salary-record-month">
            Month
            <input
              id="salary-record-month"
              type="month"
              required
              value={draft.month}
              onChange={event => {
                const month = event.currentTarget.value;
                setFormError('');
                setDraft(current => ({ ...current, month }));
              }}
            />
          </label>
          <NumberInput
            id="salary-record-amount"
            label="Salary amount"
            value={draft.amount}
            onChange={amount => {
              setFormError('');
              setDraft(current => ({ ...current, amount }));
            }}
            prefix="RM"
            min={0}
            step={0.01}
          />
          <div className="input-group">
            <div className="input-label-row">
              <label className="input-label" htmlFor="salary-record-pcb">Monthly PCB paid (optional)</label>
            </div>
            <div className="input-control">
              <span className="input-affix input-prefix">RM</span>
              <input
                id="salary-record-pcb"
                type="number"
                inputMode="decimal"
                min={0}
                step={0.01}
                placeholder={`Auto est. ${formatCurrency(drawerEstimatedPcb)}`}
                aria-describedby="salary-record-pcb-hint"
                value={draft.pcbInput}
                onChange={event => {
                  const pcbInput = event.currentTarget.value;
                  setFormError('');
                  setDraft(current => ({ ...current, pcbInput }));
                }}
              />
            </div>
            <p id="salary-record-pcb-hint" className="ui-description">Leave blank to auto-estimate from monthly salary.</p>
          </div>
          <details className="salary-breakdown-disclosure" open={draft.includeBreakdown}>
            <summary>Malaysian gross-to-net calculator (EPF, SOCSO, EIS, PCB)</summary>
            <div className="salary-breakdown-fields">
              <NumberInput
                id="salary-gross-amount"
                label="Gross salary"
                value={draft.grossAmount ?? 0}
                prefix="RM"
                min={0}
                step={50}
                onChange={grossAmount => setDraft(current => ({ ...current, grossAmount, includeBreakdown: grossAmount > 0 }))}
              />
              <NumberInput
                id="salary-epf-emp-rate"
                label="EPF employee rate"
                value={draft.epfEmployeeRate}
                suffix="%"
                min={0}
                step={0.5}
                onChange={epfEmployeeRate => setDraft(current => ({ ...current, epfEmployeeRate: Math.min(20, Math.max(0, epfEmployeeRate)) }))}
              />
              {(draft.grossAmount ?? 0) > 0 && (
                <div className="salary-drawer-preview">
                  <p className="ui-description">
                    EPF: −{formatCurrency(draftStatutory.epfEmployee)} emp / +{formatCurrency(draftStatutory.epfEmployer)} er · SOCSO/EIS: −{formatCurrency(draftStatutory.socsoEmployee + draftStatutory.eisEmployee)} · Est. PCB: −{formatCurrency(draftStatutory.estimatedMonthlyPcb)}
                  </p>
                  <button
                    type="button"
                    className="ui-button ui-secondary"
                    onClick={() => setDraft(current => ({ ...current, amount: draftStatutory.estimatedNetMonthly, includeBreakdown: true }))}
                  >
                    Use calculated net ({formatCurrency(draftStatutory.estimatedNetMonthly)})
                  </button>
                </div>
              )}
            </div>
          </details>
          <label htmlFor="salary-record-note">
            Note (optional)
            <input
              id="salary-record-note"
              type="text"
              maxLength={120}
              placeholder="e.g. Monthly salary, bonus, increment"
              value={draft.note}
              onChange={event => {
                const note = event.currentTarget.value;
                setDraft(current => ({ ...current, note }));
              }}
            />
          </label>
        </div>
      </AppDrawer>

      <AppDrawer
        open={postTarget !== null}
        title="Post salary to Finance & EPF"
        subtitle={postTarget ? `${formatSalaryMonth(postTarget.month)} · Net ${formatCurrency(postTarget.amount)}` : undefined}
        onClose={() => setPostTarget(null)}
        onSubmit={handlePostToFinance}
        busy={postBusy}
        footer={<DrawerActions onCancel={() => setPostTarget(null)} busy={postBusy} label="Post to Finance" />}
      >
        <div className="ui-fields">
          {postError && <p className="overview-balance-error" role="alert">{postError}</p>}
          <label>
            Deposit net salary into
            <select value={postCashId} disabled={postBusy} onChange={e => setPostCashId(e.target.value)}>
              {cashAccounts.map(h => <option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>)}
            </select>
          </label>
          <label>
            Post date
            <input type="date" value={postDate} max={getLocalDateIso()} min={ledgerActive ? finance.ledger?.cutoverDate : undefined} required disabled={postBusy} onChange={e => setPostDate(e.target.value)} />
          </label>
          {epfAccounts.length > 0 && (
            <>
              <label>
                EPF account to credit
                <select value={postEpfId} disabled={postBusy} onChange={e => setPostEpfId(e.target.value)}>
                  {epfAccounts.map(h => <option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>)}
                </select>
              </label>
              <NumberInput
                id="salary-post-epf"
                label="Total EPF contribution (employee + employer)"
                value={postEpfAmount}
                prefix="RM"
                min={0}
                step={1}
                onChange={setPostEpfAmount}
              />
            </>
          )}
          <p className="ui-description">
            {ledgerActive
              ? 'Records an income transaction in Finance Activity and an auditable EPF balance adjustment.'
              : 'Updates the selected cash account and EPF balance in Finance directly.'}
          </p>
        </div>
      </AppDrawer>

      {undoNotice && (
        <UndoNotice
          message={undoNotice.message}
          onUndo={handleUndo}
          onDismiss={() => setUndoNotice(null)}
        />
      )}
    </div>
  );
}
