import { isListItem } from '@/src/state/lists';
import type { FinanceWorkflows } from '@/src/types/financeWorkflows';
import type { FinanceState } from '@/src/types/finance';
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=500;
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function isFinanceWorkflows(value:unknown):value is FinanceWorkflows {
  if(!record(value)||value.version!==1||!Array.isArray(value.operations)||!Array.isArray(value.reversedOperationIds))return false;
  const ids=new Set<string>(); const entryIds=new Set<string>();
  for(const op of value.operations){
    if(!record(op)||!str(op.id)||ids.has(op.id)||!['shopping','installment','subscription','fd_place','fd_mature','stock_buy','stock_sell','cancel_plan'].includes(String(op.kind))||!str(op.sourceId)||!date(op.date)||typeof op.createdAt!=='string'||!Number.isFinite(Date.parse(op.createdAt))||typeof op.signature!=='string'||!str(op.description)||!Array.isArray(op.entryIds)||!Array.isArray(op.lists)||!Array.isArray(op.subscriptions)||!Array.isArray(op.holdings)||(op.occurrence!==undefined&&!str(op.occurrence)))return false;
    for(const id of op.entryIds){if(!str(id)||entryIds.has(id))return false;entryIds.add(id);}
    for(const group of [op.lists,op.subscriptions,op.holdings]){
      const patchIds=new Set<string>();
      for(const patch of group){if(!record(patch)||!str(patch.id)||patchIds.has(patch.id)||(patch.before===null&&patch.after===null))return false;patchIds.add(patch.id);for(const v of [patch.before,patch.after])if(v!==null&&(!record(v)||v.id!==patch.id))return false;}
    }
    if(!op.lists.every(p=>[p.before,p.after].every(v=>v===null||isListItem(v))))return false;
    if(!op.subscriptions.every(p=>[p.before,p.after].every(v=>v===null||(record(v)&&typeof v.name==='string'&&typeof v.amount==='number'&&Number.isFinite(v.amount)&&v.amount>=0&&['monthly','annual'].includes(String(v.billingCycle))&&typeof v.isActive==='boolean'))))return false;
    if(!op.holdings.every(p=>[p.before,p.after].every(v=>v===null||(record(v)&&typeof v.name==='string'&&typeof v.balance==='number'&&Number.isFinite(v.balance)&&v.balance>=0&&typeof v.isEpf==='boolean'&&typeof v.annualRatePercent==='number'&&Number.isFinite(v.annualRatePercent)&&v.annualRatePercent>=0&&(v.fixedDepositTenureMonths===null||(Number.isInteger(v.fixedDepositTenureMonths)&&Number(v.fixedDepositTenureMonths)>0))))))return false;
    if(op.purchase!==undefined&&(!record(op.purchase)||![op.purchase.before,op.purchase.after].every(p=>record(p)&&typeof p.name==='string'&&['cash','installment'].includes(String(p.paymentMode))&&typeof p.price==='number'&&Number.isFinite(p.price)&&p.price>=0&&typeof p.monthlyPayment==='number'&&Number.isFinite(p.monthlyPayment)&&p.monthlyPayment>=0&&Number.isInteger(p.installmentMonths)&&Number(p.installmentMonths)>=1)))return false;
    ids.add(op.id);
  }
  return value.reversedOperationIds.every(id=>typeof id==='string'&&ids.has(id))&&new Set(value.reversedOperationIds).size===value.reversedOperationIds.length;
}
export function workflowLinksValid(finance:FinanceState):boolean {
  if(finance.workflows===undefined)return !(finance.ledger?.entries.some(e=>e.workflowId));
  if(!isFinanceWorkflows(finance.workflows)||!finance.ledger)return false;
  const operations=new Map(finance.workflows.operations.map(o=>[o.id,o]));
  const entries=new Map(finance.ledger.entries.map(e=>[e.id,e]));
  for(const op of operations.values()){
    for(const id of op.entryIds)if(entries.get(id)?.workflowId!==op.id||entries.get(id)?.kind==='reversal'||entries.get(id)?.date!==op.date)return false;
    const kinds=op.entryIds.map(id=>entries.get(id)!.kind);
    if(op.kind==='cancel_plan'&&kinds.length!==0)return false;
    if(op.kind==='shopping'&&(kinds.length>1||kinds.some(k=>k!=='expense')))return false;
    if(['installment','subscription'].includes(op.kind)&&(kinds.length!==1||kinds[0]!=='expense'))return false;
    if(op.kind==='fd_place'&&(kinds.length!==1||kinds[0]!=='transfer'))return false;
    if(op.kind==='fd_mature'&&(kinds.length<1||kinds.length>2||kinds[0]!=='transfer'||(kinds.length===2&&kinds[1]!=='income')))return false;
    if(['stock_buy','stock_sell'].includes(op.kind)&&(kinds.length!==1||kinds[0]!=='investment'))return false;
  }
  for(const entry of entries.values())if(entry.kind==='reversal'&&entries.get(entry.reversesId!)?.workflowId!==entry.workflowId)return false;
  for(const entry of entries.values())if(entry.workflowId){const op=operations.get(entry.workflowId);if(!op||(entry.kind!=='reversal'&&!op.entryIds.includes(entry.id)))return false;}
  for(const op of operations.values()){
    const reversed=finance.workflows.reversedOperationIds.includes(op.id);
    for(const id of op.entryIds)if(finance.ledger.entries.some(e=>e.reversesId===id)!==reversed)return false;
  }
  return true;
}
export function workflowSourceLinksValid(finance:FinanceState,lists:import('@/src/state/lists').ListItem[]):boolean {
  const active=isFinanceWorkflows(finance.workflows)?finance.workflows.operations.filter(o=>!finance.workflows!.reversedOperationIds.includes(o.id)):[];
  for(const plan of lists){
    const receipts=active.filter(o=>o.kind==='installment'&&o.sourceId===plan.id);
    if(receipts.length&&!plan.scheduledPayments)return false;
    if(!plan.scheduledPayments)continue;
    if(plan.totalPrice!==undefined&&Math.round(plan.totalPrice*100)!==plan.scheduledPayments.reduce((n,p)=>n+p.amountCents,0))return false;
    for(const due of plan.scheduledPayments){const paid=receipts.filter(o=>o.occurrence===due.id).reduce((sum,o)=>sum+o.entryIds.reduce((n,id)=>{const e=finance.ledger?.entries.find(e=>e.id===id);return n-(e?.kind==='expense'?e.legs[0].deltaCents:0);},0),0);if((plan.paidPayments?.[due.id]??0)!==paid)return false;}
  }
  return true;
}
