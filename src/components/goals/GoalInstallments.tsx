import { Pencil, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { GoalInstallmentItem } from '@/src/types/goals';
import { isGoalInstallmentItems } from '@/src/utils/goalInstallments';
import { formatCurrency } from '@/src/utils/formatters';

function monthAt(offset: number) { const now = new Date(); const date = new Date(now.getFullYear(), now.getMonth() + offset, 1); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; }
function labelMonth(value: string) { const [year, month] = value.split('-').map(Number); return new Intl.DateTimeFormat('en-MY', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1))); }
function addMonths(value: string, count: number) { const [year, month] = value.split('-').map(Number); const date = new Date(Date.UTC(year, month - 1 + count, 1)); return Number.isFinite(date.getTime()) ? `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}` : ''; }
function monthsBetween(start: string, end: string) { const [sy, sm] = start.split('-').map(Number); const [ey, em] = end.split('-').map(Number); return (ey - sy) * 12 + em - sm + 1; }

export function GoalInstallments({ items, onChange }: { items: GoalInstallmentItem[]; onChange: (items: GoalInstallmentItem[]) => void }) {
  const [editorOpen,setEditorOpen]=useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [start, setStart] = useState(monthAt(0));
  const [months, setMonths] = useState('12');
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  function reset() { setEditorOpen(false); setName(''); setAmount(''); setStart(monthAt(0)); setMonths('12'); setEditing(null); }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = Number(months);
    const item = { id: editing ?? crypto.randomUUID(), name: name.trim(), monthlyPayment: Number(amount) / count, totalPrice: Number(amount), startMonth: start, endMonth: addMonths(start, count - 1) };
    if (!amount || !Number.isInteger(count) || count < 1 || count > 600 || !isGoalInstallmentItems([item]) || item.endMonth > monthAt(599)) { setMessage('Enter a valid total price, first month, and 1–600 payments ending within the next 50 years.'); return; }
    onChange(editing ? items.map(existing => existing.id === editing ? item : existing) : [...items, item]);
    setMessage(editing ? 'Installment updated.' : 'Installment added.'); reset();
  }
  return <div className="goal-installment-items">
    <h3>Individual installments</h3>
    <p className="goal-note">These commitments are available to Goals and the purchase scenario. Enter each payment once to avoid double counting. Start and end months are inclusive; each payment is estimated in its calendar month.</p>
    {items.length > 0 && <ul>{items.map(item => <li key={item.id}><div><strong>{item.name}</strong><small>{formatCurrency(item.monthlyPayment)}/month · {labelMonth(item.startMonth)} – {labelMonth(item.endMonth)} · Total {formatCurrency(item.totalPrice ?? item.monthlyPayment * monthsBetween(item.startMonth, item.endMonth))}</small></div><div className="goal-installment-actions"><button type="button" aria-label={`Edit installment ${item.name}`} onClick={() => { const count = monthsBetween(item.startMonth, item.endMonth); setEditorOpen(true); setEditing(item.id); setName(item.name); setAmount(String(item.totalPrice ?? Math.round(item.monthlyPayment * count * 100) / 100)); setStart(item.startMonth); setMonths(String(count)); setMessage(''); }} title="Edit installment"><Pencil size={18} aria-hidden="true"/></button><button type="button" aria-label={`Delete installment ${item.name}`} onClick={() => { if (window.confirm(`Delete installment “${item.name}”?`)) { onChange(items.filter(entry => entry.id !== item.id)); if (editing === item.id) reset(); setMessage('Installment deleted.'); } }} title="Delete installment"><Trash2 size={18} aria-hidden="true"/></button></div></li>)}</ul>}
    <button type="button" className="ui-button ui-secondary" onClick={()=>{reset();setEditorOpen(true);}}>+ Add installment</button>
    <AppDrawer open={editorOpen} title={editing?'Edit installment record':'Add installment record'} onClose={reset} onSubmit={save} className="finance-page" footer={<DrawerActions onCancel={reset} label={editing?'Save installment':'Add installment'}/>}><div className="ui-fields">
      <label className="input-group"><span className="input-label">Installment name</span><span className="input-control"><input maxLength={200} required value={name} onChange={event => setName(event.target.value)} /></span></label>
      <label className="input-group"><span className="input-label">Installment total price (RM)</span><span className="input-control"><input type="number" min="0" max="599999999994" step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} /></span></label>
      <label className="input-group"><span className="input-label">First payment month</span><span className="input-control"><input type="month" required max={monthAt(599)} value={start} onChange={event => setStart(event.target.value)} /></span></label>
      <label className="input-group"><span className="input-label">Installment number of payments</span><span className="input-control"><input type="number" min="1" max="600" step="1" required value={months} onChange={event => setMonths(event.target.value)} /></span></label>
</div>    <p className="goal-note">Estimated monthly payment: <strong>{amount !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0 && Number.isInteger(Number(months)) && Number(months) >= 1 && Number(months) <= 600 ? formatCurrency(Number(amount) / Number(months)) : 'Enter a price and number of payments'}</strong>. Equal payments; actual rounding may differ.</p>{message&&<p role="status">{message}</p>}</AppDrawer>

    <p className="goal-note" aria-live="polite">{message}</p>
  </div>;
}
