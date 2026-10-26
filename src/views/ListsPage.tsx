import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';
import type { ListItem, ListKind } from '@/src/state/lists';
import './lists.css';

const money = (value: number) => `RM${value.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ListsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [items, setItems] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [kind, setKind] = useState<ListKind>('todo');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const pendingPurchases = items.filter(item => item.kind === 'purchase' && !item.done);
  const total = pendingPurchases.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const unpriced = pendingPurchases.filter(item => item.price === null).length;

  function reset() { setName(''); setPrice(''); setEditingId(null); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) { setStatus('Enter an item name.'); nameInput.current?.focus(); return; }
    const amount = kind === 'purchase' && price !== '' ? Number(price) : null;
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 999999999.99)) {
      setStatus('Enter a valid price from RM0 to RM999,999,999.99.'); return;
    }
    const id = editingId ?? crypto.randomUUID();
    setSaving(true);
    try {
      const saved = await setItems(current => editingId
        ? current.map(item => item.id === id ? { ...item, name: name.trim(), kind, price: amount } : item)
        : [...current, { id, name: name.trim(), kind, price: amount, done: false }]);
      setStatus(saved ? (editingId ? 'Changes saved.' : 'Item added.') : 'Item kept for this session. Saving will retry; check the storage status above.');
      reset(); nameInput.current?.focus();
    } finally { setSaving(false); }
  }
  async function updateItems(update: (current: ListItem[]) => ListItem[], message: string) {
    const saved = await setItems(update);
    setStatus(saved ? message : 'Saving will retry; check the storage status above.');
  }

  return <div className={embedded ? "lists-page" : "page-shell lists-page"}>
    {embedded ? <h2>To-dos & shopping</h2> : <PageHeader eyebrow="Everyday plans" title="Lists" description="Keep track of things to do and things to buy." accent="green" />}
    <div className="lists-summary" aria-label="List summary">
      <div><span>To-dos remaining</span><strong>{items.filter(item => item.kind === 'todo' && !item.done).length}</strong></div>
      <div><span>Planned purchases remaining</span><strong>{money(total)}</strong><small>{pendingPurchases.length} items{unpriced ? ` · ${unpriced} without a price` : ''}</small></div>
    </div>
    <section className="work-log-form-card" aria-labelledby="list-form-title">
      <h2 id="list-form-title">{editingId ? 'Edit item' : 'Add an item'}</h2>
      <form className="lists-form" onSubmit={save}>
        <label className="work-log-field"><span>List</span><select aria-label="List" value={kind} onChange={event => setKind(event.target.value as ListKind)}><option value="todo">To-do</option><option value="purchase">Shopping</option></select></label>
        <label className="work-log-field"><span>Item name</span><input ref={nameInput} value={name} onChange={event => setName(event.target.value)} required maxLength={200} placeholder={kind === 'todo' ? 'e.g. Book a service appointment' : 'e.g. New headphones'} /></label>
        {kind === 'purchase' && <label className="work-log-field"><span>Price (RM, optional)</span><input type="number" inputMode="decimal" min="0" max="999999999.99" step="0.01" value={price} onChange={event => setPrice(event.target.value)} placeholder="Add a price later" /></label>}
        <div className="lists-actions"><button className="work-log-save-button" disabled={saving} type="submit">{editingId ? 'Save changes' : 'Add item'}</button>{editingId && <button className="work-log-tool-button" type="button" onClick={reset}>Cancel editing</button>}</div>
      </form>
      <p className="lists-status" role="status">{status || 'Prices are your estimates. Purchases do not change your finance balances.'}</p>
    </section>
    <div className="lists-columns">{(['todo', 'purchase'] as const).map(listKind => {
      const entries = items.filter(item => item.kind === listKind);
      return <section key={listKind} className="work-log-history-card" aria-labelledby={`list-${listKind}`}>
        <h2 id={`list-${listKind}`}>{listKind === 'todo' ? 'To-do list' : 'Shopping list'}</h2>
        {entries.length === 0 ? <p className="lists-empty">{listKind === 'todo' ? 'Add a task above to get started.' : 'Add something you plan to buy, with a price now or later.'}</p> : <ul className="lists-items">{[...entries].sort((a, b) => Number(a.done) - Number(b.done)).map(item => <li key={item.id} className={item.done ? 'lists-item lists-item-done' : 'lists-item'}>
          <label className="lists-check"><input type="checkbox" checked={item.done} aria-label={`${item.done ? 'Reopen' : listKind === 'purchase' ? 'Mark bought:' : 'Complete:'} ${item.name}`} onChange={() => void updateItems(current => current.map(entry => entry.id === item.id ? { ...entry, done: !entry.done } : entry), item.done ? 'Item reopened.' : 'Item completed.')} /><span>{item.name}<small>{item.done ? (listKind === 'purchase' ? 'Bought' : 'Done') : 'Pending'}</small></span></label>
          {listKind === 'purchase' && <strong className="lists-price">{item.price === null ? 'No price yet' : money(item.price)}</strong>}
          <div className="lists-actions"><button className="work-log-tool-button" type="button" aria-label={`Edit ${item.name}`} onClick={() => { setEditingId(item.id); setKind(item.kind); setName(item.name); setPrice(item.price === null ? '' : String(item.price)); nameInput.current?.focus(); }}>Edit</button><button className="work-log-tool-button" type="button" aria-label={`Delete ${item.name}`} onClick={() => { if (!window.confirm(`Delete “${item.name}”?`)) return; void updateItems(current => current.filter(entry => entry.id !== item.id), 'Item deleted.'); if (editingId === item.id) reset(); }}>Delete</button></div>
        </li>)}</ul>}
      </section>;
    })}</div>
  </div>;
}
