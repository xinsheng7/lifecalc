import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { CategoryBudgetsSection } from '@/src/components/finance/CategoryBudgetsSection';
import { CsvImportDrawer } from '@/src/components/finance/CsvImportDrawer';
import { WorkflowButton } from '@/src/components/finance/FinanceWorkflowContext';
import { useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CircleCheck, RotateCcw, Scale, Search, SlidersHorizontal, Undo2, Upload, Wallet } from 'lucide-react';
import type { FinanceState, SpendingCategory } from '@/src/types/finance';
import type { ListItem } from '@/src/state/lists';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import { PurchaseHistory } from '@/src/views/PurchaseHistory';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { activateLedger, assertReconciled, inferSpendingCategory, isFinanceLedger, ledgerBalances, parseLedgerAmount, postTransaction, reverseTransaction, SPENDING_CATEGORIES, SPENDING_CATEGORY_LABELS, transactionAccount } from '@/src/utils/transactionLedger';
import type { LedgerEntry, TransactionDraft, TransactionKind } from '@/src/utils/transactionLedger';
import './transaction-ledger.css';

interface Props {
  finance: FinanceState;
  onChange: (update: LocalStorageUpdate<FinanceState>) => Promise<boolean>;
  items: ListItem[];
  updateItems: (update: (items: ListItem[]) => ListItem[]) => Promise<boolean>;
}
const dateLabel = (date: string) => new Intl.DateTimeFormat('en-MY', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const monthLabel = (month: string) => new Intl.DateTimeFormat('en-MY', {month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
const labels: Record<TransactionKind, string> = { income: 'Income', expense: 'Expense', transfer: 'Transfer', refund: 'Refund', adjustment: 'Balance adjustment', reversal: 'Reversal', investment: 'Investment movement' };
function download(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const link = document.createElement('a'); link.href=url; link.download=name; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** Decorative kind icon; the row already names the kind in text. */
function KindIcon({ kind }: { kind: TransactionKind }) {
  if (kind === 'income') return <ArrowDownLeft size={16} />;
  if (kind === 'expense') return <ArrowUpRight size={16} />;
  if (kind === 'refund') return <RotateCcw size={16} />;
  if (kind === 'adjustment') return <Scale size={16} />;
  if (kind === 'reversal') return <Undo2 size={16} />;
  return <ArrowLeftRight size={16} />;
}

export function FinanceActivity({ finance, onChange, items, updateItems }: Props) {
  const today = getLocalDateIso();
  const [cutover, setCutover] = useState(today);
  const [preview, setPreview] = useState<FinanceState | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [setupOpen,setSetupOpen]=useState(false);
  const [draft, setDraft] = useState<TransactionDraft>(()=>({id:crypto.randomUUID(),kind:'expense',accountId:'',date:today,description:'',amountCents:0,category:'other'}));
  const [categoryManual, setCategoryManual] = useState(false);
  const [amount, setAmount] = useState('');
  const [decrease, setDecrease] = useState(false);
  const [search, setSearch] = useState('');
  const [filterKind, setFilterKind] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterAccount, setFilterAccount] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [untilDate, setUntilDate] = useState('');
  const [showReversed, setShowReversed] = useState(true);
  const nameInput = useRef<HTMLInputElement>(null);
  const ledger = isFinanceLedger(finance.ledger) ? finance.ledger : undefined;
  let recoveryError = '';
  if (finance.ledger !== undefined) { try { assertReconciled(finance); } catch (e) { recoveryError = (e as Error).message; } }
  const accounts = finance.holdings.filter(h=>draft.kind === 'adjustment' || transactionAccount(h));
  const paymentAccounts = finance.holdings.filter(transactionAccount);
  const reversed = useMemo(()=>new Set(ledger?.entries?.filter(e=>e.kind === 'reversal').map(e=>e.reversesId)),[ledger]);
  const linked = ledger?.entries?.filter(e=>e.sourcePurchaseId && !reversed.has(e.id)).map(e=>e.sourcePurchaseId!) ?? [];
  const accountName = (id: string) => finance.holdings.find(h=>h.id===id)?.name || ledger?.accounts?.find(a=>a.id===id)?.name || 'Archived account';
  const isArchived = (id: string) => !finance.holdings.some(h=>h.id===id);
  const entries = recoveryError ? [] : ledger?.entries ?? [];
  const visible = entries.filter(e => (!search || `${e.description} ${e.legs.map(l=>accountName(l.accountId)).join(' ')} ${e.category ? SPENDING_CATEGORY_LABELS[e.category] : ''}`.toLowerCase().includes(search.toLowerCase())) && (filterKind==='all' || e.kind===filterKind) && (filterCategory==='all' || (filterCategory==='uncategorized' ? !e.category : e.category===filterCategory)) && (filterAccount==='all' || e.legs.some(l=>l.accountId===filterAccount)) && (!fromDate || e.date>=fromDate) && (!untilDate || e.date<=untilDate) && (showReversed || (e.kind!=='reversal' && !reversed.has(e.id)))).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt));
  const net = visible.reduce((sum,e)=>sum+e.legs.reduce((n,l)=>n+l.deltaCents,0),0);
  const activeFilters = (filterKind !== 'all' ? 1 : 0) + (filterCategory !== 'all' ? 1 : 0) + (filterAccount !== 'all' ? 1 : 0) + (fromDate ? 1 : 0) + (untilDate ? 1 : 0) + (showReversed ? 0 : 1);
  const groups: { month: string; label: string; entries: LedgerEntry[] }[] = [];
  for (const entry of visible) {
    const month = entry.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.month === month) last.entries.push(entry);
    else groups.push({ month, label: monthLabel(month), entries: [entry] });
  }
  function accountText(entry: LedgerEntry) {
    const name = (id: string) => `${accountName(id)}${isArchived(id) ? ' (archived)' : ''}`;
    if ((entry.kind === 'transfer' || entry.kind === 'investment') && entry.legs[1]) return `${name(entry.legs[0].accountId)} → ${name(entry.legs[1].accountId)}`;
    return name(entry.legs[0].accountId);
  }
  function entryAmount(entry: LedgerEntry) {
    return entry.kind === 'transfer' || entry.kind === 'investment' ? Math.abs(entry.legs[0].deltaCents) : entry.legs.reduce((sum, leg) => sum + leg.deltaCents, 0);
  }
  function resetFilters() {
    setFilterKind('all'); setFilterCategory('all'); setFilterAccount('all'); setFromDate(''); setUntilDate(''); setShowReversed(true);
  }
  function clearFilters() {
    setSearch(''); resetFilters();
  }
  function start(kind: TransactionDraft['kind'], source?: ListItem) {
    if(!ledger)setSetupOpen(true);
    const desc = source?.name ?? '';
    setCategoryManual(false);
    setDraft({id:crypto.randomUUID(),kind,accountId:paymentAccounts[0]?.id ?? '',date:today,description:desc,amountCents:0,...(kind==='expense'||kind==='refund'?{category:inferSpendingCategory(desc)}:{}),...(source ? {sourcePurchaseId:source.id} : {})});
    setAmount(source?.price == null ? '' : String(source.price)); setDecrease(false); setError(''); setStatus(''); setFormOpen(true);
    requestAnimationFrame(()=>nameInput.current?.focus());
  }
  function reset() { setFormOpen(false); setCategoryManual(false); setDraft({id:crypto.randomUUID(),kind:'expense',accountId:'',date:today,description:'',amountCents:0,category:'other'}); setAmount(''); }
  async function run(action: (current: FinanceState)=>FinanceState, message: string) {
    if (busy) return false;
    setBusy(true); setError(''); setStatus('');
    try {
      const saved = await onChange(action);
      setStatus(saved ? message : 'Change is kept in this session. Saving will retry; check the storage status before closing.');
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save this change.'); return false; }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    try {
      const positive = parseLedgerAmount(amount);
      if (draft.sourcePurchaseId && !window.confirm('Record this payment only if it is not already included in the opening balance. Continue?')) return;
      const next = {...draft, amountCents: draft.kind==='adjustment' && decrease ? -positive : positive};
      if (await run(current=>postTransaction(current,next,today),'Transaction recorded. Account balances updated once.')) reset();
    } catch (e) { setError((e as Error).message); }
  }
  if (recoveryError) return <section className="ledger-panel ledger-recovery"><h2>Transactions need recovery</h2><p role="alert">{recoveryError}</p><p>Your saved balances are still available. Do not enter transactions until the ledger is restored.</p><div className="ledger-actions"><button onClick={()=>download('lifecalc-finance-recovery.json',finance)}>Download finance recovery data</button><a href="/#backup-title">Backup &amp; restore</a></div></section>;
  return <div className="finance-activity">
    <section className="ledger-panel ledger-transactions" aria-labelledby="ledger-title">
      <div className="ledger-heading">
        <div className="ledger-heading-copy">
          <h2 id="ledger-title">Transactions</h2>
          <p>{ledger ? 'Every confirmed payment updates your account balances. Transfers move money between cash accounts.' : 'Record confirmed income, expenses and transfers against your saved account balances.'}</p>
        </div>
        {ledger && <div className="ledger-quick-add" role="group" aria-label="Record a transaction">
          {(['expense','income','transfer','refund'] as const).map(kind=><button key={kind} type="button" data-ledger-add={kind} disabled={busy} onClick={()=>start(kind)}><span className="ledger-add-icon"><KindIcon kind={kind} /></span><span>{labels[kind]}</span></button>)}
        </div>}
      </div>
      {!ledger && <div className="ledger-start">
        <span className="ledger-start-icon" aria-hidden="true"><Wallet size={20} /></span>
        <div className="ledger-start-copy">
          <h3>Start from your saved balances</h3>
          <p>Your current balances become opening balances. Only payments you confirm from today change them, so nothing is counted twice.</p>
          <ul>
            <li><CircleCheck size={14} aria-hidden="true" />Balances stay as they are until you record a payment</li>
            <li><CircleCheck size={14} aria-hidden="true" />Purchases, subscriptions and forecasts are untouched</li>
            <li><CircleCheck size={14} aria-hidden="true" />Every transaction can be reversed from this page</li>
          </ul>
          <button type="button" className="ledger-primary" onClick={()=>setSetupOpen(true)}>Set up transactions</button>
        </div>
      </div>}
      <AppDrawer open={setupOpen} title="Set up transactions" onClose={()=>{setSetupOpen(false);reset();}} busy={busy} className="finance-page" footer={<button type="button" className="ui-button ui-secondary" disabled={busy} onClick={()=>{setSetupOpen(false);reset();}}>Cancel</button>}><div className="ui-fields">
        <h3>Keep your balances. Start from here.</h3><p>Existing account balances become opening balances. Purchase history, scheduled payments and forecasts stay as they are. Only payments you confirm after the opening date affect balances. The balances below must represent your accounts on that date; avoid recording payments already included.</p>
        <label>Opening date<input type="date" value={cutover} max={today} onChange={e=>{setCutover(e.target.value);setPreview(null);}} /></label>
        <button type="button" className="ui-button ui-secondary" disabled={busy} onClick={()=>{try { setPreview(activateLedger(finance,cutover));setError(''); } catch(e){setError((e as Error).message);}}}>Preview opening balances</button>
        {preview && <div className="ledger-preview"><h3>Opening balance preview · {dateLabel(cutover)}</h3><ul>{preview.ledger!.accounts.map(a=><li key={a.id}><span>{a.name}</span><strong>{formatCurrency(a.openingCents/100)}</strong></li>)}</ul><p>No historical purchases will be deducted. A finance recovery checkpoint is retained with the ledger. Use Home → Backup &amp; restore for a complete app backup.</p><div className="ledger-actions"><button type="button" className="ui-button ui-secondary" onClick={()=>download('lifecalc-finance-before-ledger.json',{format:'lifecalc-finance-checkpoint',version:1,finance:JSON.parse(preview.ledger!.checkpoint)})}>Download finance checkpoint</button><button type="button" className="ui-button ui-primary" disabled={busy} onClick={async()=>{
          const result=await run(current=>{if(JSON.stringify(current)!==preview.ledger!.checkpoint) throw new Error('Accounts changed since the preview. Preview the opening balances again.');return activateLedger(current,cutover);},'Transactions enabled. Opening balances preserved.'); if(result){setPreview(null);setSetupOpen(false);}
        }}>Enable transactions</button></div></div>}
      {error&&<p role="alert">{error}</p>}</div></AppDrawer>
      {ledger && <>
        <p className="ledger-origin"><span className="ledger-origin-currency">MYR</span><span>Opening date {dateLabel(ledger.cutoverDate)}</span><span aria-hidden="true">·</span><span>Actual transactions</span></p>
        <div className="ledger-toolbar">
          <label className="ledger-search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search transactions" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search description or account" /></label>
          <details className="ledger-filter-disclosure"><summary><SlidersHorizontal size={15} aria-hidden="true" />Filter transactions{activeFilters > 0 && <span className="ledger-filter-count">{activeFilters}</span>}</summary><div className="ledger-filters">
            <label>Type<select value={filterKind} onChange={e=>setFilterKind(e.target.value)}><option value="all">All types</option>{Object.entries(labels).map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}</select></label>
            <label>Category<select value={filterCategory} onChange={e=>setFilterCategory(e.target.value)}><option value="all">All categories</option>{SPENDING_CATEGORIES.map(cat=><option key={cat} value={cat}>{SPENDING_CATEGORY_LABELS[cat]}</option>)}<option value="uncategorized">Uncategorized</option></select></label>
            <label>Filter account<select value={filterAccount} onChange={e=>setFilterAccount(e.target.value)}><option value="all">All accounts</option>{ledger.accounts.map(a=><option key={a.id} value={a.id}>{accountName(a.id)}{isArchived(a.id)?' (archived)':''}</option>)}</select></label>
            <label>From date<input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)} /></label><label>Until date<input type="date" value={untilDate} onChange={e=>setUntilDate(e.target.value)} /></label>
            <label className="ledger-checkbox"><input type="checkbox" checked={showReversed} onChange={e=>setShowReversed(e.target.checked)} />Include reversed entries</label>
            {activeFilters > 0 && <button type="button" className="ledger-filter-reset" onClick={resetFilters}>Reset filters</button>}
          </div></details>
          <button type="button" className="ledger-secondary" disabled={busy || !paymentAccounts.length} onClick={()=>setCsvOpen(true)}><Upload size={14} aria-hidden="true" style={{marginRight:6}} />Import CSV</button>
          <button type="button" className="ledger-secondary ledger-reconcile" disabled={busy} onClick={()=>start('adjustment')}>Reconcile a balance</button>
        </div>
        {fromDate && untilDate && fromDate>untilDate && <p role="alert" className="ledger-alert">The from date must be before the until date.</p>}
        <div className="ledger-summary">
          <div className="ledger-summary-item ledger-summary-primary"><span>Net asset movement</span><strong className={net > 0 ? 'is-positive' : undefined}>{net > 0 ? '+' : ''}{formatCurrency(net/100)}</strong></div>
          <div className="ledger-summary-item ledger-summary-count"><span>Records shown</span><strong>{visible.length}</strong></div>
          <p className="ledger-summary-note">Transfers and linked movements net to zero. Balance adjustments change assets without counting as income.</p>
        </div>
        {visible.length===0 ? <div className="ledger-empty"><p>No confirmed transactions match this view.</p>{(search || activeFilters > 0) && <button type="button" className="ledger-secondary" onClick={clearFilters}>Clear search &amp; filters</button>}</div> : <div className="ledger-groups">{groups.map(group=><section className="ledger-group" key={group.month} aria-label={group.label}>
          <h3 className="ledger-group-heading"><span>{group.label}</span><span className="ledger-group-count">{group.entries.length}</span></h3>
          <ul className="ledger-entries">{group.entries.map(entry=>{ const entryValue = entryAmount(entry); const neutral = entry.kind==='transfer' || entry.kind==='investment'; return <li key={entry.id} className="ledger-entry" data-kind={entry.kind}>
            <span className="ledger-entry-icon" aria-hidden="true"><KindIcon kind={entry.kind} /></span>
            <div className="ledger-entry-copy">
              <div className="ledger-entry-title"><strong>{entry.description}</strong>{entry.category && <span className="ledger-tag">{SPENDING_CATEGORY_LABELS[entry.category]}</span>}{reversed.has(entry.id) && <span className="ledger-tag">Reversed</span>}{entry.sourcePurchaseId && <span className="ledger-tag ledger-tag-linked">Linked purchase</span>}</div>
              <p className="ledger-entry-meta"><span>{labels[entry.kind]}</span><span aria-hidden="true">·</span><span>{dateLabel(entry.date)}</span><span aria-hidden="true">·</span><span>{accountText(entry)}</span></p>
            </div>
            <div className="ledger-entry-end">
              <strong className={`ledger-entry-amount${entryValue > 0 && !neutral ? ' is-positive' : ''}${neutral ? ' is-neutral' : ''}`}>{neutral ? formatCurrency(entryValue/100) : `${entryValue > 0 ? '+' : ''}${formatCurrency(entryValue/100)}`}</strong>
              <div className="ledger-entry-actions">
                {entry.kind!=='reversal' && !reversed.has(entry.id) && entry.workflowId && <WorkflowButton request={{kind:'undo',sourceId:entry.workflowId}}>Undo linked operation</WorkflowButton>}
                {entry.kind!=='reversal' && !reversed.has(entry.id) && !entry.workflowId && <button type="button" disabled={busy} aria-label={`Reverse ${entry.description}`} onClick={()=>{if(window.confirm(`Reverse “${entry.description}”? Equal and opposite movements will be recorded today; the original stays in history.`))void run(current=>reverseTransaction(current,entry.id,today,crypto.randomUUID()),'Transaction reversed. Original history retained.');}}>Reverse</button>}
              </div>
            </div>
          </li>;})}</ul>
        </section>)}</div>}
        <details className="ledger-reconciliation"><summary>Opening balances, reconciliation &amp; recovery</summary><ul>{ledger.accounts.map(a=><li key={a.id}><span>{accountName(a.id)}{isArchived(a.id)?' (archived)':''}</span><span>Opening {formatCurrency(a.openingCents/100)} → Current <strong>{formatCurrency(ledgerBalances(ledger).get(a.id)!/100)}</strong></span></li>)}</ul><p>Opening balances plus recorded movements equal the current balances. Editing a balance in Accounts creates an adjustment. Removing an account archives its ledger history.</p><div className="ledger-actions"><button type="button" onClick={()=>download('lifecalc-finance-ledger.json',finance)}>Download finance &amp; ledger</button><button type="button" onClick={()=>download('lifecalc-finance-before-ledger.json',{format:'lifecalc-finance-checkpoint',version:1,finance:JSON.parse(ledger.checkpoint)})}>Download opening checkpoint</button>{ledger.entries.length===0 && !finance.workflows?.operations.length && <button type="button" disabled={busy} onClick={()=>{if(window.confirm('Undo activation and restore the exact finance checkpoint? No transactions have been entered.'))void run(current=>{assertReconciled(current);if(current.ledger.entries.length)throw new Error('Transactions now exist. Restore a backup explicitly instead.');return JSON.parse(current.ledger.checkpoint) as FinanceState;},'Activation undone. Original finance state restored.');}}>Undo activation</button>}</div></details>
        <AppDrawer open={formOpen} title="Record transaction" onClose={reset} onSubmit={save} busy={busy} className="finance-page" footer={<DrawerActions onCancel={reset} busy={busy} label="Confirm transaction"/>}><div className="ui-fields">
          <label>Transaction type<select value={draft.kind} disabled={busy || !!draft.sourcePurchaseId} onChange={e=>{const nextKind=e.target.value as TransactionDraft['kind'];setDraft({...draft,kind:nextKind,accountId:paymentAccounts[0]?.id ?? '',toAccountId:undefined,category:nextKind==='expense'||nextKind==='refund'?(draft.category ?? inferSpendingCategory(draft.description)):undefined});}}>{(['expense','income','transfer','refund','adjustment'] as const).map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>
          <label>Description<input ref={nameInput} value={draft.description} maxLength={250} required disabled={busy} onChange={e=>{const desc=e.target.value;setDraft(current=>({...current,description:desc,...(!categoryManual&&(current.kind==='expense'||current.kind==='refund')?{category:inferSpendingCategory(desc)}:{})}));}} /></label>
          {(draft.kind==='expense'||draft.kind==='refund') && <label>Category<select value={draft.category ?? 'other'} disabled={busy} onChange={e=>{setCategoryManual(true);setDraft({...draft,category:e.target.value as SpendingCategory});}}>{SPENDING_CATEGORIES.map(cat=><option key={cat} value={cat}>{SPENDING_CATEGORY_LABELS[cat]}</option>)}</select></label>}
          <label>{draft.kind==='transfer'?'From account':'Account'}<select required value={draft.accountId} disabled={busy} onChange={e=>setDraft({...draft,accountId:e.target.value})}><option value="">Choose account</option>{accounts.map(h=><option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>)}</select></label>
          {draft.kind==='transfer' && <label>To account<select required value={draft.toAccountId ?? ''} disabled={busy} onChange={e=>setDraft({...draft,toAccountId:e.target.value})}><option value="">Choose destination</option>{paymentAccounts.filter(h=>h.id!==draft.accountId).map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>}
          <label>Amount (RM)<input type="text" inputMode="decimal" required pattern="[0-9]+(\.[0-9]{1,2})?" value={amount} disabled={busy} onChange={e=>setAmount(e.target.value)} /></label>
          <label>Payment date<input type="date" min={ledger.cutoverDate} max={today} required value={draft.date} disabled={busy} onChange={e=>setDraft({...draft,date:e.target.value})} /></label>
          {draft.kind==='adjustment' && <label>Balance change<select value={decrease?'decrease':'increase'} onChange={e=>setDecrease(e.target.value==='decrease')}><option value="increase">Increase</option><option value="decrease">Decrease</option></select></label>}
          <p className="ledger-form-note">{draft.sourcePurchaseId ? 'Linked to a legacy purchase. Confirm that this payment is not already included in your opening balance.' : draft.kind==='transfer' ? 'This records one transfer with two equal account movements. Total assets do not change.' : draft.kind==='adjustment' ? 'Use adjustments to reconcile a balance or update an investment valuation. Adjustments are excluded from income and expenses.' : 'Record money that has already moved. Future payments belong in Planning.'}</p>
{error&&<p role="alert">{error}</p>}</div></AppDrawer>
      </>}
      {error && <p role="alert" className="ledger-error">{error}</p>}<p role="status" className="ledger-status">{status}</p>
    </section>
    {ledger && <CsvImportDrawer key={csvOpen ? 'csv-open' : 'csv-closed'} open={csvOpen} finance={finance} onClose={() => setCsvOpen(false)} onImport={onChange} onImported={setStatus} />}
    {ledger && <CategoryBudgetsSection ledger={ledger} budgets={finance.categoryBudgets} onSaveBudgets={onChange} />}
    <section className="ledger-panel ledger-legacy" aria-labelledby="ledger-legacy-title">
      <div className="ledger-legacy-body"><div className="lists-page">
        <PurchaseHistory
          title="Purchase history & legacy records"
          titleId="ledger-legacy-title"
          items={items}
          update={update => updateItems(update)}
          linkedPurchaseIds={linked}
          onRecordPayment={ledger ? item => start('expense', item) : undefined}
        />
      </div></div>
    </section>
  </div>;
}

