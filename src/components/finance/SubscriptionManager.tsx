import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Calendar, Clock, Wallet, Wifi, Gamepad2, Dumbbell, Shield, Cloud, Coffee, CreditCard, Pencil, MoreHorizontal, Repeat, Trash2, X } from 'lucide-react';
import type { SubscriptionCalculation, SubscriptionCategory, SubscriptionItem } from '@/src/types/finance';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import { SUBSCRIPTION_CATEGORIES, SUBSCRIPTION_PRESETS } from '@/src/utils/subscriptionCalculator';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { UndoNotice } from '@/src/components/common/UndoNotice';
import { WorkflowButton } from './FinanceWorkflowContext';
import { PaymentChoices } from './PaymentChoices';
import './savings-impact.css';
import './planned-purchases.css';
import './installment-manager.css';
import './subscription-manager.css';

const icons = { utilities: Wifi, entertainment: Gamepad2, fitness: Dumbbell, insurance: Shield, software: Cloud, lifestyle: Coffee, other: CreditCard };
const dateText = (value?: string | null) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
type Draft = { item: SubscriptionItem; amount: string; changed?: boolean };
export function SubscriptionManager({ subscriptions, calculation, weightedYield, hourlyTimeValue, onChange, includeInExpenses }: {
  subscriptions: SubscriptionItem[]; calculation: SubscriptionCalculation; weightedYield: number; hourlyTimeValue: number;
  onChange: (update: LocalStorageUpdate<SubscriptionItem[]>) => void | Promise<unknown>; includeInExpenses?: boolean;
}) {
  const [filter, setFilter] = useState<SubscriptionCategory | 'all'>('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [removed, setRemoved] = useState<{ item: SubscriptionItem; index: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDismiss = useDialogBackdropDismiss(() => dialog.current?.close(), busy);
  useEffect(() => { if (draft && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [draft]);
  useEffect(() => { if (!removed) return; const timer = setTimeout(() => setRemoved(null), 8000); return () => clearTimeout(timer); }, [removed]);
  function open(item?: SubscriptionItem) { setError(''); setDraft({ item: item ? { ...item } : { id: crypto.randomUUID(), name: '', amount: 0, category: 'other', billingCycle: 'monthly', isActive: true }, amount: item ? item.amount.toFixed(2) : '' }); }
  async function write(update: LocalStorageUpdate<SubscriptionItem[]>, message: string) {
    setBusy(true); setError('');
    try { const saved = await onChange(update); setStatus(saved === false ? 'Changes kept locally; saving will retry.' : message); return true; }
    catch { setError('Unable to save. Please try again.'); return false; }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!draft || busy) return;
    const amount = draft.changed || !subscriptions.some(item => item.id === draft.item.id) ? Number(draft.amount) : draft.item.amount;
    if (!draft.item.name.trim() || draft.amount === '' || !Number.isFinite(amount) || amount < 0 || amount > 999999999.99) { setError('Enter a name and valid non-negative amount.'); return; }
    if (draft.item.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.item.startDate)) { setError('Choose a valid start date.'); return; }
    const item = { ...draft.item, name: draft.item.name.trim(), amount };
    if (await write(current => current.some(entry => entry.id === item.id) ? current.map(entry => entry.id === item.id ? item : entry) : [...current, item], 'Subscription saved.')) setDraft(null);
  }
  const visible = subscriptions.filter(item => filter === 'all' || item.category === filter);
  const today = getLocalDateIso();
  return <section className="work-log-history-card subscription-manager" aria-labelledby="subscriptions-title">
    <header className="installments-heading"><div className="installments-heading-main"><span className="finance-board-icon" aria-hidden="true"><Repeat size={16} /></span><div><h2 id="subscriptions-title">Subscriptions &amp; bills</h2><p>{calculation.activeCount} active{calculation.scheduledCount > 0 ? ` · ${calculation.scheduledCount} scheduled` : ''} · {subscriptions.length} saved</p></div></div><button type="button" disabled={busy} onClick={() => open()}>+ Add</button></header>
    <div className="subscription-kpis" aria-label="Subscription summary">
      <div><span><Wallet size={16} aria-hidden="true"/> Monthly</span><strong>{formatCurrency(calculation.monthlyTotal)}</strong><small>Started subscriptions only</small></div>
      <div><span><Calendar size={16} aria-hidden="true"/> Annual</span><strong>{formatCurrency(calculation.annualTotal)}</strong><small>Started subscriptions only</small></div>
      <div><span><Clock size={16} aria-hidden="true"/> Work time <InfoTooltip label="Work time calculation" explanation={`Monthly subscription cost ÷ hourly benchmark (${formatCurrency(hourlyTimeValue)}/hour). This is a planning estimate, not actual hours worked.`}/></span><strong>{hourlyTimeValue > 0 ? `${calculation.workHoursPerMonth.toFixed(1)}h` : '—'}</strong><small>{hourlyTimeValue > 0 ? `At ${formatCurrency(hourlyTimeValue)}/hour` : 'Set an hourly benchmark'}</small></div>
    </div>
    {calculation.scheduledCount > 0 && <p className="subscription-scheduled-note">{calculation.scheduledCount} scheduled {calculation.scheduledCount === 1 ? 'subscription is' : 'subscriptions are'} excluded until {calculation.scheduledCount === 1 ? 'its start date' : 'their start dates'}.</p>}
    <p className="subscription-budget-note">{includeInExpenses === true ? 'Included in Expenses: active bills are added to base living expenses. Exclude these bills from your base budget to avoid counting them twice.' : includeInExpenses === false ? 'Excluded from Expenses by your Emergency runway setting. These amounts are tracked here but not added to the baseline forecast.' : 'Check Emergency runway to choose whether active bills are included in living expenses.'}</p>
    <div className="subscription-category-filter" role="group" aria-label="Filter subscriptions by category"><button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All ({subscriptions.length})</button>{SUBSCRIPTION_CATEGORIES.filter(category => subscriptions.some(item => item.category === category.id) || filter === category.id).map(category => { const Icon = icons[category.id]; return <button type="button" key={category.id} aria-pressed={filter === category.id} onClick={() => setFilter(category.id)}><Icon size={14} aria-hidden="true"/>{category.label} ({subscriptions.filter(item => item.category === category.id).length})</button>; })}</div>
    <ul className="installments-list subscription-manager-list">{visible.map(item => { const Icon = icons[item.category]; const scheduled = item.isActive && !!item.startDate && item.startDate > today; const statusKind = !item.isActive ? 'paused' : scheduled ? 'scheduled' : 'active'; return <li key={item.id} data-subscription-status={statusKind}>
      <i className="impact-icon-tile"><Icon size={18} aria-hidden="true"/></i><div className="installment-identity"><div className="subscription-title-row"><strong>{item.name}</strong><span className={`subscription-status-badge is-${statusKind}`}><span className="subscription-status-dot" aria-hidden="true"/>{statusKind === 'paused' ? 'Paused' : statusKind === 'scheduled' ? 'Scheduled' : 'Active'}</span></div><small>{scheduled ? `Starts ${dateText(item.startDate)} · ` : ''}{item.billingCycle === 'annual' ? 'Yearly' : 'Monthly'} · {item.renewalDate ? `${scheduled ? 'First billing' : item.isActive ? 'Next' : 'Saved billing date'}: ${dateText(item.renewalDate)}` : 'Next billing not set'}</small></div>
      <div className="installment-amount"><strong>{formatCurrency(item.amount)}</strong><small>{item.billingCycle === 'annual' ? `/ year · ${formatCurrency(item.amount / 12)}/mo` : '/ month'}</small></div>
      <div className="installment-actions"><button type="button" className="installment-icon-action" disabled={busy} data-subscription-edit={item.id} aria-label={`Edit ${item.name}`} title="Edit subscription" onClick={() => open(item)}><Pencil size={16} aria-hidden="true"/></button><details className="installment-menu" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary aria-label={`Actions for ${item.name}`}><MoreHorizontal size={18} aria-hidden="true"/></summary><div>
        <WorkflowButton request={{kind:'subscription',sourceId:item.id}}>Record payment</WorkflowButton>
        <button type="button" disabled={busy} onClick={() => void write(current=>current.map(entry=>entry.id===item.id?{...entry,isActive:!entry.isActive}:entry),'Subscription status updated.')}>{item.isActive ? 'Pause subscription' : 'Resume subscription'}</button>
        <button type="button" disabled={busy} onClick={async()=>{const index=subscriptions.findIndex(entry=>entry.id===item.id);if(await write(current=>current.filter(entry=>entry.id!==item.id),'Subscription removed.'))setRemoved({item,index});}}><Trash2 size={14} aria-hidden="true"/> Remove subscription</button>
      </div></details></div>
    </li>;})}</ul>
    {!visible.length && <p className="subscription-empty">{subscriptions.length ? 'No subscriptions in this category.' : 'No subscriptions yet. Add a bill or choose a preset.'}</p>}
    <details className="subscription-advanced"><summary>Advanced insights</summary><p>Capital to self-fund: <strong>{weightedYield > 0 ? formatCurrency(calculation.capitalRequiredToFund) : 'Unavailable at 0% yield'}</strong> <InfoTooltip label="Capital to self-fund calculation" explanation={`Annual subscription cost ÷ annual yield (${weightedYield.toFixed(2)}%). Assumes constant costs and yield, before taxes and fees; returns are not guaranteed.`}/></p></details>
    {removed && <UndoNotice message={`Removed ${removed.item.name}.`} onDismiss={()=>setRemoved(null)} onUndo={()=>{void write(current=>{if(current.some(item=>item.id===removed.item.id))return current;const next=[...current];next.splice(Math.min(removed.index,next.length),0,removed.item);return next;},'Subscription restored.');setRemoved(null);}}/>}
    <p role="status" className="installment-status">{status}</p>{!draft&&error&&<p role="alert">{error}</p>}
    {draft && <dialog ref={dialog} className="impact-drawer finance-page planned-purchase-drawer subscription-drawer" aria-label={subscriptions.some(item=>item.id===draft.item.id)?'Edit subscription':'Add subscription'} onClose={()=>setDraft(null)} onCancel={e=>{if(busy)e.preventDefault();}} {...backdropDismiss}>
      <form className="impact-entry" onSubmit={save}><header className="impact-drawer-header"><h3>{subscriptions.some(item=>item.id===draft.item.id)?'Edit subscription':'Add subscription'}</h3><button type="button" disabled={busy} aria-label="Close subscription editor" onClick={()=>dialog.current?.close()}><X size={18} aria-hidden="true"/></button></header><div className="impact-drawer-body">
        {!subscriptions.some(item=>item.id===draft.item.id)&&<details className="subscription-presets"><summary>Start from a preset</summary><p>Example prices; check your actual bill.</p><div>{SUBSCRIPTION_PRESETS.map((preset,index)=>{const Icon=icons[preset.category];return <button type="button" key={index} onClick={()=>setDraft({...draft,item:{...preset,id:draft.item.id},amount:String(preset.amount),changed:true})}><Icon size={16} aria-hidden="true"/><span>{preset.name}<small>{formatCurrency(preset.amount)} / {preset.billingCycle==='annual'?'year':'month'}</small></span></button>;})}</div></details>}
        <div className="impact-form-grid"><label>Subscription / Bill Name<input autoFocus required maxLength={200} value={draft.item.name} onChange={e=>setDraft({...draft,item:{...draft.item,name:e.target.value}})}/></label><PaymentChoices label="Billing cycle" value={draft.item.billingCycle} options={[{value:'monthly',label:'Monthly'},{value:'annual',label:'Annual / Yearly'}]} onChange={billingCycle=>setDraft({...draft,item:{...draft.item,billingCycle}})}/>
        <label>{draft.item.billingCycle==='annual'?'Annual Amount':'Monthly Amount'}<input required type="number" min="0" max="999999999.99" step="0.01" value={draft.amount} onChange={e=>setDraft({...draft,amount:e.target.value,changed:true})}/></label>
        {draft.item.billingCycle==='annual'&&<p className="subscription-budget-note">Monthly equivalent: {formatCurrency(Number(draft.amount)/12||0)}</p>}
        <PaymentChoices label="Category" value={draft.item.category} options={SUBSCRIPTION_CATEGORIES.map(category=>({value:category.id,label:category.label}))} onChange={category=>setDraft({...draft,item:{...draft.item,category}})}/>
        <label>Start date (optional)<input type="date" value={draft.item.startDate??''} onChange={e=>setDraft({...draft,item:{...draft.item,startDate:e.target.value||null}})}/><span className="input-hint">Before this date, the subscription is marked Scheduled and excluded from monthly totals and renewal reminders.</span></label>
        <label>{draft.item.billingCycle==='annual'?'Next Renewal Date':'Next billing date'}<input id={`sub-renewal-${draft.item.id}`} type="date" value={draft.item.renewalDate??''} onChange={e=>setDraft({...draft,item:{...draft.item,renewalDate:e.target.value||null,...(e.target.value?{billingAnchorDay:Number(e.target.value.slice(8))}:{})}})}/></label>
        <PaymentChoices label="Status" value={draft.item.isActive?'active':'paused'} options={[{value:'active',label:'Active'},{value:'paused',label:'Paused'}]} onChange={state=>setDraft({...draft,item:{...draft.item,isActive:state==='active'}})}/>
        <label>Notes (optional)<input maxLength={2000} value={draft.item.notes??''} onChange={e=>setDraft({...draft,item:{...draft.item,notes:e.target.value}})}/></label>
        </div>{error&&<p role="alert">{error}</p>}</div><footer className="impact-actions impact-drawer-footer"><button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button><button type="submit" disabled={busy}>{busy?'Saving…':'Save subscription'}</button></footer></form>
    </dialog>}
  </section>;
}

