import { X } from 'lucide-react';
import { commitmentSummary } from '@/src/utils/commitmentSummary';
import { PlannedPurchases } from './PlannedPurchases';
import { useEffect, useRef, useState } from 'react';
import { ImpactIcon, categoryIcon } from './ImpactIcon';
export { categoryIcon } from './ImpactIcon';
import type { FormEvent, PointerEvent } from 'react';
import type { FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import { regularCommitmentAmount } from '@/src/state/lists';
import type { ListItem } from '@/src/state/lists';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';
import { formatCurrency } from '@/src/utils/formatters';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { monthKey, purchaseImpactAt, savingsImpact } from '@/src/utils/savingsImpact';
import './savings-impact.css';

type Draft = { id?: string; kind: 'commitment' | 'purchase'; name: string; amount: string; months: number; month: string; mode: 'cash' | 'installment'; enabled: boolean; originalAmount?: number; amountChanged?: boolean };
const labelMonth = (key: string) => new Date(key + '-01T12:00:00').toLocaleDateString('en-MY', { month: 'short', year: 'numeric' });
const templates = { commitment: ['Car loan', 'Phone installment', 'Personal loan', 'Other commitment'], purchase: ['Phone', 'Laptop', 'Holiday', 'Other purchase'] };

export function SavingsImpactPlanner({ finance, goals, onFinance, onGoals, onOpen }: {
  finance: FinanceState; goals: GoalsState;
  onFinance: (fn: (current: FinanceState) => FinanceState) => Promise<boolean>;
  onGoals: (fn: (current: GoalsState) => GoalsState) => Promise<boolean>;
  onOpen: (tool: string) => void;
}) {
  const [items, setItems] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [period, setPeriod] = useState(12);
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDismiss = useDialogBackdropDismiss(() => dialog.current?.close(), busy);
  useEffect(() => { if (draft && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [draft]);
  const [status, setStatus] = useState('');
  const [formError, setFormError] = useState('');
  const today = new Date();
  const currentMonth = monthKey(today);
  const result = savingsImpact(finance, goals, items, today, period);
  const last = period - 1;
  const commitments = items.filter(i => i.kind === 'commitment' && !i.done);
  const lines = [result.baseline, result.existing, result.planned];
  const scenarioNames = ['Without commitments', 'Existing commitments', 'Selected shopping'];
  const values = [result.opening, ...lines.flatMap(rows => rows.map(r => r.closing))];
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  const y = (n: number) => 18 + (max - n) / range * 154;
  const points = (rows: typeof result.planned) => [result.opening, ...rows.map(r => r.closing)].map((n, i) => `${60 + i / period * 680},${y(n)}`).join(' ');
  const identicalPaths = scenarioNames.flatMap((name, i) => scenarioNames.slice(i + 1).flatMap((other, offset) => lines[i].every((row, index) => row.closing === lines[i + offset + 1][index].closing) ? [`${name} and ${other}`] : []));
  function exploreChart(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const x = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()).x;
    setSelectedMonthIndex(Math.max(0, Math.min(period - 1, Math.round((x - 60) / 680 * period) - 1)));
  }

  async function write(fn: (current: ListItem[]) => ListItem[], message: string) {
    setBusy(true);
    try { const saved = await setItems(fn); setStatus(saved ? message : 'Changes kept locally; saving will retry.'); return true; }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Could not save changes.'); return false; }
    finally { setBusy(false); }
  }
  function start(kind: Draft['kind']) { setFormError(''); setDraft({ kind, name: '', amount: '', months: 12, month: currentMonth, mode: 'cash', enabled: true }); }
  function edit(item: ListItem) {
    setFormError('');
    const purchase = item.purchasePlan;
    setDraft({ id: item.id, kind: item.kind as Draft['kind'], name: item.name, amount: item.price === null ? '' : String(Number(item.price.toFixed(2))), originalAmount: item.price ?? undefined, months: item.kind === 'purchase' ? purchase?.months ?? 12 : item.months ?? 12, month: item.kind === 'purchase' ? purchase?.month ?? currentMonth : item.startMonth ?? currentMonth, mode: purchase?.mode ?? 'cash', enabled: purchase?.enabled ?? false });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    const amount = draft.amountChanged || draft.originalAmount === undefined ? Number(draft.amount) : draft.originalAmount;
    if (!draft.name.trim() || draft.amount === '' || !Number.isFinite(amount) || amount <= 0 || amount > 999999999.99 || !Number.isInteger(draft.months) || draft.months < 1 || draft.months > 600 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.month)) { setFormError('Enter a name, positive amount, valid month and 1–600 payments.'); return; }
    const newItem: ListItem = { id: draft.id ?? crypto.randomUUID(), kind: draft.kind, name: draft.name.trim(), price: amount, done: false,
      ...(draft.kind === 'commitment' ? { startMonth: draft.month, months: draft.months, totalPrice: amount * draft.months } : { purchasePlan: { enabled: draft.enabled, mode: draft.mode, months: draft.months, month: draft.month } }) };
    if (await write(current => draft.id ? current.map(item => item.id === draft.id ? { ...item, ...newItem } : item) : [...current, newItem], 'Plan saved. Projection updated.')) setDraft(null);
  }


  return <section className="savings-impact" aria-labelledby="savings-impact-title">
    <header className="impact-heading"><div><p className="eyebrow">Your money, with and without the plans</p><h2 id="savings-impact-title">Savings impact</h2><p>Existing commitments + things you want to buy, in one view.</p></div><div className="impact-actions"><button type="button" onClick={() => start('commitment')}>+ Commitment</button><button type="button" onClick={() => start('purchase')}>+ Want to buy</button></div></header>
    <div className="impact-summary" aria-label="Savings comparison">
      <div><i className="impact-icon-tile"><ImpactIcon name="wallet" /></i><span>Available Cash</span><strong>{formatCurrency(result.opening)}</strong><small>Actual liquid balance</small></div>
      <div><i className="impact-icon-tile"><ImpactIcon name="calendar" /></i><span>Monthly Commitments</span><strong>{formatCurrency(result.existingNow)}</strong><small>{formatCurrency(result.baseline[last].closing - result.existing[last].closing)} lower savings over {period} months</small></div>
      <div><i className="impact-icon-tile"><ImpactIcon name="shopping" /></i><span>Planned Shopping</span><strong>{formatCurrency(result.shoppingNow)}</strong><small>First forecast month</small></div>
      <div data-negative={result.planned[last].closing < 0}><i className="impact-icon-tile"><ImpactIcon name="trend" /></i><span>Projected Savings</span><strong>{formatCurrency(result.planned[last].closing)}</strong><small>{formatCurrency(result.existing[last].closing - result.planned[last].closing)} lower with shopping · {labelMonth(result.planned[last].month)}</small></div>
    </div>
    <details className="impact-explanation"><summary>How this forecast works</summary><p>Full-month forecast starting {labelMonth(currentMonth)}, using today's saved cash plus the full monthly income and budget. Uses the same next-month starting point as Balance Timeline.</p></details>
    <section className="card impact-chart" aria-label="Projected savings comparison">
      <div className="impact-chart-heading"><h3>See the difference</h3><div className="impact-segments" aria-label="Forecast period">{[6, 12, 24].map(n => <button type="button" key={n} aria-pressed={period === n} onClick={() => { setPeriod(n); setSelectedMonthIndex(index => Math.min(index, n - 1)); }}><span>{n} months</span></button>)}</div></div>
      <div className="impact-chart-plot">
      <svg viewBox="0 0 800 205" role="img" aria-label={`Projected savings over ${period} months. Selected month: ${labelMonth(result.planned[selectedMonthIndex].month)}. End balance without commitments: ${formatCurrency(result.baseline[last].closing)}. With existing commitments: ${formatCurrency(result.existing[last].closing)}. With selected shopping: ${formatCurrency(result.planned[last].closing)}.`} onPointerDown={exploreChart} onPointerMove={exploreChart}>
        {[min, (min + max) / 2, max].map((n, i) => <g key={i}><line x1="60" x2="740" y1={y(n)} y2={y(n)} className="impact-gridline"/><text x="56" y={y(n) + 4} textAnchor="end">{(n / 1000).toFixed(1)}k</text></g>)}
        {lines.map((rows, index) => <polyline key={index} points={points(rows)} className={`impact-line impact-line-${index}`}/>)}
        <g aria-hidden="true" className="impact-chart-active"><line x1={60 + (selectedMonthIndex + 1) / period * 680} x2={60 + (selectedMonthIndex + 1) / period * 680} y1="18" y2="172" />{lines.map((rows, i) => <circle key={i} cx={60 + (selectedMonthIndex + 1) / period * 680} cy={y(rows[selectedMonthIndex].closing)} r="4" className={`impact-chart-marker-${i}`}/>)}</g>
        {result.opening <= Math.min(...result.planned.map(row => row.closing)) && <circle cx="60" cy={y(result.opening)} r="5" className="impact-chart-low"><title>Starting cash: {formatCurrency(result.opening)} · Lowest balance</title></circle>}
        {result.planned.map((row, index) => { const lowest = row.closing === Math.min(result.opening, ...result.planned.map(point => point.closing)); return <circle key={row.month} cx={60 + (index + 1) / period * 680} cy={y(row.closing)} r={lowest ? 5 : 7} className={lowest ? 'impact-chart-low' : 'impact-chart-hit'}><title>{labelMonth(row.month)} · Without commitments: {formatCurrency(result.baseline[index].closing)} · Existing commitments: {formatCurrency(result.existing[index].closing)} · Selected shopping: {formatCurrency(row.closing)}{lowest ? ' · Lowest projected balance' : ''}</title></circle>; })}
        <text x="60" y="198">Now</text><text x="740" y="198" textAnchor="end">{labelMonth(result.planned[last].month)}</text>
      </svg>
      <div className="impact-chart-details" aria-live="polite"><strong className="impact-chart-details-title">Selected month · {labelMonth(result.planned[selectedMonthIndex].month)}</strong>{scenarioNames.map((name, i) => <div key={name}><span><i className={`impact-key impact-key-${i}`}/>{name}</span><b>{formatCurrency(lines[i][selectedMonthIndex].closing)}</b></div>)}</div>
      </div>
      <div className="impact-chart-explorer"><label className="impact-chart-control"><span>Explore by month</span><strong>{labelMonth(result.planned[selectedMonthIndex].month)}</strong><input type="range" min="1" max={period} step="1" value={selectedMonthIndex + 1} aria-valuetext={labelMonth(result.planned[selectedMonthIndex].month)} onChange={event => setSelectedMonthIndex(Number(event.target.value) - 1)} /></label><div className="impact-chart-range-labels" aria-hidden="true"><span>{labelMonth(result.planned[0].month)}</span><span>{labelMonth(result.planned[last].month)}</span></div></div>
      <div className="impact-legend" aria-label={`Projected balance at end of ${period} months · ${labelMonth(result.planned[last].month)}`}><strong className="impact-legend-title">Projected balance · {labelMonth(result.planned[last].month)}</strong>{scenarioNames.map((text, i) => <span key={text}><i className={`impact-key impact-key-${i}`}/>{text}<strong>{formatCurrency(lines[i][last].closing)}</strong></span>)}</div>{identicalPaths.length > 0 && <p className="impact-chart-overlap">{identicalPaths.length === 3 ? 'All three scenarios follow the same path.' : `Same path: ${identicalPaths.join('; ')}.`}</p>}
    </section>
    <details className="impact-budget"><summary>Budget assumptions · income {formatCurrency(goals.monthlyIncome)} / month · living costs {formatCurrency(result.expenses)} / month</summary><div className="impact-form-grid"><label>Monthly take-home income (RM)<input type="number" min="0" step="0.01" defaultValue={goals.monthlyIncome} onBlur={event => { const amount = event.currentTarget.valueAsNumber; if (Number.isFinite(amount) && amount >= 0 && amount <= 999999999.99) void onGoals(current => ({ ...current, monthlyIncome: amount })).catch(e => setStatus(String(e))); }}/></label><label>Base monthly expenses (RM)<input type="number" min="0" step="0.01" defaultValue={finance.runway.monthlyBaseExpenses} onBlur={event => { const amount = event.currentTarget.valueAsNumber; if (Number.isFinite(amount) && amount >= 0 && amount <= 999999999.99) void onFinance(current => ({ ...current, runway: { ...current.runway, monthlyBaseExpenses: amount } })).catch(e => setStatus(String(e))); }}/></label></div><p>Uses saved liquid cash, income, base expenses, included subscription averages and liquid interest rates. Excludes FD, stocks and EPF. Projects full months starting this month; it does not infer which living costs have already been paid. Keep existing commitments out of base expenses to avoid counting twice. Existing Balance Timeline purchases are included in every comparison.</p><p>Shopping installments assume 0% interest, no fees or deposit. Include fees in the item price; use Purchase calculator for interest-bearing plans. Future commitments use their saved schedules and unpaid amounts. Negative cash earns no interest; borrowing costs are not modeled.</p></details>
    {draft && <dialog ref={dialog} className="impact-drawer finance-page" aria-label={draft.id ? 'Edit plan' : 'Add plan'} onClose={() => setDraft(null)} onCancel={event => { if (busy) event.preventDefault(); }} {...backdropDismiss}><form className="impact-entry" onSubmit={save} aria-label={draft.id ? 'Edit plan' : 'Add plan'}>
      <header className="impact-drawer-header"><h3>{draft.id ? 'Edit' : 'Add'} {draft.kind === 'commitment' ? 'commitment' : 'purchase'}</h3><button type="button" aria-label="Close editor" disabled={busy} onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true"/></button></header>
      <div className="impact-drawer-body"><div className="impact-presets impact-category-presets">{templates[draft.kind].map(name => <button key={name} type="button" onClick={() => setDraft({ ...draft, name })}>{name}</button>)}</div>
      <div className="impact-form-grid"><label>Name<input autoFocus required maxLength={200} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label><label>{draft.kind === 'commitment' ? 'Monthly payment (RM)' : 'Total price including fees (RM)'}<input required type="number" min="0.01" max="999999999.99" step="0.01" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value, amountChanged: true })}/></label>
      {draft.kind === 'purchase' && <fieldset className="impact-payment-field"><legend>Payment method</legend><div className="impact-segments">{(['cash', 'installment'] as const).map(mode => <button key={mode} type="button" aria-pressed={draft.mode === mode} onClick={() => setDraft({ ...draft, mode })}><span>{mode === 'cash' ? 'Pay in full' : 'Installments'}</span></button>)}</div></fieldset>}
      <label>{draft.kind === 'commitment' ? 'First remaining payment' : 'Purchase month'}<input required type="month" value={draft.month} onChange={e => setDraft({ ...draft, month: e.target.value })}/></label>{(draft.kind === 'commitment' || draft.mode === 'installment') && <label>{draft.kind === 'commitment' ? 'Remaining payments' : 'Number of installments'}<input type="number" min="1" max="600" required value={Number.isNaN(draft.months) ? '' : draft.months} onChange={e => setDraft({ ...draft, months: e.target.valueAsNumber })}/></label>}</div>
      {(draft.kind === 'commitment' || draft.mode === 'installment') && <div className="impact-presets impact-duration-presets">{(draft.kind === 'commitment' ? [3, 6, 12, 24, 36, 60] : [3, 6, 12, 24]).map(n => <button type="button" key={n} aria-pressed={draft.months === n} onClick={() => setDraft({ ...draft, months: n })}>{n} {draft.kind === 'commitment' ? 'payments' : 'months'}</button>)}</div>}
      {formError && <p className="impact-form-error" role="alert">{formError}</p>}</div><footer className="impact-actions impact-drawer-footer"><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button disabled={busy} type="submit">{busy ? 'Saving…' : 'Save plan'}</button></footer></form></dialog>}
    <p className="impact-status" role="status" aria-live="polite">{status}</p>
    <div className="impact-columns"><section className="card"><div className="impact-section-heading"><h3>Already paying</h3><button type="button" onClick={() => start('commitment')}>+ Add</button></div>{!commitments.length && <p>No list commitments yet. Add the payments you are currently making.</p>}{commitments.map(item => { const { end, count: remaining } = commitmentSummary(item, today); return <article className="impact-commitment impact-commitment-row" key={item.id} onClick={() => { if (!busy && !item.scheduledPayments) edit(item); }}><div className="impact-commitment-name"><i className="impact-icon-tile"><ImpactIcon name={categoryIcon(item.name, 'receipt')} /></i><span><strong>{item.name}</strong><small>{remaining} remaining · Ends {end ? labelMonth(end) : '—'}</small></span></div><span className="impact-commitment-payment">{formatCurrency(regularCommitmentAmount(item))}<small>per month</small></span><button type="button" disabled={busy || !!item.scheduledPayments} onClick={event => { event.stopPropagation(); edit(item); }} aria-label={`Edit ${item.name}`} title={`Edit ${item.name}`}><ImpactIcon name="edit" /></button></article>; })}{(goals.installmentItems ?? []).map(item => <article className="impact-commitment" key={item.id}><div><strong>{item.name}</strong><small>Goals · {item.startMonth} → {item.endMonth}</small></div><strong>{formatCurrency(item.monthlyPayment)}<small>/ month</small></strong></article>)}{finance.purchase.paymentMode === 'installment' && finance.purchase.isActiveCommitment !== false && <p>Also includes tracked purchase: <strong>{finance.purchase.name || 'Purchase installment'}</strong>.</p>}<button type="button" className="impact-link" onClick={() => onOpen('commitments')}>Manage schedules, payments & closed plans →</button></section>
    <section className="card"><PlannedPurchases items={items} update={setItems} firstMonth={currentMonth} /></section></div>
    <details className="impact-months"><summary>Monthly breakdown · all three scenarios</summary><div className="impact-month-grid">{result.planned.map((row, i) => <article key={row.month}><strong>{labelMonth(row.month)}</strong><span>No commitments <b>{formatCurrency(result.baseline[i].closing)}</b></span><span>Existing plans <b>{formatCurrency(result.existing[i].closing)}</b></span><span>With shopping <b>{formatCurrency(row.closing)}</b></span><small>Shopping payments: {formatCurrency(items.reduce((sum, item) => sum + purchaseImpactAt(item, row.month), 0))}</small></article>)}</div></details>
    <p className="impact-note">Forecast only. Adding plans and changing payment options never deducts money or records a purchase. Record actual payments through the existing payment workflow.</p>
  </section>;
}
