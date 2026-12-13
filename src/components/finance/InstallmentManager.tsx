import { regularCommitmentAmount } from '@/src/state/lists';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Pencil, ReceiptText, Trash2, MoreHorizontal, X } from 'lucide-react';
import type { ListItem } from '@/src/state/lists';
import type { FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import { commitmentSummary } from '@/src/utils/commitmentSummary';
import { activeWorkflowOperations } from '@/src/utils/financeWorkflows';
import { formatCurrency } from '@/src/utils/formatters';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { ImpactIcon, categoryIcon } from './ImpactIcon';
import { PaymentChoices } from './PaymentChoices';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { GoalInstallments } from '@/src/components/goals/GoalInstallments';
import { WorkflowButton, useFinanceWorkflow } from './FinanceWorkflowContext';
import './savings-impact.css';
import './planned-purchases.css';
import './installment-manager.css';

type Draft = { item?: ListItem; name: string; total: string; originalTotal?: number; totalChanged?: boolean; month: string; months: string };
const labelMonth = (month: string) => new Date(`${month}-01T12:00:00`).toLocaleDateString('en-MY', { month: 'short', year: 'numeric' });
const currentMonth = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`; };
export function InstallmentManager({ items, finance, goals, update, onGoals }: { items: ListItem[]; finance: FinanceState; goals: GoalsState; update: (fn: (items: ListItem[]) => ListItem[], message: string) => Promise<boolean>; onGoals: (items: NonNullable<GoalsState['installmentItems']>) => void }) {
  const commitments = items.filter(item => item.kind === 'commitment');
  const activeCount = commitments.filter(item => !item.done && commitmentSummary(item).count > 0).length;
  const workflow = useFinanceWorkflow();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDismiss = useDialogBackdropDismiss(() => dialog.current?.close(), busy);
  useEffect(() => { if (draft && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [draft]);
  const draftTotal = draft ? draft.totalChanged || draft.originalTotal === undefined ? Number(draft.total) : draft.originalTotal : 0;
  const count = Number(draft?.months);
  const validPreview = draft?.total !== '' && Number.isFinite(draftTotal) && draftTotal >= 0 && Number.isInteger(count) && count >= 1 && count <= 600;
  function open(item?: ListItem) {
    setError('');
    const total = item ? item.totalPrice ?? (item.price ?? 0) * (item.months ?? 0) : undefined;
    setDraft({ item, name: item?.name ?? '', total: total === undefined ? '' : total.toFixed(2), originalTotal: total, month: item?.startMonth ?? currentMonth(), months: String(item?.months ?? 12) });
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!draft || busy) return;
    if (!draft.name.trim() || !validPreview || draftTotal > 599999999994 || draftTotal / count > 999999999.99 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.month)) { setError('Enter a name, valid total, first payment month and 1–600 payments.'); return; }
    const item = draft.item;
    // Tracked schedules remain the source of truth; rename without rewriting their dates or amounts.
    const patch = item?.scheduledPayments ? { name: draft.name.trim() } : { name: draft.name.trim(), price: item && !draft.totalChanged && count === item.months ? item.price : draftTotal / count, totalPrice: draftTotal, startMonth: draft.month, months: count };
    setBusy(true);
    try {
      const saved = await update(current => item ? current.map(entry => entry.id === item.id ? { ...entry, ...patch } : entry) : [...current, { id: crypto.randomUUID(), kind: 'commitment', done: false, price: draftTotal / count, totalPrice: draftTotal, startMonth: draft.month, months: count, name: draft.name.trim() }], item ? 'Commitment updated.' : 'Commitment added.');
      setStatus(saved ? 'Saved.' : 'Changes kept locally; saving will retry.'); setDraft(null);
    } catch { setError('Unable to save. Please try again.'); } finally { setBusy(false); }
  }
  async function change(fn: (items: ListItem[]) => ListItem[], message: string) {
    setBusy(true); try { const saved = await update(fn, message); setStatus(saved ? message : 'Saving will retry; check storage status.'); } catch { setStatus('Unable to save. Please try again.'); } finally { setBusy(false); }
  }
  function toggleEnabled(item: ListItem) {
    if(workflow?.enabled && item.scheduledPayments) {
      if(!item.done) { workflow.open({kind:'cancel_plan',sourceId:item.id}); return; }
      const cancellation=activeWorkflowOperations(finance).filter(operation=>operation.sourceId===item.id&&operation.kind==='cancel_plan').at(-1);
      if(cancellation) { workflow.open({kind:'undo',sourceId:cancellation.id}); return; }
    }
    void change(current=>current.map(entry=>entry.id===item.id?{...entry,done:!entry.done}:entry),item.done?'Installment enabled.':'Installment disabled.');
  }
  return <section className="work-log-history-card installment-manager" aria-labelledby="installments-title">
    <header className="installments-heading"><div className="installments-heading-main"><span className="finance-board-icon" aria-hidden="true"><ReceiptText size={16} /></span><div><h2 id="installments-title">Installments</h2><p>{activeCount} active {activeCount === 1 ? 'commitment' : 'commitments'}</p></div></div><button type="button" data-finance-add="installment" disabled={busy} onClick={() => open()}>+ Add</button></header>
    {!commitments.length && <p className="lists-empty">No installments yet. Add a commitment to track your payments.</p>}
    <ul className="installments-list">{commitments.map(item => { const summary = commitmentSummary(item); const fullyPaid=!!item.scheduledPayments?.length&&item.scheduledPayments.every(payment=>(item.paidPayments?.[payment.id]??0)>=payment.amountCents); return <li className="installment-row" key={item.id}>
      <i className="impact-icon-tile"><ImpactIcon name={categoryIcon(item.name, 'receipt')} /></i>
      <div className="installment-identity"><strong>{item.name}</strong><small>{fullyPaid?'Completed':item.done ? 'Disabled' : `${summary.count} payments ${summary.tracked ? 'remaining' : 'scheduled'}`} · Ends {labelMonth(summary.end)}</small></div>
      <div className="installment-amount"><strong>{formatCurrency(regularCommitmentAmount(item))}</strong><small>/ month</small></div>
      <div className="installment-actions"><button type="button" className="installment-enabled-switch" role="switch" aria-checked={!item.done} aria-label={`${item.name} enabled`} disabled={busy||fullyPaid} title={fullyPaid?'Fully paid. Undo a payment separately to reopen.':'Enable or disable this installment in forecasts'} onClick={()=>toggleEnabled(item)}><span className="installment-switch-track" aria-hidden="true"><i/></span><span className="installment-switch-label">{item.done?'Disabled':'Enabled'}</span></button><button type="button" className="installment-icon-action" aria-label={`Edit ${item.name}`} title="Edit installment" disabled={busy} onClick={() => open(item)}><Pencil aria-hidden="true" size={16}/></button>
        <details className="installment-menu" onKeyDown={e => { if (e.key === 'Escape') { e.currentTarget.open = false; e.currentTarget.querySelector('summary')?.focus(); } }}><summary aria-label={`Actions for ${item.name}`} title="More actions"><MoreHorizontal aria-hidden="true" size={18}/></summary><div>
          <WorkflowButton request={{kind:'installment',sourceId:item.id}} disabled={item.done}>Record payment</WorkflowButton>
          <WorkflowButton request={{kind:'cancel_plan',sourceId:item.id}} disabled={item.done}>Cancel future payments</WorkflowButton>
          <button type="button" disabled={busy} onClick={() => { if(window.confirm(`Delete “${item.name}”?`)) void change(current => current.filter(entry=>entry.id!==item.id),'Commitment deleted.'); }}><Trash2 aria-hidden="true" size={14}/> Delete</button>
        </div></details></div>
    </li>; })}</ul>
    <details className="installment-legacy-records"><summary>{(goals.installmentItems??[]).length ? `Additional saved installment records · ${goals.installmentItems!.length} items` : 'Advanced installment records'}</summary><GoalInstallments items={goals.installmentItems??[]} onChange={onGoals}/></details>
    <p role="status" className="installment-status">{status}</p>
    {draft && <dialog ref={dialog} className="impact-drawer finance-page planned-purchase-drawer installment-drawer" aria-label={draft.item ? 'Edit commitment' : 'Add commitment'} onClose={() => setDraft(null)} onCancel={e=>{if(busy)e.preventDefault();}} {...backdropDismiss}>
      <form className="impact-entry" onSubmit={save}><header className="impact-drawer-header"><h3>{draft.item ? 'Edit commitment' : 'Add commitment'}</h3><button type="button" disabled={busy} aria-label="Close installment editor" onClick={()=>dialog.current?.close()}><X size={18} aria-hidden="true"/></button></header><div className="impact-drawer-body">
        <PaymentChoices label="Commitment type" value={draft.name} options={['Phone installment','Car payment','Personal loan'].map(label=>({value:label,label}))} onChange={name=>setDraft({...draft,name})}/>
        <div className="impact-form-grid"><label>Commitment name<input autoFocus required maxLength={200} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        <label>Total price (RM)<input required type="number" min="0" max="599999999994" step="0.01" readOnly={!!draft.item?.scheduledPayments} value={draft.total} onChange={e=>setDraft({...draft,total:e.target.value,totalChanged:true})}/></label>
        <div className="installment-preview" aria-live="polite"><span>Estimated monthly</span><strong>{validPreview ? formatCurrency(draft.item?.scheduledPayments ? draft.item.price ?? 0 : draftTotal / count) : '—'} <small>/ month</small></strong><InfoTooltip label="Monthly payment calculation" explanation="Total price divided by number of payments. Include all fees in the total. Tracked schedules use their saved payment amounts; final payments may differ due to rounding."/></div>
        <label>First payment month<input type="month" required readOnly={!!draft.item?.scheduledPayments} value={draft.month} onChange={e=>setDraft({...draft,month:e.target.value})}/></label>
        <label>Number of payments<input required type="number" min="1" max="600" readOnly={!!draft.item?.scheduledPayments} value={draft.months} onChange={e=>setDraft({...draft,months:e.target.value})}/></label></div>
        {!draft.item?.scheduledPayments && <div className="installment-duration"><PaymentChoices label="Payment duration" value={draft.months} options={[3,6,12,24,36,60].map(n=>({value:String(n),label:`${n} months`}))} onChange={months=>setDraft({...draft,months})}/></div>}
        {draft.item?.scheduledPayments && <p className="installment-schedule-note">Dates and amounts come from the tracked payment schedule. Use Record payment to update paid installments.</p>}
        {error&&<p role="alert">{error}</p>}
      </div><footer className="impact-actions impact-drawer-footer"><button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button><button type="submit" disabled={busy}>{busy?'Saving…':draft.item?'Save commitment':'Add commitment'}</button></footer></form>
    </dialog>}
  </section>;
}
