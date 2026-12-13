import { StorageClient } from '@/src/state/storageClient';
import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import type { FinanceState } from '@/src/types/finance';
import type { WorkflowCommand } from '@/src/types/financeWorkflows';
import { activateLedger, assertReconciled, prepareFinanceWrite, reverseTransaction } from '@/src/utils/transactionLedger';
import { activeWorkflowOperations, addWorkflowMonths, applyFinanceWorkflow, guardLinkedListEdit, installmentSchedule, prepareCommitment } from '@/src/utils/financeWorkflows';
import type { WorkflowData } from '@/src/utils/financeWorkflows';
import { paymentAt } from '@/src/state/lists';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { workflowLinksValid } from '@/src/state/financeWorkflows';

const today='2026-11-04',now=new Date(2026,10,4,12);
const base:FinanceState={...DEFAULT_FINANCE_STATE,holdings:[
{id:'cash',name:'Bank account',balance:10000,annualRatePercent:3,isEpf:false,fixedDepositTenureMonths:null},
{id:'fd',name:'Existing FD',balance:1000,annualRatePercent:4,isEpf:false,fixedDepositTenureMonths:6,placementDate:'2026-01-01'},
{id:'stock',name:'Shares',balance:2000,annualRatePercent:0,isEpf:false,isStock:true,fixedDepositTenureMonths:null}],subscriptions:[{id:'sub',name:'Membership',amount:100,billingCycle:'monthly',category:'other',isActive:true,renewalDate:'2026-11-30'}]};
const initial=():WorkflowData=>({finance:activateLedger(structuredClone(base),'2026-11-01',now),lists:[{id:'shop',kind:'purchase',name:'Headphones',price:1000.01,done:false}]});
const command=(changes:Partial<WorkflowCommand>={}):WorkflowCommand=>({id:'buy',kind:'shopping',sourceId:'shop',date:today,accountId:'cash',amountCents:100001,mode:'cash',...changes});
const apply=(data:WorkflowData,c:WorkflowCommand)=>applyFinanceWorkflow(data,c,today,now);
const undo=(data:WorkflowData,id:string)=>apply(data,command({id:'undo-'+id,kind:'undo',sourceId:id}));

describe('linked shopping and exact installment schedules',()=>{
 it('updates shopping, history-visible fields and cash once; a grouped undo preserves unrelated edits',()=>{
  const before=initial();const result=apply(before,command());expect(before.lists[0].done).toBe(false);expect(result.lists[0]).toMatchObject({done:true,paymentStatus:'paid',purchasedOn:today});expect(result.finance.holdings[0].balance).toBe(8999.99);expect(apply(result,command())).toBe(result);assertReconciled(result.finance);
  expect(()=>apply(result,command({id:'other'}))).toThrow();expect(()=>reverseTransaction(result.finance,result.finance.ledger!.entries[0].id,today,'bad',now)).toThrow(/linked/);
  result.lists=result.lists.map(i=>({...i,name:'Renamed headphones'}));const reversed=undo(result,'buy');expect(reversed.finance.holdings[0].balance).toBe(10000);expect(reversed.lists[0]).toMatchObject({done:false,name:'Renamed headphones'});expect(undo(reversed,'buy')).toBe(reversed);
 });
 it('preserves record-only and free-purchase completion without cash mutations',()=>{
  const only=apply(initial(),command({mode:'record_only'}));expect(only.finance.ledger!.entries).toHaveLength(0);expect(only.lists[0].done).toBe(true);expect(undo(only,'buy').lists[0].done).toBe(false);
  expect(apply(initial(),command({amountCents:0})).finance.holdings[0].balance).toBe(10000);
 });
 it('creates one linked plan and deducts only the down payment; future payments remain scheduled',()=>{
  const result=apply(initial(),command({mode:'installment',downPaymentCents:10001,count:3,firstDate:today}));const plan=result.lists.find(i=>i.kind==='commitment')!;
  expect(result.finance.holdings[0].balance).toBe(9899.99);expect(plan.scheduledPayments!.map(p=>p.amountCents)).toEqual([30000,30000,30000]);expect(plan.linkedPurchaseId).toBe('shop');expect(result.lists[0].paymentStatus).toBe('paying');
  const partial=apply(result,command({id:'part',kind:'installment',sourceId:plan.id,occurrence:plan.scheduledPayments![0].id,amountCents:10000}));expect(partial.finance.holdings[0].balance).toBe(9799.99);expect(paymentAt(partial.lists[1],0,new Date(2026,10,4))).toBe(200);
  const paid=apply(partial,command({id:'rest',kind:'installment',sourceId:plan.id,occurrence:plan.scheduledPayments![0].id,amountCents:20000}));expect(paymentAt(paid.lists[1],0,new Date(2026,10,4))).toBe(0);expect(()=>apply(paid,command({id:'over',kind:'installment',sourceId:plan.id,occurrence:plan.scheduledPayments![0].id,amountCents:1}))).toThrow();
  expect(()=>undo(paid,'buy')).toThrow(/newer/);expect(undo(paid,'rest').lists[1].paidPayments![plan.scheduledPayments![0].id]).toBe(10000);
 });
 it('allocates rounding only to the last installment and clamps dates without month-end drift',()=>{
  const schedule=installmentSchedule(10000,3,'2028-01-31','plan');expect(schedule.map(p=>p.amountCents)).toEqual([3333,3333,3334]);expect(schedule.map(p=>p.date)).toEqual(['2028-01-31','2028-02-29','2028-03-31']);expect(addWorkflowMonths('2028-02-29',1,31)).toBe('2028-03-31');
 });
 it('settles a legacy plan, closes a fully paid purchase, cancels future payments without refunding and can undo',()=>{
  const data=apply(initial(),command({mode:'installment',downPaymentCents:1,count:2,firstDate:today}));let current=data;const plan=data.lists[1];
  for(const due of plan.scheduledPayments!)current=apply(current,command({id:due.id,kind:'installment',sourceId:plan.id,occurrence:due.id,amountCents:due.amountCents}));expect(current.lists[1].done).toBe(true);expect(current.lists[0].paymentStatus).toBe('paid');expect(current.finance.holdings[0].balance).toBe(8999.99);
  const cancelled=apply(data,command({id:'cancel',kind:'cancel_plan',sourceId:plan.id}));expect(cancelled.lists[1].done).toBe(true);expect(cancelled.finance.holdings[0].balance).toBe(data.finance.holdings[0].balance);expect(undo(cancelled,'cancel').lists[1].done).toBe(false);
  const legacy=initial();legacy.lists.push({id:'old',kind:'commitment',name:'Old plan',price:100/3,totalPrice:100,months:3,startMonth:'2026-11',done:false});const schedule=prepareCommitment(legacy.lists[1]);expect(schedule.scheduledPayments!.map(p=>p.amountCents)).toEqual([3333,3333,3334]);
  const paid=apply(legacy,command({id:'oldpayment',kind:'installment',sourceId:'old',occurrence:'old:1',amountCents:3333}));expect(undo(paid,'oldpayment').lists[1].scheduledPayments).toBeUndefined();
 });
});
describe('subscriptions, fixed deposits and investment workflows',()=>{
 it('supports partial subscription cycles, advances once and restores the original date on undo',()=>{
  const first=apply(initial(),command({id:'subpart',kind:'subscription',sourceId:'sub',occurrence:'2026-11-30',amountCents:4000}));expect(first.finance.subscriptions[0].renewalDate).toBe('2026-11-30');
  const full=apply(first,command({id:'subrest',kind:'subscription',sourceId:'sub',occurrence:'2026-11-30',amountCents:6000}));expect(full.finance.subscriptions[0].renewalDate).toBe('2026-12-30');expect(full.finance.holdings[0].balance).toBe(9900);expect(()=>apply(full,command({id:'duplicate',kind:'subscription',sourceId:'sub',occurrence:'2026-11-30',amountCents:10000}))).toThrow();expect(undo(full,'subrest').finance.subscriptions[0].renewalDate).toBe('2026-11-30');
  const changed={...first.finance,subscriptions:first.finance.subscriptions.map(s=>({...s,amount:200}))};expect(()=>prepareFinanceWrite(first.finance,changed,today,now)).toThrow(/cycle/);
 });
 it('persists a previously undated partial cycle and retains its billing anchor',()=>{
  const data=initial();delete data.finance.subscriptions[0].renewalDate;const next=apply(data,command({id:'partial',kind:'subscription',sourceId:'sub',occurrence:'2026-11-01',amountCents:1000}));expect(next.finance.subscriptions[0].renewalDate).toBe('2026-11-01');expect(normalizeFinanceState(next.finance).subscriptions[0].billingAnchorDay).toBe(1);
 });
 it('places a new FD as a conserved transfer, registers its zero opening and supports an auditable undo',()=>{
  const result=apply(initial(),command({id:'fdplace',kind:'fd_place',sourceId:'',amountCents:200000,assetName:'New deposit',annualRate:4,tenureMonths:6}));expect(result.finance.holdings[0].balance).toBe(8000);expect(result.finance.holdings.at(-1)).toMatchObject({balance:2000,placementDate:today,fixedDepositTenureMonths:6});expect(result.finance.ledger!.entries[0].legs.reduce((s,l)=>s+l.deltaCents,0)).toBe(0);
  const prepared=prepareFinanceWrite(initial().finance,result.finance,today,now);assertReconciled(prepared);const reversed=undo(result,'fdplace');expect(reversed.finance.holdings).toHaveLength(3);expect(reversed.finance.holdings[0].balance).toBe(10000);assertReconciled(reversed.finance);
 });
 it('matures an FD once, separates actual interest and refuses premature maturity',()=>{
  const result=apply(initial(),command({id:'mature',kind:'fd_mature',sourceId:'fd',amountCents:4000}));expect(result.finance.holdings[0].balance).toBe(11040);expect(result.finance.holdings[1].balance).toBe(0);expect(result.finance.ledger!.entries.map(e=>e.kind)).toEqual(['transfer','income']);expect(undo(result,'mature').finance.holdings).toEqual(base.holdings);
  const early=initial();early.finance.holdings[1].placementDate='2026-11-01';expect(()=>apply(early,command({kind:'fd_mature',sourceId:'fd',amountCents:0}))).toThrow(/maturity/);
 });
 it('records stock cash/value changes without inventing cost-basis gains and reverses safely',()=>{
  const bought=apply(initial(),command({id:'trade',kind:'stock_buy',sourceId:'stock',amountCents:10100,assetValueCents:10000}));expect(bought.finance.holdings.map(h=>h.balance)).toEqual([9899,1000,2100]);expect(undo(bought,'trade').finance.holdings).toEqual(base.holdings);
  const sold=apply(initial(),command({id:'sale',kind:'stock_sell',sourceId:'stock',amountCents:12000,assetValueCents:10000}));expect(sold.finance.holdings.map(h=>h.balance)).toEqual([10120,1000,1900]);
  expect(()=>apply(initial(),command({kind:'stock_sell',sourceId:'stock',amountCents:999999,assetValueCents:300000}))).toThrow();
 });
});
describe('workflow compatibility and invariant protection',()=>{
 it('round trips linked records in backups and rejects corrupted associations or overwritten operation history',()=>{
  const result=apply(initial(),command({mode:'installment',downPaymentCents:1,count:3,firstDate:today}));const backup=createLifeCalcBackup(DEFAULT_COMMUTE_STATE,result.finance);backup['lifecalc.lists']=result.lists;expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).finance.workflows).toEqual(result.finance.workflows);expect(workflowLinksValid(result.finance)).toBe(true);
  const bad=structuredClone(backup);bad['lifecalc.finance'].workflows!.operations[0].entryIds=['missing'];expect(()=>parseLifeCalcBackup(bad)).toThrow();expect(()=>prepareFinanceWrite(result.finance,{...result.finance,workflows:undefined},today,now)).toThrow();
  expect(()=>guardLinkedListEdit(result.lists,result.lists.map(i=>({...i,price:1})),result.finance)).toThrow();expect(activeWorkflowOperations(undo(result,'buy').finance)).toHaveLength(0);
 });
});

it('tracked calculator installments preserve their plan, reconcile partials and stop only when the remaining schedule is paid',()=>{
  const data=initial();data.finance.purchase={...data.finance.purchase,name:'Tracked laptop',price:200,paymentMode:'installment',monthlyPayment:100,downPayment:0,installmentMonths:2,startDate:'2026-11-01',isActiveCommitment:true};
  const first=apply(data,command({id:'trackedfirst',kind:'installment',sourceId:'finance-purchase',occurrence:'2026-12-01',amountCents:5000}));
  expect(first.finance.purchase.ledgerPlanId).toBe('tracked:trackedfirst');expect(first.finance.purchase.isActiveCommitment).toBe(true);expect(first.lists).toEqual(data.lists);
  const rest=apply(first,command({id:'trackedrest',kind:'installment',sourceId:'tracked:trackedfirst',occurrence:'2026-12-01',amountCents:5000}));
  const final=apply(rest,command({id:'trackedfinal',kind:'installment',sourceId:'tracked:trackedfirst',occurrence:'2027-01-01',amountCents:10000}));expect(final.finance.purchase.isActiveCommitment).toBe(false);expect(final.finance.holdings[0].balance).toBe(9800);
  const undone=undo(final,'trackedfinal');expect(undone.finance.purchase.isActiveCommitment).toBe(true);expect(undone.finance.holdings[0].balance).toBe(9900);
});
it('new FD metadata survives normalizing, serializing and undoing across a real reload',()=>{
  const data=initial();const placed=apply(data,command({id:'normalized-fd',kind:'fd_place',sourceId:'',amountCents:100000,assetName:'Deposit after reload',annualRate:4,tenureMonths:6}));
  const reloaded={finance:normalizeFinanceState(JSON.parse(JSON.stringify(placed.finance))),lists:JSON.parse(JSON.stringify(placed.lists))};expect(undo(reloaded,'normalized-fd').finance.holdings[0].balance).toBe(10000);
});

it('journals a linked finance/list change atomically and retries a lost response without a second debit',async()=>{
 localStorage.clear();const data=initial(),next=apply(data,command({mode:'installment',downPaymentCents:10001,count:3,firstDate:today}));
 const saved=new Map([['lifecalc.finance',JSON.stringify(data.finance)],['lifecalc.lists',JSON.stringify(data.lists)]]);for(const [key,value]of saved)localStorage.setItem(key,value);let lose=true;
 const request=async(url:string|URL|Request,init?:RequestInit)=>{
  if(String(url).endsWith('/status'))return new Response(JSON.stringify({initialized:true}));
  const changes=JSON.parse(String(init?.body)).changes as Record<string,{value:string;expected:string}>;
  for(const [key,change]of Object.entries(changes))if(saved.get(key)!==change.expected&&saved.get(key)!==change.value)return new Response('{}',{status:409});
  for(const [key,change]of Object.entries(changes))saved.set(key,change.value);
  if(lose){lose=false;throw new Error('Response lost after commit');}return new Response('{}');
 };
 const client=new StorageClient(localStorage,true,request);expect(await client.write({'lifecalc.finance':JSON.stringify(next.finance),'lifecalc.lists':JSON.stringify(next.lists)})).toBe(false);
 const reloaded=new StorageClient(localStorage,true,request);expect(await reloaded.flush()).toBe(true);expect(JSON.parse(saved.get('lifecalc.finance')!).holdings[0].balance).toBe(9899.99);expect(JSON.parse(saved.get('lifecalc.finance')!).workflows.operations).toHaveLength(1);expect(JSON.parse(saved.get('lifecalc.lists')!)).toHaveLength(2);localStorage.clear();
});

it('settles a cancelled subscription invoice without resuming the subscription',()=>{
 const data=initial();data.finance.subscriptions[0].isActive=false;
 const paid=apply(data,command({id:'cancelled-invoice',kind:'subscription',sourceId:'sub',occurrence:'2026-11-30',amountCents:10000}));expect(paid.finance.subscriptions[0].isActive).toBe(false);expect(paid.finance.subscriptions[0].renewalDate).toBe('2026-12-30');expect(paid.finance.holdings[0].balance).toBe(9900);
});

it('does not silently remove residual funds when undoing a newly created FD',()=>{
 const data=initial();let placed=apply(data,command({id:'residual-fd',kind:'fd_place',sourceId:'',amountCents:100000,assetName:'Deposit',annualRate:4,tenureMonths:6}));
 const finance=prepareFinanceWrite(placed.finance,{...placed.finance,holdings:placed.finance.holdings.map(h=>h.id==='fd:residual-fd'?{...h,balance:1010}:h)},today,now);placed={...placed,finance};expect(()=>undo(placed,'residual-fd')).toThrow(/still has funds/);
});

it('validates workflow kinds and schedule receipts when importing a backup',()=>{
 const data=apply(initial(),command({mode:'installment',downPaymentCents:10001,count:3,firstDate:today}));const backup=createLifeCalcBackup(DEFAULT_COMMUTE_STATE,data.finance);backup['lifecalc.lists']=data.lists;
 const forged=structuredClone(backup);forged['lifecalc.finance'].workflows!.operations[0].kind='cancel_plan';expect(()=>parseLifeCalcBackup(forged)).toThrow();
 const mismatched=structuredClone(backup);const plan=mismatched['lifecalc.lists']![1];plan.paidPayments={[plan.scheduledPayments![0].id]:1};expect(()=>parseLifeCalcBackup(mismatched)).toThrow();
});
