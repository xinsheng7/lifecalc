import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { WorkflowButton, useFinanceWorkflow } from '@/src/components/finance/FinanceWorkflowContext';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { ListItem, PurchasePaymentStatus } from '@/src/state/lists';
import { History, Pencil, Trash2 } from 'lucide-react';
import { ImpactIcon, categoryIcon } from '@/src/components/finance/ImpactIcon';
import '@/src/components/finance/savings-impact.css';
import '@/src/components/finance/planned-purchases.css';

const money = (n: number) => `RM${n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function dateLabel(date: string) { const [year, month, day] = date.split('-').map(Number); return new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day))); }
type Period = 'all' | 'month' | 'year' | 'undated';
type Sort = 'recent' | 'oldest' | 'highest' | 'lowest' | 'name';
const periodLabels: Record<Period, string> = { all: 'All purchases', month: 'This month', year: 'This year', undated: 'Undated' };

export function PurchaseHistory({ items, update, onRecordPayment, linkedPurchaseIds = [], initialPeriod = 'all', title = 'Purchase History', titleId = 'purchase-history-title' }: { onRecordPayment?: (item: ListItem) => void; linkedPurchaseIds?: string[]; items: ListItem[]; update: (fn: (items: ListItem[]) => ListItem[], message: string) => Promise<boolean>; initialPeriod?: Period; title?: string; titleId?: string }) {
  const workflow = useFinanceWorkflow();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PurchasePaymentStatus | ''>('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<Period>(() => {
    if (initialPeriod !== 'year') return initialPeriod;
    const thisYear = String(new Date().getFullYear());
    return items.some(item => (item.kind === 'history' || (item.kind === 'purchase' && item.done)) && item.purchasedOn?.startsWith(thisYear)) ? 'year' : 'all';
  });
  const [sort, setSort] = useState<Sort>('recent');
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (formOpen) nameInput.current?.focus(); }, [formOpen, editing]);
  const history = items.filter(item => item.kind === 'history' || (item.kind === 'purchase' && item.done));
  const now = new Date();
  const year = String(now.getFullYear());
  const month = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const visible = history.filter(item => item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) && (period === 'all' || (period === 'undated' ? !item.purchasedOn : period === 'month' ? item.purchasedOn?.startsWith(month) : item.purchasedOn?.startsWith(year))));
  const sorted = [...visible].sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'highest' || sort === 'lowest') {
      if (a.price === null || b.price === null) return a.price === null ? (b.price === null ? 0 : 1) : -1;
      return sort === 'highest' ? b.price - a.price : a.price - b.price;
    }
    if (!a.purchasedOn || !b.purchasedOn) return !a.purchasedOn ? (!b.purchasedOn ? 0 : 1) : -1;
    return sort === 'recent' ? b.purchasedOn.localeCompare(a.purchasedOn) : a.purchasedOn.localeCompare(b.purchasedOn);
  });
  const priced = visible.filter(item => item.price !== null);
  const total = priced.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const estimated = priced.filter(item => item.kind === 'purchase').length;
  const missingPrices = visible.length - priced.length;

  function reset() { setName(''); setPrice(''); setDate(''); setPaymentStatus(''); setNote(''); setEditing(null); setFormOpen(false); }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const amount = Number(price);
    if (!name.trim() || price === '' || !Number.isFinite(amount) || amount < 0 || amount > 999999999.99) { setMessage('Enter an item name and a valid price.'); return; }
    const id = editing ?? crypto.randomUUID();
    setSaving(true);
    try {
      const saved = await update(current => editing
        ? current.map(entry => entry.id === id ? { ...entry, name: name.trim(), price: amount, purchasedOn: date || undefined, paymentStatus: paymentStatus || undefined, note: note.trim() || undefined } : entry)
        : [...current, { id, kind: 'history', name: name.trim(), price: amount, done: true, ...(date ? { purchasedOn: date } : {}), ...(paymentStatus ? { paymentStatus } : {}), ...(note.trim() ? { note: note.trim() } : {}) }], editing ? 'Purchase updated.' : 'Purchase recorded.');
      reset(); setMessage(saved ? 'Purchase saved.' : 'Saving will retry; check the storage status above.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to update this purchase.'); } finally { setSaving(false); }
  }

  return <section className="planned-purchases purchase-history" aria-labelledby={titleId}>
    <header className="impact-section-heading purchase-panel-header">
      <div className="purchase-panel-heading-main">
        <i className="impact-icon-tile purchase-panel-icon" aria-hidden="true"><History size={18} /></i>
        <div>
          <h3 id={titleId}>{title}</h3>
          <p className="planned-purchases-summary">Track your recorded purchases and annual spending</p>
        </div>
      </div>
      <div className="planned-purchases-actions"><button type="button" className="purchase-panel-add" aria-expanded={formOpen} aria-controls="purchase-history-form" onClick={() => setFormOpen(current => !current)}>{formOpen ? 'Close form' : editing ? 'Continue editing' : '+ Add'}</button></div>
    </header>
    <div className="purchase-history-summary purchase-summary-strip purchase-summary-hero" aria-live="polite">
        <div className="purchase-history-hero-main">
          <span className="purchase-history-hero-label">Total purchase prices · {periodLabels[period]}</span>
          <strong className="purchase-history-hero-value">{priced.length ? money(total) : 'No prices recorded'}</strong>
          <small className="purchase-history-hero-count">{visible.length} {visible.length === 1 ? 'item' : 'items'}{missingPrices ? ` · ${missingPrices} without a price` : ''}</small>
        </div>
        <p className="purchase-history-hero-note">{estimated ? `Includes ${estimated} shopping-list ${estimated === 1 ? 'price, which may be an estimate' : 'prices, which may be estimates'}.` : 'Purchase prices, not payments made. Bought shopping items appear here.'}</p>
      </div>
      <AppDrawer id="purchase-history-form" open={formOpen} title={editing ? 'Edit purchase record' : 'Add purchase record'} onClose={reset} onSubmit={save} busy={saving} className="finance-page" footer={<DrawerActions onCancel={reset} busy={saving} label={editing ? 'Save changes' : 'Record purchase'} />}><div className="ui-fields">
        <label className="work-log-field"><span>Purchased item name</span><input ref={nameInput} value={name} maxLength={200} required onChange={event => setName(event.target.value)} /></label>
        <label className="work-log-field"><span>Purchase price (RM)</span><input type="number" min="0" max="999999999.99" step="0.01" required value={price} onChange={event => setPrice(event.target.value)} /></label>
        <label className="work-log-field"><span>Purchase date (optional)</span><input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
        <label className="work-log-field"><span>Payment status</span><select aria-label="Payment status" value={paymentStatus} onChange={event => setPaymentStatus(event.target.value as PurchasePaymentStatus | '')}><option value="">Not specified</option><option value="paid">Paid in full</option><option value="paying">Still paying</option></select></label>
        <label className="work-log-field"><span>Note (optional)</span><textarea rows={3} maxLength={500} value={note} placeholder="e.g. Bought from Shopee, 1-year warranty" onChange={event => setNote(event.target.value)} /></label>
        </div>{message && <p role="status">{message}</p>}</AppDrawer>
      <p className="lists-status" aria-live="polite" hidden={!message}>{message}</p>
      {history.length > 0 && <div className="purchase-history-tools">
        <label className="work-log-field"><span>Search purchases</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by item name" /></label>
        <label className="work-log-field"><span>Period</span><select value={period} onChange={event => setPeriod(event.target.value as Period)}><option value="all">All purchases</option><option value="month">This month</option><option value="year">This year</option><option value="undated">Undated</option></select></label>
        <label className="work-log-field"><span>Sort by</span><select value={sort} onChange={event => setSort(event.target.value as Sort)}><option value="recent">Newest date</option><option value="oldest">Oldest date</option><option value="highest">Highest price</option><option value="lowest">Lowest price</option><option value="name">Item name</option></select></label>
      </div>}
      {history.length === 0 ? <p className="lists-empty">No purchases recorded yet.</p> : sorted.length === 0 ? <p className="lists-empty">No purchases match these filters.</p> : <ul className="planned-purchases-list purchase-history-list">{sorted.map(item => <li className="impact-purchase" key={item.id}>
        <div className="impact-purchase-heading"><div className="impact-purchase-main"><div className="purchase-history-name"><i className="impact-icon-tile"><ImpactIcon name={categoryIcon(item.name)} /></i><span>{item.name}</span></div><p className="impact-purchase-meta">{item.purchasedOn ? dateLabel(item.purchasedOn) : 'Date not recorded'}{item.kind === 'purchase' ? ' · Shopping-list price may be an estimate' : ''}</p>{item.note && <p className="impact-purchase-meta purchase-history-item-note"><span className="purchase-history-note-label">Note</span>{item.note}</p>}</div><strong>{item.price === null ? 'No price recorded' : money(item.price)}</strong><div className="planned-purchase-row-actions">{workflow?.purchaseOperations[item.id] ? <WorkflowButton request={{ kind: workflow.purchasePlans[item.id] ? 'installment' : 'undo', sourceId: workflow.purchasePlans[item.id] ?? workflow.purchaseOperations[item.id] }}>{workflow.purchasePlans[item.id] ? 'Record installment' : 'Undo linked purchase'}</WorkflowButton> : linkedPurchaseIds.includes(item.id) ? <span className="ledger-linked-label">Payment linked</span> : onRecordPayment && <button type="button" className="work-log-tool-button" onClick={() => onRecordPayment(item)}>Record payment</button>}<select className="purchase-payment-status" aria-label={`Payment status for ${item.name}`} value={item.paymentStatus ?? ''} disabled={!!workflow?.purchaseOperations[item.id]} onChange={event => { const next = event.currentTarget.value as PurchasePaymentStatus | ''; if (editing === item.id) setPaymentStatus(next); void update(current => current.map(entry => entry.id === item.id ? { ...entry, paymentStatus: next || undefined } : entry), 'Payment status updated.').then(saved => setMessage(saved ? 'Payment status saved.' : 'Saving will retry; check the storage status above.')); }}><option value="">Not specified</option><option value="paid">Paid in full</option><option value="paying">Still paying</option></select><button type="button" aria-label={`Edit ${item.name}`} title={`Edit ${item.name}`} onClick={() => { setEditing(item.id); setName(item.name); setPrice(item.price === null ? '' : String(item.price)); setDate(item.purchasedOn ?? ''); setPaymentStatus(item.paymentStatus ?? ''); setNote(item.note ?? ''); if (formOpen) nameInput.current?.focus(); setFormOpen(true); }}><Pencil size={15} aria-hidden="true" /></button><button type="button" className="planned-purchase-delete" aria-label={`Delete ${item.name}`} title={`Delete ${item.name}`} onClick={() => { if (window.confirm(item.kind === 'purchase' ? `Delete “${item.name}” from purchase history and the shopping list?` : `Delete purchase “${item.name}”?`)) { void update(current => current.filter(entry => entry.id !== item.id), 'Purchase deleted.'); if (editing === item.id) reset(); } }}><Trash2 size={15} aria-hidden="true" /></button></div></div>
      </li>)}</ul>}
  </section>;
}
