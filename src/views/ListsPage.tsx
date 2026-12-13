import { ListTodo, Pencil, ShoppingBag, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { useFinanceWorkflow, WorkflowButton } from '@/src/components/finance/FinanceWorkflowContext';
import { activeWorkflowOperations } from '@/src/utils/financeWorkflows';
import { useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';
import type { ListItem, ListKind } from '@/src/state/lists';
import { ListsPlanner } from './ListsPlanner';
import { PurchaseHistory } from './PurchaseHistory';
import { SubscriptionTrackerCard } from '@/src/components/finance/SubscriptionTrackerCard';
import { RenewalAlertsCard } from '@/src/components/finance/RenewalAlertsCard';
import { PurchasePlanner } from '@/src/components/finance/PurchasePlanner';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE, normalizeCommuteState, normalizeFinanceState, normalizeGoalsState } from '@/src/state/defaults';
import { createCommuteScenarioCollection, normalizeCommuteScenarioCollection } from '@/src/state/scenarios';
import { handleTabListKeyDown } from '@/src/utils/accessibility';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { calculatePortfolioBalance, calculateWeightedAnnualRate, getIncludedHoldings, getLiquidHoldings, getTrackedCommitment } from '@/src/utils/yieldCalculator';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import '@/src/components/finance/finance.css';
import '@/src/components/goals/goals.css';
import './lists.css';

const money = (value: number) => `RM${value.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const listTabs = [
  { id: 'lists', label: 'To-do & shopping' },
  { id: 'history', label: 'Purchase history' },
  { id: 'commitments', label: 'Commitments' },
  { id: 'scenario', label: 'Purchase planner' },
  { id: 'subscriptions', label: 'Subscriptions' },
] as const;
type ListsTab = typeof listTabs[number]['id'];

export function ListsPage({ embedded = false, initialSection = 'lists', singleSection = false, billsOnly = false, listsOnly = false }: { embedded?: boolean; initialSection?: ListsTab; singleSection?: boolean; billsOnly?: boolean; listsOnly?: boolean } = {}) {
  const workflow=useFinanceWorkflow();
  const [items, setItems] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [activeSection, setActiveSection] = useState<ListsTab>(initialSection);
  const tabId = useId();
  const [finance, setFinance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const [goals] = useLocalStorage('lifecalc.goals', DEFAULT_GOALS_STATE, normalizeGoalsState);
  const [legacyCommute] = useLocalStorage('lifecalc.commute', DEFAULT_COMMUTE_STATE, normalizeCommuteState);
  const initialCommute = useMemo(() => createCommuteScenarioCollection(legacyCommute), [legacyCommute]);
  const [commuteScenarios] = useLocalStorage('lifecalc.commuteScenarios', initialCommute, normalizeCommuteScenarioCollection);
  const hourlyTimeValue = (commuteScenarios.items.find(item => item.id === commuteScenarios.activeId)?.state ?? legacyCommute).settings.hourlyTimeValue ?? 30;
  const weightedRate = calculateWeightedAnnualRate(getIncludedHoldings(finance.holdings, finance.includeEpf, finance.includeStock));
  const subscriptionCalculation = calculateSubscriptionTotals(finance.subscriptions, weightedRate, hourlyTimeValue);
  const liquidHoldings = getLiquidHoldings(finance.holdings);
  const trackedPayment = getTrackedCommitment(finance.purchase).monthlyPayment;
  const runway = calculateEmergencyRunway(calculatePortfolioBalance(liquidHoldings), finance.runway, subscriptionCalculation.monthlyTotal, trackedPayment);
  const [kind, setKind] = useState<ListKind>('todo');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [financeError,setFinanceError]=useState('');
  const [trackedEditorOpen,setTrackedEditorOpen]=useState(false);
  const saveFinance=async(update:Parameters<typeof setFinance>[0])=>{setFinanceError('');try{return await setFinance(update);}catch(error){setFinanceError(error instanceof Error?error.message:'Unable to update finance settings.');throw error;}};
  const [formOpen,setFormOpen]=useState(false);
  const [saving, setSaving] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const pendingPurchases = items.filter(item => item.kind === 'purchase' && !item.done);
  const total = pendingPurchases.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const unpriced = pendingPurchases.filter(item => item.price === null).length;
  const visibleTabs = billsOnly
    ? (['commitments', 'subscriptions'] as const).map(id => listTabs.find(tab => tab.id === id)!)
    : listTabs;

  function reset() { setFormOpen(false); setName(''); setPrice(''); setEditingId(null); }
  function startAdd(nextKind: ListKind) { reset(); setKind(nextKind); setFormOpen(true); }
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
    } catch(error) {setStatus(error instanceof Error?error.message:'Unable to save this record.');} finally { setSaving(false); }
  }
  async function updateItems(update: (current: ListItem[]) => ListItem[], message: string) {
    try { const saved = await setItems(update);
    setStatus(saved ? message : 'Saving will retry; check the storage status above.'); return saved; } catch(error) {setStatus(error instanceof Error?error.message:'Unable to update this record.');throw error;}
  }

  return <div className={`${embedded ? "lists-page" : "page-shell lists-page"}${listsOnly ? " lists-simple" : ""}${billsOnly ? " lists-bills" : ""}`}>{financeError&&<p className="lists-status" role="alert">{financeError}</p>}
    {billsOnly && <div className="lists-simple-head lists-bills-head">
      <div className="lists-simple-head-copy"><h2>Bills &amp; installments</h2><p>Installments and subscriptions in one place.</p></div>
    </div>}
    {listsOnly && <div className="lists-simple-head">
      <div className="lists-simple-head-copy"><h2>To-dos &amp; shopping</h2><p>Everyday tasks and the things you plan to buy.</p></div>
      <button type="button" className="lists-simple-add" data-finance-add="list" onClick={()=>startAdd(kind)}>+ Add item</button>
    </div>}
    {!singleSection && !billsOnly && !listsOnly && (embedded ? <h2>{billsOnly ? 'Bills & installments' : 'To-dos & shopping'}</h2> : <PageHeader eyebrow="Everyday plans" title="Lists" description="Keep track of things to do and things to buy." accent="green" />)}
    {!singleSection && !billsOnly && !listsOnly && <div className="lists-summary" aria-label="List summary">
      <div><span>To-dos remaining</span><strong>{items.filter(item => item.kind === 'todo' && !item.done).length}</strong></div>
      <div><span>Planned purchases remaining</span><strong>{money(total)}</strong><small>{pendingPurchases.length} items{unpriced ? ` · ${unpriced} without a price` : ''}</small></div>
    </div>}
    {!singleSection && !listsOnly && <div className="lists-tabs" role="tablist" aria-label={billsOnly ? 'Bills and installment sections' : 'Lists sections'} onKeyDown={handleTabListKeyDown}>
      {visibleTabs.map(tab => <button key={tab.id} type="button" role="tab" id={`${tabId}-tab-${tab.id}`} aria-controls={`${tabId}-panel-${tab.id}`} aria-selected={activeSection === tab.id} tabIndex={activeSection === tab.id ? 0 : -1} onClick={() => setActiveSection(tab.id)}>{billsOnly && tab.id === 'commitments' ? 'Installments' : billsOnly && tab.id === 'subscriptions' ? 'Subscriptions & bills' : tab.label}</button>)}
    </div>}
    {!billsOnly && <div className="lists-tab-panel" role={listsOnly ? undefined : 'tabpanel'} id={listsOnly ? undefined : `${tabId}-panel-lists`} aria-labelledby={listsOnly ? undefined : `${tabId}-tab-lists`} hidden={!listsOnly && activeSection !== 'lists'}>
    {!listsOnly && <div className="ui-section-header"><div><h3>Your lists</h3><p className="ui-description">To-dos and future purchases.</p></div><button type="button" className="ui-button ui-secondary" data-finance-add="list" onClick={()=>{reset();setFormOpen(true);}}>+ Add item</button></div>}
    <AppDrawer open={formOpen} title={editingId?'Edit item':'Add item'} onClose={reset} onSubmit={save} busy={saving} className="finance-page" footer={<DrawerActions onCancel={reset} busy={saving} label={editingId?'Save changes':'Add item'}/>}><div className="ui-fields">
        <label className="work-log-field lists-entry-kind"><span>List</span><select aria-label="List" value={kind} onChange={event => setKind(event.target.value as ListKind)}><option value="todo">To-do</option><option value="purchase">Shopping</option></select></label>
        <label className="work-log-field lists-entry-name"><span>Item name</span><input ref={nameInput} value={name} onChange={event => setName(event.target.value)} required maxLength={200} placeholder={kind === 'todo' ? 'e.g. Book a service appointment' : 'e.g. New headphones'} /></label>
        {kind === 'purchase' && <label className="work-log-field lists-entry-price"><span>Price (RM, optional)</span><input type="number" inputMode="decimal" min="0" max="999999999.99" step="0.01" value={price} onChange={event => setPrice(event.target.value)} placeholder="Add a price later" /></label>}
    </div>{status&&<p role="status">{status}</p>}</AppDrawer><p className="lists-status" role="status">{status}</p>
    <div className="lists-columns">{(['todo', 'purchase'] as const).map(listKind => {
      const entries = items.filter(item => item.kind === listKind);
      const openCount = entries.filter(item => !item.done).length;
      return <section key={listKind} className={`work-log-history-card lists-simple-card lists-simple-card-${listKind}`} aria-labelledby={`list-${listKind}`}>
        {listsOnly ? <div className="lists-simple-card-head">
          <span className="lists-simple-icon" aria-hidden="true">{listKind === 'todo' ? <ListTodo size={16} /> : <ShoppingBag size={16} />}</span>
          <div className="lists-simple-card-title"><h2 id={`list-${listKind}`}>{listKind === 'todo' ? 'To-do list' : 'Shopping list'}</h2><p>{listKind === 'todo' ? `${openCount} open` : `${openCount} planned${total > 0 ? ` · ${money(total)}` : ''}`}</p></div>
          <button type="button" className="lists-simple-card-add" aria-label={listKind === 'todo' ? 'Add task' : 'Add shopping item'} onClick={() => startAdd(listKind)}>+ Add</button>
        </div> : <h2 id={`list-${listKind}`}>{listKind === 'todo' ? 'To-do list' : 'Shopping list'}</h2>}
        {entries.length === 0 ? <p className="lists-empty">{listsOnly ? (listKind === 'todo' ? 'No tasks yet. Add one above.' : 'No planned purchases yet. Add what you are considering.') : (listKind === 'todo' ? 'Use Add item to create a task.' : 'Add something you plan to buy, with a price now or later.')}</p> : <ul className="lists-items">{[...entries].sort((a, b) => Number(a.done) - Number(b.done)).map(item => <li key={item.id} className={`lists-item lists-list-row lists-list-row-${listKind}${item.done ? ' lists-item-done' : ''}`}>
          <label className="lists-check"><input type="checkbox" checked={item.done} aria-label={`${item.done ? 'Reopen' : listKind === 'purchase' ? 'Mark bought:' : 'Complete:'} ${item.name}`} onChange={() => {if(listsOnly){void updateItems(current => current.map(entry => entry.id === item.id ? { ...entry, done: !entry.done } : entry), item.done ? 'Item reopened.' : 'Item completed.');return;}const operation=activeWorkflowOperations(finance).find(o=>o.kind==='shopping'&&o.sourceId===item.id);if(listKind==='purchase'&&workflow?.enabled){if(!item.done||operation)workflow.open({kind:item.done&&operation?'undo':'shopping',sourceId:item.done&&operation?operation.id:item.id});if(item.done&&!operation)void updateItems(current=>current.map(entry=>entry.id===item.id?{...entry,done:false}:entry),'Item reopened.');}else void updateItems(current => current.map(entry => entry.id === item.id ? { ...entry, done: !entry.done } : entry), item.done ? 'Item reopened.' : 'Item completed.');}} /><span>{item.name}{item.done && <small>{listKind === 'purchase' ? 'Bought' : 'Done'}</small>}</span></label>
          {listKind === 'purchase' && <strong className={`lists-price${item.price === null ? ' is-missing' : ''}`}>{item.price === null ? 'No price yet' : money(item.price)}</strong>}
          <div className="lists-actions">{listKind==='purchase'&&!item.done&&!listsOnly&&<WorkflowButton request={{kind:'shopping',sourceId:item.id}}>Buy / installments</WorkflowButton>}<button className="lists-row-icon" type="button" aria-label={`Edit ${item.name}`} title="Edit" onClick={() => { setFormOpen(true); setEditingId(item.id); setKind(item.kind); setName(item.name); setPrice(item.price === null ? '' : String(item.price)); nameInput.current?.focus(); }}><Pencil size={18} aria-hidden="true"/></button><button className="lists-row-icon" type="button" aria-label={`Delete ${item.name}`} title="Delete" onClick={() => { if (!window.confirm(`Delete “${item.name}”?`)) return; void updateItems(current => current.filter(entry => entry.id !== item.id), 'Item deleted.'); if (editingId === item.id) reset(); }}><Trash2 size={18} aria-hidden="true"/></button></div>
        </li>)}</ul>}
      </section>;
    })}</div>
    </div>}
    {!listsOnly && <>
    {!billsOnly && <div className="lists-tab-panel" role="tabpanel" id={`${tabId}-panel-history`} aria-labelledby={`${tabId}-tab-history`} hidden={activeSection !== 'history'}><PurchaseHistory items={items} update={updateItems} initialPeriod={billsOnly ? 'year' : 'all'} /></div>}
    <div className="lists-tab-panel" role="tabpanel" id={`${tabId}-panel-commitments`} aria-labelledby={`${tabId}-tab-commitments`} hidden={activeSection !== 'commitments'}><ListsPlanner items={items} update={updateItems} view="commitments" /></div>
    {!billsOnly && <div className="lists-tab-panel" role="tabpanel" id={`${tabId}-panel-scenario`} aria-labelledby={`${tabId}-tab-scenario`} hidden={activeSection !== 'scenario'}><ListsPlanner items={items} update={updateItems} view="scenario" />
    <button type="button" className="ui-button ui-secondary" onClick={()=>setTrackedEditorOpen(true)}>Edit tracked purchase & simulation</button><AppDrawer open={trackedEditorOpen} title="Tracked purchase & simulation" onClose={()=>setTrackedEditorOpen(false)} className="finance-page" footer={<button type="button" className="ui-button ui-secondary" onClick={()=>setTrackedEditorOpen(false)}>Done</button>}><PurchasePlanner holdings={liquidHoldings} purchase={finance.purchase} monthlyIncome={goals.monthlyIncome} hourlyTimeValue={hourlyTimeValue} monthlyBurnRate={runway.totalMonthlyBurnRate - trackedPayment} onSave={purchase => saveFinance(current => ({ ...current, purchase }))} />{financeError&&<p role="alert">{financeError}</p>}</AppDrawer>
    </div>}
    <div className="lists-tab-panel" role="tabpanel" id={`${tabId}-panel-subscriptions`} aria-labelledby={`${tabId}-tab-subscriptions`} hidden={activeSection !== 'subscriptions'}>
    <SubscriptionTrackerCard compact includeInExpenses={finance.runway.includeSubscriptions} subscriptions={finance.subscriptions} calculation={subscriptionCalculation} weightedYield={weightedRate} hourlyTimeValue={hourlyTimeValue} onChange={update => saveFinance(current => ({ ...current, subscriptions: typeof update === 'function' ? update(current.subscriptions) : update }))} />
    <RenewalAlertsCard compact calculation={subscriptionCalculation} onRenew={(id, renewalDate) => saveFinance(current => ({ ...current, subscriptions: current.subscriptions.map(item => item.id === id ? { ...item, renewalDate } : item) }))} />
    </div>
    </>}
  </div>;
}
