import { AppDrawer } from '@/src/components/common/AppDrawer';
import { workflowLinksValid } from '@/src/state/financeWorkflows';
import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { FinanceWorkflowContext, useFinanceWorkflow, WorkflowButton } from './FinanceWorkflowContext';
import type { WorkflowRequest } from './FinanceWorkflowContext';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';
import type { WorkflowCommand } from '@/src/types/financeWorkflows';
import type { WorkflowData } from '@/src/utils/financeWorkflows';
import { activeWorkflowOperations, addWorkflowMonths, applyFinanceWorkflow, prepareCommitment, trackedCommitmentPlan, workflowPaid } from '@/src/utils/financeWorkflows';
import { commitFinanceWorkflow } from '@/src/state/commitFinanceWorkflow';
import { isFinanceLedger, moneyToCents, transactionAccount } from '@/src/utils/transactionLedger';
import { formatCurrency, getLocalDateIso } from '@/src/utils/formatters';
import { calculateFixedDepositMaturityValue } from '@/src/utils/yieldCalculator';
import './finance-workflows.css';

const titles:Record<WorkflowCommand['kind'],string>={shopping:'Complete purchase',installment:'Record installment payment',subscription:'Record subscription payment',fd_place:'Place fixed deposit',fd_mature:'Receive FD maturity',stock_buy:'Buy investment',stock_sell:'Sell investment',cancel_plan:'Cancel future installments',undo:'Undo linked operation'};
const moneyInput=(s:string)=>{if(!/^\d+(\.\d{1,2})?$/.test(s))throw new Error('Use an amount with up to two decimal places.');return moneyToCents(Number(s));};
export function FinanceWorkflowProvider({children}: {children:ReactNode}){
  const [finance]=useLocalStorage('lifecalc.finance',DEFAULT_FINANCE_STATE,normalizeFinanceState);
  const [lists]=useLocalStorage(LISTS_KEY,EMPTY_LISTS,normalizeLists);
  const [request,setRequest]=useState<(WorkflowRequest&{id:string})|null>(null);
  const [status,setStatus]=useState('');const trigger=useRef<HTMLElement|null>(null);
  const enabled=isFinanceLedger(finance.ledger)&&workflowLinksValid(finance);
  const purchaseOperations=Object.fromEntries(activeWorkflowOperations(finance).filter(o=>o.kind==='shopping').map(o=>[o.sourceId,o.id]));
  const purchasePlans=Object.fromEntries(lists.filter(i=>i.kind==='commitment'&&!i.done&&i.linkedPurchaseId).map(i=>[i.linkedPurchaseId!,i.id]));
  const open=(next:WorkflowRequest)=>{trigger.current=document.activeElement as HTMLElement;setRequest({...next,id:crypto.randomUUID()});setStatus('');};
  const close=()=>{setRequest(null);requestAnimationFrame(()=>{if(trigger.current?.isConnected)trigger.current.focus({preventScroll:true});else document.querySelector<HTMLButtonElement>('.finance-add-new, .app-toolbar button')?.focus({preventScroll:true});});};
  return <FinanceWorkflowContext.Provider value={{open,enabled,purchaseOperations,purchasePlans}}>{children}{status&&<p className="workflow-global-status" role="status">{status}<button type="button" onClick={()=>setStatus('')} aria-label="Dismiss workflow status">Close</button></p>}{request&&<WorkflowDialog key={request.id} request={request} data={{finance,lists}} onClose={close} onSaved={saved=>{setStatus(saved?'Linked operation saved. Records and balances updated together.':'Linked operation is pending save. Keep this browser open; check the storage notice.');close();}} />}</FinanceWorkflowContext.Provider>;
}
function WorkflowDialog({request,data,onClose,onSaved}:{request:WorkflowRequest&{id:string};data:WorkflowData;onClose:()=>void;onSaved:(saved:boolean)=>void}){
  const {finance,lists}=data;const today=getLocalDateIso();
  const kind=request.kind;const cash=finance.holdings.filter(transactionAccount);
  const tracked=trackedCommitmentPlan(finance,today);
  const availablePlans=[...lists.filter(i=>i.kind==='commitment'&&!i.done),...(tracked?[tracked]:[])];
  const sourceOptions=kind==='shopping'?lists.filter(i=>i.kind==='purchase'&&!i.done):['installment','cancel_plan'].includes(kind)?(kind==='installment'?availablePlans:lists.filter(i=>i.kind==='commitment'&&!i.done)):kind==='subscription'?finance.subscriptions:kind==='undo'?activeWorkflowOperations(finance):finance.holdings.filter(h=>kind==='fd_mature'?h.fixedDepositTenureMonths!==null&&!h.isEpf&&!h.isStock&&h.balance>0:kind==='fd_place'?h.fixedDepositTenureMonths!==null&&!h.isEpf&&!h.isStock&&h.balance===0:h.isStock);
  const [sourceId,setSource]=useState(request.sourceId??(kind==='fd_place'?'':sourceOptions[0]?.id??''));
  const initialItem=lists.find(i=>i.id===(request.sourceId??sourceOptions[0]?.id));const initialSub=finance.subscriptions.find(s=>s.id===(request.sourceId??sourceOptions[0]?.id));const initialAsset=finance.holdings.find(h=>h.id===(request.sourceId??sourceOptions[0]?.id));
  const [accountId,setAccount]=useState(cash[0]?.id??'');
  const [date,setDate]=useState(today);const [mode,setMode]=useState<'cash'|'installment'|'record_only'>('cash');
  const [amount,setAmount]=useState(kind==='shopping'?String(initialItem?.price??''):kind==='subscription'?'':kind==='fd_mature'?String(initialAsset?Math.max(0,Math.round((calculateFixedDepositMaturityValue(initialAsset)-initialAsset.balance)*100)/100):0):'');
  const [down,setDown]=useState('0');const [count,setCount]=useState('12');const [first,setFirst]=useState(addWorkflowMonths(today,1));
  const [occurrence,setOccurrence]=useState(initialSub?.renewalDate??today);
  const [assetName,setAssetName]=useState('');const [assetValue,setAssetValue]=useState('');const [rate,setRate]=useState('0');const [tenure,setTenure]=useState('12');
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const source=lists.find(i=>i.id===sourceId)??(tracked?.id===sourceId?tracked:undefined),sub=finance.subscriptions.find(s=>s.id===sourceId);
  let schedule:ReturnType<typeof prepareCommitment>['scheduledPayments'];
  try{if(kind==='installment'&&source)schedule=prepareCommitment(source).scheduledPayments;}catch{/* Validation is shown in the review. */}
  const outstanding=schedule?.filter(p=>p.amountCents>(source?.paidPayments?.[p.id]??0))??[];
  const selectedDue=outstanding.find(p=>p.id===occurrence)??outstanding[0];
  const cycle=sub?.renewalDate??occurrence;
  const defaultPayment=kind==='installment'?(selectedDue?selectedDue.amountCents-(source?.paidPayments?.[selectedDue.id]??0):0):kind==='subscription'&&sub?moneyToCents(sub.amount)-workflowPaid(finance,'subscription',sourceId,cycle):0;
  const amountText=(kind==='installment'||kind==='subscription')&&amount===''?String(defaultPayment/100):amount;
  const review=(()=>{
    try{
      const command:WorkflowCommand={id:request.id,kind,sourceId,accountId,date,amountCents:['undo','cancel_plan'].includes(kind)?0:moneyInput(amountText),...(kind==='shopping'?{mode,downPaymentCents:moneyInput(down),count:Number(count),firstDate:first}:{}),...(kind==='installment'?{occurrence:selectedDue?.id}:{}),...(kind==='subscription'?{occurrence:cycle}:{}),...(kind==='fd_place'?{assetId:sourceId||undefined,assetName,annualRate:Number(rate),tenureMonths:Number(tenure)}:{}),...(['stock_buy','stock_sell'].includes(kind)?{assetValueCents:moneyInput(assetValue)}:{})};
      return {command,result:applyFinanceWorkflow(data,command,today)};
    }catch(e){return {error:e instanceof Error?e.message:'Review the operation details.'};}
  })();
  const changeSource=(id:string)=>{setSource(id);setError('');const item=lists.find(i=>i.id===id),subscription=finance.subscriptions.find(s=>s.id===id),asset=finance.holdings.find(h=>h.id===id);setAmount(kind==='shopping'?String(item?.price??''):kind==='fd_mature'?String(asset?Math.max(0,Math.round((calculateFixedDepositMaturityValue(asset)-asset.balance)*100)/100):0):'');setOccurrence(subscription?.renewalDate??today);};
  async function confirm(e:FormEvent){e.preventDefault();if(!review.command||!review.result||busy)return;setBusy(true);setError('');try{onSaved(await commitFinanceWorkflow(review.command,data));}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
  const asset=finance.holdings.find(h=>h.id===sourceId);
  const balanceChanges=review.result?[...new Set([...finance.holdings,...review.result.finance.holdings].map(h=>h.id))].map(id=>({before:finance.holdings.find(h=>h.id===id),after:review.result!.finance.holdings.find(h=>h.id===id)})).filter(p=>(p.before?.balance??0)!==(p.after?.balance??0)):[];
  const changedLists=review.result?[...new Set([...lists,...review.result.lists].map(i=>i.id))].map(id=>({before:lists.find(i=>i.id===id),after:review.result!.lists.find(i=>i.id===id)})).filter(p=>JSON.stringify(p.before)!==JSON.stringify(p.after)):[];
  return <AppDrawer open title={titles[kind]} onClose={onClose} onSubmit={confirm} busy={busy} className="finance-page" footer={<><button type="button" className="ui-button ui-secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="ui-button ui-primary" disabled={busy||!review.result}>{busy?'Saving…':'Confirm linked changes'}</button></>}><div className="ui-fields">
      <label>{kind==='undo'?'Operation':kind==='subscription'?'Subscription':kind==='shopping'?'Shopping item':kind==='installment'||kind==='cancel_plan'?'Installment plan':'Investment account'}<select value={sourceId} disabled={busy} onChange={e=>changeSource(e.target.value)}>{kind==='fd_place'&&<option value="">Create new fixed deposit</option>}{!sourceOptions.length&&kind!=='fd_place'&&<option value="">No eligible records</option>}{sourceOptions.map(s=><option key={s.id} value={s.id}>{'description'in s?s.description:s.name}</option>)}</select></label>
      {kind==='shopping'&&<label>Payment method<select value={mode} disabled={busy} onChange={e=>setMode(e.target.value as typeof mode)}><option value="cash">Pay in full now</option><option value="installment">Installments</option><option value="record_only">Record only · no balance change</option></select></label>}
      {!['undo','cancel_plan'].includes(kind)&&!(kind==='shopping'&&mode==='record_only')&&<label>{['fd_mature','stock_sell'].includes(kind)?'Receive into account':'Pay from account'}<select value={accountId} disabled={busy} onChange={e=>setAccount(e.target.value)}><option value="">Choose cash account</option>{cash.map(h=><option key={h.id} value={h.id}>{h.name} · {formatCurrency(h.balance)}</option>)}</select></label>}
      <label>{kind==='undo'?'Undo date':'Confirmed date'}<input type="date" min={finance.ledger?.cutoverDate} max={today} value={date} required disabled={busy} onChange={e=>setDate(e.target.value)} /></label>
      {!['undo','cancel_plan'].includes(kind)&&<label>{kind==='fd_mature'?'Actual interest credited (RM)':kind==='shopping'?'Confirmed total price (RM)':kind==='stock_sell'?'Net cash proceeds (RM)':kind==='stock_buy'?'Cash cost including fees (RM)':'Payment amount (RM)'}<input type="text" inputMode="decimal" value={amountText} required disabled={busy} onChange={e=>setAmount(e.target.value)} /></label>}
      {kind==='shopping'&&mode==='installment'&&<><label>Down payment now (RM)<input type="text" inputMode="decimal" value={down} disabled={busy} onChange={e=>setDown(e.target.value)} /></label><label>Number of installments<input type="number" min="1" max="600" value={count} disabled={busy} onChange={e=>setCount(e.target.value)} /></label><label>First installment due<input type="date" min={date} value={first} disabled={busy} onChange={e=>setFirst(e.target.value)} /></label></>}
      {kind==='installment'&&<label>Scheduled installment<select value={selectedDue?.id??''} disabled={busy} onChange={e=>{setOccurrence(e.target.value);setAmount('');}}>{outstanding.length===0&&<option value="">No remaining installments</option>}{outstanding.map(p=><option key={p.id} value={p.id}>{p.date} · Remaining {formatCurrency((p.amountCents-(source?.paidPayments?.[p.id]??0))/100)}</option>)}</select></label>}
      {kind==='subscription'&&<><label>Billing cycle due date<input type="date" value={cycle} disabled={busy||!!sub?.renewalDate} onChange={e=>{setOccurrence(e.target.value);setAmount('');}} /></label><p className="workflow-note">Outstanding this cycle: {formatCurrency(defaultPayment/100)}. Partial payments keep the due date; full payment advances it once. Paused subscriptions stay paused after a payment.</p></>}
      {kind==='fd_place'&&<>{!sourceId&&<label>New FD account name<input value={assetName} maxLength={200} disabled={busy} onChange={e=>setAssetName(e.target.value)} /></label>}<label>Annual rate (%)<input type="number" min="0" max="100" step="0.01" value={rate} disabled={busy} onChange={e=>setRate(e.target.value)} /></label><label>Tenure (months)<input type="number" min="1" max="120" value={tenure} disabled={busy} onChange={e=>setTenure(e.target.value)} /></label></>}
      {kind==='fd_mature'&&<p className="workflow-note">Principal {formatCurrency(asset?.balance??0)} moves to cash. Interest is an estimate until you confirm the amount actually credited. No automatic renewal.</p>}
      {['stock_buy','stock_sell'].includes(kind)&&<><label>{kind==='stock_buy'?'Tracked value added (RM)':'Tracked value released (RM)'}<input type="text" inputMode="decimal" value={assetValue} disabled={busy} onChange={e=>setAssetValue(e.target.value)} /></label><p className="workflow-note">Value-based account movement. Confirm both cash and tracked value; for per-ticker share lots, dividends and realized P/L, use the Stocks page.</p></>}
      {kind==='cancel_plan'&&<p className="workflow-note">Cancels only the future schedule. It does not refund payments or prove that a debt is settled.</p>}
      <section className="workflow-review" aria-label="Operation review"><h3>Review linked changes</h3>{review.error?<p>{review.error}</p>:<><ul>{balanceChanges.map(({before,after})=><li key={(after??before)!.id}><span>{(after??before)!.name}{!after?' · removed from holdings':''}</span><strong>{formatCurrency(before?.balance??0)} → {formatCurrency(after?.balance??0)}</strong></li>)}</ul><p>{kind==='undo'?'The linked records and all grouped ledger movements will be reversed together.':`${review.result!.finance.ledger!.entries.length-finance.ledger!.entries.length} confirmed ledger entries. Shopping, payment progress and renewal dates update in the same save.`}</p>{kind==='shopping'&&mode==='installment'&&<p>Remaining price is split into {count} installments; the final payment includes any rounding remainder. Only the down payment is deducted now.</p>}<details><summary>See record and schedule changes</summary><ul>{changedLists.map(({before,after})=>{const i=(after??before)!;return <li key={i.id}><span>{i.name} · {i.kind} · {!after?'Removed from current records':i.done?'Closed / bought':'Open'}</span>{after?.scheduledPayments&&<><span>{after.scheduledPayments.length} scheduled payments · {formatCurrency(i.totalPrice??0)} total</span><span>First: {after.scheduledPayments[0]?.date} · {formatCurrency((after.scheduledPayments[0]?.amountCents??0)/100)} · Final: {after.scheduledPayments.at(-1)?.date} · {formatCurrency((after.scheduledPayments.at(-1)?.amountCents??0)/100)}</span></>}</li>;})}{review.result!.finance.subscriptions.filter(s=>JSON.stringify(s)!==JSON.stringify(finance.subscriptions.find(old=>old.id===s.id))).map(s=><li key={s.id}>{s.name} · Next due {s.renewalDate}</li>)}</ul></details></>}</section>
      <p className="workflow-note">Only confirm money that actually moved. Cancel leaves all balances and records unchanged.</p>
      {error&&<p role="alert">{error}</p>}
</div></AppDrawer>;
}

export function FinanceWorkflowHub(){
  const workflow=useFinanceWorkflow();const [finance]=useLocalStorage('lifecalc.finance',DEFAULT_FINANCE_STATE,normalizeFinanceState);const [lists]=useLocalStorage(LISTS_KEY,EMPTY_LISTS,normalizeLists);
  if(!workflow?.enabled)return <section className="ledger-panel"><h2>Linked financial workflows</h2><p>Enable transactions in Activity to connect purchases, payments and investment movements.</p><a href="/finance/activity">Open Activity</a></section>;
  const tracked=trackedCommitmentPlan(finance,getLocalDateIso());
  const plans=[...lists.filter(i=>i.kind==='commitment'&&!i.done),...(tracked?[tracked]:[])],subs=finance.subscriptions;
  return <section className="ledger-panel workflow-hub"><p>Review a payment, cancel a future schedule or undo a linked operation. Nothing is paid automatically.</p><div className="ledger-actions">{(['shopping','installment','subscription','fd_place','fd_mature','stock_buy','stock_sell'] as const).map(kind=><WorkflowButton key={kind} request={{kind}}>{titles[kind]}</WorkflowButton>)}</div><details open><summary>Outstanding installment plans · {plans.length}</summary><ul>{plans.map(plan=><li key={plan.id}><span>{plan.name}<small>{plan.scheduledPayments?formatCurrency(plan.scheduledPayments.reduce((sum,p)=>sum+p.amountCents-(plan.paidPayments?.[p.id]??0),0)/100)+' remaining':'Legacy plan · exact dates and cents are reviewed on first payment'}</small></span><div className="ledger-actions"><WorkflowButton request={{kind:'installment',sourceId:plan.id}}>Record payment</WorkflowButton>{plan.id!==tracked?.id&&<WorkflowButton request={{kind:'cancel_plan',sourceId:plan.id}}>Cancel future payments</WorkflowButton>}</div></li>)}</ul></details><details><summary>Subscriptions · {subs.length}</summary><ul>{subs.map(sub=><li key={sub.id}><span>{sub.name}<small>Due {sub.renewalDate??'Choose date when recording payment'}</small></span><WorkflowButton request={{kind:'subscription',sourceId:sub.id}}>Record payment</WorkflowButton></li>)}</ul></details><details><summary>Linked operation history · {finance.workflows?.operations.length??0}</summary><ul>{[...(finance.workflows?.operations??[])].reverse().map(op=><li key={op.id}><span>{op.description}<small>{op.date}{finance.workflows!.reversedOperationIds.includes(op.id)?' · Undone':''}</small></span>{!finance.workflows!.reversedOperationIds.includes(op.id)&&<WorkflowButton request={{kind:'undo',sourceId:op.id}}>Undo linked operation</WorkflowButton>}</li>)}</ul></details></section>;
}
