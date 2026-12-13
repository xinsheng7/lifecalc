import { Check, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent,ReactNode } from 'react';
import type { ListItem } from '@/src/state/lists';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { useFinanceWorkflow } from './FinanceWorkflowContext';
import { ImpactIcon, categoryIcon } from './ImpactIcon';
import { PaymentChoices } from './PaymentChoices';
import './savings-impact.css';
import './planned-purchases.css';

type Plan = NonNullable<ListItem['purchasePlan']>;
type Draft = { id?: string; name: string; price: string; originalPrice?: number; priceChanged?: boolean; plan: Plan };
const labelMonth = (month: string) => new Date(`${month}-01T12:00:00`).toLocaleDateString('en-MY', { month: 'short', year: 'numeric' });
export function PlannedPurchases({ items, update, firstMonth, actions }: { items: ListItem[]; update: (fn: (items: ListItem[]) => ListItem[]) => Promise<boolean>; firstMonth: string; actions?:ReactNode }) {
  const workflow = useFinanceWorkflow();
  const shopping = items.filter(item => item.kind === 'purchase' && !item.done);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDismiss = useDialogBackdropDismiss(() => dialog.current?.close(), busy);
  useEffect(() => { if (draft && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [draft]);
  const planFor = (item: ListItem): Plan => ({ enabled: false, mode: 'cash', months: 12, ...item.purchasePlan, month: item.purchasePlan?.month && item.purchasePlan.month >= firstMonth ? item.purchasePlan.month : firstMonth });
  async function write(fn: (items: ListItem[]) => ListItem[], quiet = false) {
    setBusy(true); setError('');
    try { const saved = await update(fn); setStatus(saved ? (quiet ? '' : 'Purchase plan saved. Forecast updated.') : 'Changes kept locally; saving will retry.'); return true; }
    catch { setError('Unable to save. Please try again.'); return false; }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!draft || busy) return;
    const price = draft.priceChanged || draft.originalPrice === undefined ? Number(draft.price) : draft.originalPrice;
    if (!draft.name.trim() || draft.price === '' || !Number.isFinite(price) || price <= 0 || price > 999999999.99 || !Number.isInteger(draft.plan.months) || draft.plan.months < 1 || draft.plan.months > 600 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.plan.month) || draft.plan.month < firstMonth) { setError('Enter a name, positive price, valid month and 1–600 installments.'); return; }
    const patch = { name: draft.name.trim(), price, purchasePlan: draft.plan };
    if (await write(current => draft.id ? current.map(item => item.id === draft.id ? { ...item, ...patch } : item) : [...current, { id: crypto.randomUUID(), kind: 'purchase', done: false, ...patch }])) setDraft(null);
  }
  const selected = shopping.filter(item => item.purchasePlan?.enabled && (item.price ?? 0) > 0);
  const selectedTotal = selected.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const pricedShopping = shopping.filter(item => item.price !== null);
  const plannedTotal = pricedShopping.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const unpricedCount = shopping.length - pricedShopping.length;
  return <section className="planned-purchases" aria-label="Future wishlist items">
    <header className="impact-section-heading purchase-panel-header">
      <div className="purchase-panel-heading-main">
        <i className="impact-icon-tile purchase-panel-icon" aria-hidden="true"><ImpactIcon name="shopping" /></i>
        <div>
          <h3>Planned Purchases</h3>
          <p className="planned-purchases-summary">{selected.length} of {shopping.length} selected · Simulate future purchases</p>
        </div>
      </div>
      <div className="planned-purchases-actions">{actions}<button type="button" className="purchase-panel-add" data-finance-add="planned-purchase" disabled={busy} onClick={() => { setError(''); setDraft({ name: '', price: '', plan: { enabled: true, mode: 'cash', months: 12, month: firstMonth } }); }}>+ Add</button></div>
    </header>
    {shopping.length > 0 && <div className="purchase-summary-strip planned-purchases-kpis">
      <div className="purchase-summary-metric"><span>Selected for forecast</span><strong>{formatCurrency(selectedTotal)}</strong><small>{selected.length} of {shopping.length} {shopping.length === 1 ? 'item' : 'items'} included</small></div>
      <div className="purchase-summary-metric"><span>Total planned wishlist</span><strong>{pricedShopping.length ? formatCurrency(plannedTotal) : 'No prices yet'}</strong><small>{shopping.length} {shopping.length === 1 ? 'item' : 'items'}{unpricedCount ? ` · ${unpricedCount} without a price` : ''}</small></div>
    </div>}
    {shopping.length > 0 && <ul className="planned-purchases-list">{shopping.map(item => { const plan = planFor(item); return <li className="impact-purchase" data-selected={plan.enabled} key={item.id}>
      <div className="impact-purchase-heading"><div className="impact-purchase-main"><label><input type="checkbox" aria-label={item.name} disabled={busy || item.price === null || item.price <= 0} checked={plan.enabled} onChange={e => { const enabled = e.target.checked; void write(current => current.map(entry => entry.id === item.id ? { ...entry, purchasePlan: { ...plan, enabled } } : entry), true); }} /><i className="impact-icon-tile"><ImpactIcon name={categoryIcon(item.name)} /></i><span>{item.name}</span></label><p className="impact-purchase-meta">{plan.mode === 'cash' ? 'Pay in full' : `${plan.months} installments`} · {labelMonth(plan.month)}</p></div><strong>{item.price === null ? 'Add price' : formatCurrency(item.price)}</strong><div className="planned-purchase-row-actions"><button type="button" disabled={busy} aria-label={`Edit ${item.name}`} title={`Edit ${item.name}`} onClick={() => { setError(''); setDraft({ id: item.id, name: item.name, price: item.price === null ? '' : item.price.toFixed(2), originalPrice: item.price ?? undefined, plan }); }}><ImpactIcon name="edit" /></button><button type="button" className="planned-purchase-delete" disabled={busy} aria-label={`Remove ${item.name}`} title={`Remove ${item.name}`} onClick={() => { if (window.confirm(`Remove “${item.name}” from Planned Purchases?`)) void write(current => current.filter(entry => entry.id !== item.id)); }}><Trash2 size={15} aria-hidden="true" /></button></div></div>
    </li>; })}</ul>}
    {!shopping.length && <p className="lists-empty">Add something you want to buy to plan or simulate its impact on your timeline.</p>}
    <p role="status" className="planned-purchases-status">{status}</p>
    {!draft && error && <p role="alert">{error}</p>}
    {draft && <dialog ref={dialog} className="impact-drawer finance-page planned-purchase-drawer" aria-label={draft.id ? 'Edit purchase' : 'Add purchase'} onClose={() => setDraft(null)} onCancel={e => { if (busy) e.preventDefault(); }} {...backdropDismiss}>
      <form className="impact-entry" onSubmit={save}><header className="impact-drawer-header"><h3>{draft.id ? 'Edit purchase' : 'Add purchase'}</h3><button type="button" disabled={busy} aria-label="Close purchase editor" onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true"/></button></header>
      <div className="impact-drawer-body"><div className="impact-form-grid">
        <label>Name<input autoFocus required maxLength={200} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <label>Total price including fees (RM)<input type="number" required min="0.01" max="999999999.99" step="0.01" value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value, priceChanged: true })} /></label>
        <PaymentChoices label="Payment method" value={draft.plan.mode} options={[{ value: 'cash', label: 'Pay in full' }, { value: 'installment', label: 'Installments' }]} onChange={mode => setDraft({ ...draft, plan: { ...draft.plan, mode } })} />
        <label>Purchase month<input type="month" required min={firstMonth} value={draft.plan.month} onChange={e => setDraft({ ...draft, plan: { ...draft.plan, month: e.target.value } })} /></label>
        {draft.plan.mode === 'installment' && <><PaymentChoices label="Installment duration" value={String(draft.plan.months)} options={[3, 6, 12, 24].map(n => ({ value: String(n), label: `${n} months` }))} onChange={months => setDraft({ ...draft, plan: { ...draft.plan, months: Number(months) } })} /><label>Number of installments<input required type="number" min="1" max="600" value={Number.isFinite(draft.plan.months) ? draft.plan.months : ''} onChange={e => setDraft({ ...draft, plan: { ...draft.plan, months: e.target.valueAsNumber } })} /></label></>}
      </div>{draft.plan.mode === 'installment' && <p className="planned-purchases-summary">Estimated {formatCurrency(Number(draft.price) / draft.plan.months || 0)} / month. Final payment includes any rounding remainder.</p>}{draft.id && <div className="planned-purchase-complete-row"><button type="button" className="planned-purchase-complete-btn" disabled={busy} onClick={() => { const id = draft.id!; if (workflow?.enabled) { setDraft(null); workflow.open({ kind: 'shopping', sourceId: id }); return; } const purchasedOn = getLocalDateIso(); void write(current => current.map(entry => entry.id === id ? { ...entry, done: true, purchasedOn: entry.purchasedOn ?? purchasedOn } : entry)).then(ok => { if (ok) setDraft(null); }); }}><Check size={15} aria-hidden="true" /><span>Mark as bought</span></button><small>Moves this item to Purchase History.</small></div>}{error && <p role="alert">{error}</p>}</div>
      <footer className="impact-actions impact-drawer-footer"><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save plan'}</button></footer></form>
    </dialog>}
  </section>;
}
