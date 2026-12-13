import { isFinanceWorkflows, workflowSourceLinksValid } from '@/src/state/financeWorkflows';
import type { FinanceState } from '@/src/types/finance';
import type { ListItem } from '@/src/state/lists';
import { isLists } from '@/src/state/lists';
import type { ScheduledPayment, WorkflowCommand, WorkflowOperation, RecordPatch } from '@/src/types/financeWorkflows';
import { appendWorkflowEntries, assertReconciled, isLedgerDate, moneyToCents, transactionAccount } from '@/src/utils/transactionLedger';
import type { LedgerEntry } from '@/src/utils/transactionLedger';
import { getFixedDepositDates, calculatePurchaseCommitment } from '@/src/utils/yieldCalculator';
export interface WorkflowData { finance: FinanceState; lists: ListItem[] }
const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value;
const same=(a:unknown,b:unknown)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const positive=(n:number)=>Number.isSafeInteger(n)&&n>0&&n<=9_000_000_000_000;
export function addWorkflowMonths(date:string,count:number,anchor=Number(date.slice(8))):string {
  const [y,m]=date.split('-').map(Number);const target=new Date(Date.UTC(y,m-1+count,1));
  const day=Math.min(anchor,new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate());
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
export function installmentSchedule(totalCents:number,count:number,firstDate:string,id:string):ScheduledPayment[]{
  if(!positive(totalCents)||!Number.isInteger(count)||count<1||count>600||!isLedgerDate(firstDate)||Math.floor(totalCents/count)<1)throw new Error('Use a positive total, valid first due date and 1–600 payments of at least RM0.01.');
  const regular=Math.floor(totalCents/count);
  return Array.from({length:count},(_,i)=>({id:`${id}:${i+1}`,date:addWorkflowMonths(firstDate,i),amountCents:i===count-1?totalCents-regular*(count-1):regular}));
}
function patches<T extends {id:string}>(before:T[],after:T[]):RecordPatch<T>[]{
  return [...new Set([...before,...after].map(v=>v.id))].flatMap(id=>{const a=before.find(v=>v.id===id)??null,b=after.find(v=>v.id===id)??null;return same(a,b)?[]:[{id,before:a,after:b}];});
}
function undoPatches<T extends {id:string}>(current:T[],changes:RecordPatch<T>[],ignoreBalance=false):T[]{
  let result=[...current];
  for(const patch of changes){
    const item=result.find(v=>v.id===patch.id);
    if(patch.before===null){
      if(!item||!patch.after)throw new Error('A linked record was removed. Restore it before undoing this operation.');
      if(ignoreBalance && (item as unknown as {balance:number}).balance!==0)throw new Error('The new investment account still has funds after reversal. Reconcile those funds before undoing its creation.');
      const shape=(v:T)=>Object.fromEntries(Object.entries(v).filter(([k])=>!ignoreBalance||k!=='balance'));
      if(!same(shape(item),shape(patch.after)))throw new Error('A created record was edited. Undo its edits before removing this linked operation.');
      result=result.filter(v=>v.id!==patch.id);continue;
    }
    if(!item||!patch.after)throw new Error('A linked record was removed. Restore it before undoing this operation.');
    const old=patch.before as unknown as Record<string,unknown>,after=patch.after as unknown as Record<string,unknown>;
    const changed=[...new Set([...Object.keys(old),...Object.keys(after)])].filter(k=>(!ignoreBalance||k!=='balance')&&!same(old[k],after[k]));
    const restored={...item} as unknown as Record<string,unknown>;
    for(const key of changed){if(!same(restored[key],after[key]))throw new Error('A linked field changed after this operation. Restore that field before undoing.');if(old[key]===undefined)delete restored[key];else restored[key]=old[key];}
    result=result.map(v=>v.id===patch.id?restored as unknown as T:v);
  }
  return result;
}
export function activeWorkflowOperations(finance:FinanceState){return isFinanceWorkflows(finance.workflows)?finance.workflows.operations.filter(o=>!finance.workflows!.reversedOperationIds.includes(o.id)):[];}
export function workflowPaid(finance:FinanceState,kind:'installment'|'subscription',sourceId:string,occurrence:string):number{
  return activeWorkflowOperations(finance).filter(o=>o.kind===kind&&o.sourceId===sourceId&&o.occurrence===occurrence).reduce((sum,o)=>sum+o.entryIds.reduce((n,id)=>n-(finance.ledger?.entries.find(e=>e.id===id)?.legs[0].deltaCents??0),0),0);
}
export function linkedPlan(finance:FinanceState,lists:ListItem[],purchaseId:string){
  return lists.find(p=>p.kind==='commitment'&&p.linkedPurchaseId===purchaseId&&activeWorkflowOperations(finance).some(o=>o.lists.some(patch=>patch.id===p.id)));
}
export function prepareCommitment(item:ListItem):ListItem{
  if(item.kind!=='commitment'||!item.months||!item.startMonth)throw new Error('Choose a saved installment commitment.');
  if(item.scheduledPayments)return item;
  const total=moneyToCents(item.totalPrice??Math.round((item.price??0)*100)*item.months/100);
  return {...item,scheduledPayments:installmentSchedule(total,item.months,item.startMonth+'-01',item.id),paidPayments:{}};
}
export function applyFinanceWorkflow(data:WorkflowData,command:WorkflowCommand,today:string,now=new Date()):WorkflowData{
  assertReconciled(data.finance);
  if(!workflowSourceLinksValid(data.finance,data.lists))throw new Error('Installment receipts do not match the saved schedule. Restore a validated backup before continuing.');
  if(!isLists(data.lists))throw new Error('Shopping records need recovery before a linked change can be saved.');
  const state=data.finance.workflows??{version:1 as const,operations:[],reversedOperationIds:[]};
  if(command.kind==='undo'){
    const original=state.operations.find(o=>o.id===command.sourceId);
    if(!original)throw new Error('Choose a recorded linked operation.');
    if(state.reversedOperationIds.includes(original.id))return data;
    const keys=(op:WorkflowOperation)=>new Set([op.sourceId,...op.lists.map(p=>p.id),...op.subscriptions.map(p=>p.id),...op.holdings.map(p=>p.id)]);
    const affected=keys(original),index=state.operations.indexOf(original);
    if(state.operations.slice(index+1).some(o=>!state.reversedOperationIds.includes(o.id)&&[...keys(o)].some(k=>affected.has(k))))throw new Error('Undo newer linked operations for these records first.');
    if(!isLedgerDate(command.date)||command.date<original.date||command.date>today)throw new Error('Choose an undo date between the operation date and today.');
    const reversals:LedgerEntry[]=original.entryIds.map((id,i)=>{const entry=data.finance.ledger!.entries.find(e=>e.id===id)!;return {id:`${command.id}:reverse:${i}`,kind:'reversal',workflowId:original.id,date:command.date,createdAt:now.toISOString(),description:`Reverse: ${entry.description}`.slice(0,300),reversesId:id,legs:entry.legs.map(l=>({...l,deltaCents:-l.deltaCents}))};});
    let finance=appendWorkflowEntries(data.finance,reversals);
    const lists=undoPatches(data.lists,original.lists);
    if(original.purchase){const restored=undoPatches([{...finance.purchase,id:'tracked-purchase'}],[{id:'tracked-purchase',before:{...original.purchase.before,id:'tracked-purchase'},after:{...original.purchase.after,id:'tracked-purchase'}}])[0];const {id:discard,...purchase}=restored;void discard;finance={...finance,purchase};}
    finance={...finance,subscriptions:undoPatches(finance.subscriptions,original.subscriptions),holdings:undoPatches(finance.holdings,original.holdings,true),workflows:{...state,reversedOperationIds:[...state.reversedOperationIds,original.id]}};
    assertReconciled(finance);if(!workflowSourceLinksValid(finance,lists))throw new Error('The undo would leave inconsistent payment progress.');return {finance,lists};
  }
  const existing=state.operations.find(o=>o.id===command.id);
  if(existing){if(existing.signature!==JSON.stringify(command))throw new Error('This operation ID already exists with different details. Start a new operation.');return data;}
  if(!command.id||command.id.length>100||!isLedgerDate(command.date)||command.date<data.finance.ledger.cutoverDate||command.date>today)throw new Error('Choose a confirmed date between the ledger opening date and today.');
  let finance:FinanceState={...data.finance,holdings:[...data.finance.holdings],subscriptions:[...data.finance.subscriptions]};
  let lists=[...data.lists];const entries:LedgerEntry[]=[];let description='';let operationSourceId=command.sourceId;let purchasePatch:WorkflowOperation['purchase'];
  const bank=()=>{const account=finance.holdings.find(h=>h.id===command.accountId);if(!account||!transactionAccount(account))throw new Error('Choose a flexible cash account or e-wallet.');return account;};
  const add=(kind:LedgerEntry['kind'],text:string,legs:LedgerEntry['legs'])=>{entries.push({id:`${command.id}:${entries.length}`,kind,date:command.date,description:text.slice(0,300),createdAt:now.toISOString(),workflowId:command.id,legs});};
  const expense=(amount:number,text:string)=>{if(!positive(amount))throw new Error('Payment must be a positive MYR amount.');add('expense',text,[{accountId:bank().id,deltaCents:-amount}]);};
  if(command.kind==='shopping'){
    const item=lists.find(i=>i.id===command.sourceId);
    if(!item||item.kind!=='purchase'||item.done||activeWorkflowOperations(finance).some(o=>o.kind==='shopping'&&o.sourceId===item.id))throw new Error('Choose an unpurchased shopping item without an active linked purchase.');
    if(!Number.isSafeInteger(command.amountCents)||command.amountCents<0||command.amountCents>99999999999)throw new Error('Enter the confirmed purchase price, up to RM999,999,999.99.');
    description=`Purchase: ${item.name}`;
    let paymentStatus:'paid'|'paying'|undefined;
    if(command.mode==='cash'){if(command.amountCents)expense(command.amountCents,description);paymentStatus='paid';}
    else if(command.mode==='installment'){
      const down=command.downPaymentCents??0;if(!Number.isSafeInteger(down)||down<0||down>=command.amountCents)throw new Error('Down payment must be smaller than the total price.');
      const id=`plan:${command.id}`,schedule=installmentSchedule(command.amountCents-down,command.count??0,command.firstDate??'',id);
      if(schedule[0].date<command.date)throw new Error('The first installment cannot be due before the purchase date.');
      if(down)expense(down,`${description} · down payment`);
      lists=[...lists,{id,kind:'commitment',name:item.name,price:schedule[0].amountCents/100,totalPrice:(command.amountCents-down)/100,done:false,startMonth:schedule[0].date.slice(0,7),months:schedule.length,linkedPurchaseId:item.id,scheduledPayments:schedule,paidPayments:{}}];paymentStatus='paying';
    }else if(command.mode!=='record_only')throw new Error('Choose cash, installments or record only.');
    lists=lists.map(i=>i.id===item.id?{...i,price:command.amountCents/100,done:true,purchasedOn:command.date,paymentStatus}:i);
  }else if(command.kind==='installment'){
    const tracked=trackedCommitmentPlan(finance,command.date);
    const isTracked=tracked?.id===command.sourceId;
    const saved=isTracked?tracked:lists.find(i=>i.id===command.sourceId);if(!saved||saved.done)throw new Error('This installment plan is closed or missing.');
    const plan=prepareCommitment(saved),due=plan.scheduledPayments!.find(p=>p.id===command.occurrence);
    if(!due)throw new Error('Choose a scheduled installment.');
    const trackedId=finance.purchase.ledgerPlanId??`tracked:${command.id}`;
    const paid=plan.paidPayments?.[due.id]??0;
    if(paid!==workflowPaid(finance,'installment',isTracked?trackedId:plan.id,due.id))throw new Error('This payment schedule changed outside the linked workflow. Restore its recorded payment totals first.');
    if(!positive(command.amountCents)||command.amountCents>due.amountCents-paid)throw new Error('Payment exceeds the remaining amount for this installment.');
    description=`Installment: ${plan.name} · ${due.date}`;expense(command.amountCents,description);
    const paidPayments={...plan.paidPayments,[due.id]:paid+command.amountCents};
    const done=plan.scheduledPayments!.every(p=>(paidPayments[p.id]??0)>=p.amountCents);
    if(isTracked){const after={...finance.purchase,ledgerPlanId:trackedId,isActiveCommitment:!done};purchasePatch={before:finance.purchase,after};finance={...finance,purchase:after};operationSourceId=trackedId;}
    else lists=lists.map(i=>i.id===plan.id?{...plan,paidPayments,done}:i);
    if(plan.linkedPurchaseId)lists=lists.map(i=>i.id===plan.linkedPurchaseId?{...i,paymentStatus:done?'paid':'paying'}:i);
  }else if(command.kind==='subscription'){
    const sub=finance.subscriptions.find(s=>s.id===command.sourceId);if(!sub)throw new Error('Choose a saved subscription.');
    const due=sub.renewalDate||command.occurrence;
    if(!isLedgerDate(due)||command.occurrence!==due)throw new Error('The billing cycle changed. Review its current due date.');
    const total=moneyToCents(sub.amount),paid=workflowPaid(finance,'subscription',sub.id,due);
    if(!positive(command.amountCents)||command.amountCents>total-paid)throw new Error('Payment exceeds the outstanding amount for this billing cycle.');
    description=`Subscription: ${sub.name} · ${due}`;expense(command.amountCents,description);
    const anchor=sub.billingAnchorDay??Number(due.slice(8));
    finance={...finance,subscriptions:finance.subscriptions.map(s=>s.id===sub.id?{...s,renewalDate:paid+command.amountCents===total?addWorkflowMonths(due,sub.billingCycle==='annual'?12:1,anchor):due,billingAnchorDay:anchor}:s)};
  }else if(command.kind==='cancel_plan'){
    const plan=lists.find(i=>i.id===command.sourceId);if(!plan||plan.kind!=='commitment'||plan.done)throw new Error('Choose an open installment plan.');
    description=`Cancel future schedule: ${plan.name}`;lists=lists.map(i=>i.id===plan.id?{...i,done:true}:plan.linkedPurchaseId&&i.id===plan.linkedPurchaseId?{...i,paymentStatus:undefined}:i);
  }else{
    const cash=bank();let asset=finance.holdings.find(h=>h.id===(command.assetId||command.sourceId));
    if(command.kind==='fd_place'){
      if(!positive(command.amountCents)||!Number.isInteger(command.tenureMonths)||command.tenureMonths!<1||command.tenureMonths!>120||!Number.isFinite(command.annualRate)||command.annualRate!<0||command.annualRate!>100)throw new Error('Enter a valid deposit amount, 1–120 months and annual rate from 0–100%.');
      if(asset&&(asset.balance!==0||asset.isStock||asset.isEpf||asset.fixedDepositTenureMonths===null))throw new Error('Use a new deposit or an empty fixed-deposit account.');
      if(!asset){if(!command.assetName?.trim()||command.assetName.length>200)throw new Error('Enter the new fixed-deposit account name.');asset={id:`fd:${command.id}`,name:command.assetName.trim(),balance:0,annualRatePercent:0,isEpf:false,isStock:false,fixedDepositTenureMonths:command.tenureMonths!};finance={...finance,holdings:[...finance.holdings,asset],ledger:{...finance.ledger!,accounts:[...finance.ledger!.accounts,{id:asset.id,name:asset.name,openingCents:0,openedOn:command.date}]}};}
      finance={...finance,holdings:finance.holdings.map(h=>h.id===asset!.id?{...h,placementDate:command.date,fixedDepositTenureMonths:command.tenureMonths!,annualRatePercent:command.annualRate!}:h)};
      description=`Place FD: ${asset.name}`;add('transfer',description,[{accountId:cash.id,deltaCents:-command.amountCents},{accountId:asset.id,deltaCents:command.amountCents}]);
    }else{
      if(!asset||asset.id===cash.id||asset.isEpf)throw new Error('Choose the investment account.');
      if(command.kind==='fd_mature'){
        if(asset.isStock||asset.fixedDepositTenureMonths===null||asset.balance<=0)throw new Error('Choose a funded fixed deposit.');
        if(asset.placementDate&&command.date<getFixedDepositDates(asset,new Date(command.date+'T12:00:00')).maturity.toISOString().slice(0,10))throw new Error('The actual maturity date has not been reached.');
        if(!Number.isSafeInteger(command.amountCents)||command.amountCents<0)throw new Error('Enter the actual interest credited, which may be zero.');
        const principal=moneyToCents(asset.balance);description=`Mature FD: ${asset.name}`;
        add('transfer',description,[{accountId:asset.id,deltaCents:-principal},{accountId:cash.id,deltaCents:principal}]);
        if(command.amountCents)add('income',`FD interest: ${asset.name}`,[{accountId:cash.id,deltaCents:command.amountCents}]);
      }else{
        if(!asset.isStock||!positive(command.amountCents)||!positive(command.assetValueCents??0))throw new Error('Choose a stock/share account and positive cash and tracked-value amounts.');
        description=`${command.kind==='stock_buy'?'Buy':'Sell'} investment: ${asset.name}`;
        add('investment',description,command.kind==='stock_buy'?[{accountId:cash.id,deltaCents:-command.amountCents},{accountId:asset.id,deltaCents:command.assetValueCents!}]:[{accountId:asset.id,deltaCents:-command.assetValueCents!},{accountId:cash.id,deltaCents:command.amountCents}]);
      }
    }
  }
  finance=appendWorkflowEntries(finance,entries);
  const operation:WorkflowOperation={id:command.id,kind:command.kind,sourceId:command.kind==='fd_place'?(command.assetId||`fd:${command.id}`):operationSourceId,date:command.date,createdAt:now.toISOString(),signature:JSON.stringify(command),description,entryIds:entries.map(e=>e.id),lists:patches(data.lists,lists),subscriptions:patches(data.finance.subscriptions,finance.subscriptions),holdings:patches(data.finance.holdings,finance.holdings).filter(p=>p.before===null||p.after===null||!same({...p.before,balance:0},{...p.after,balance:0})),...(purchasePatch?{purchase:purchasePatch}:{}),...(command.occurrence?{occurrence:command.occurrence}:{})};
  finance={...finance,workflows:{...state,operations:[...state.operations,operation]}};
  assertReconciled(finance);if(!workflowSourceLinksValid(finance,lists))throw new Error('The linked payment progress is inconsistent.');if(!isLists(lists))throw new Error('This operation would produce invalid purchase records.');return {finance,lists};
}

export function guardLinkedListEdit(previous:ListItem[],next:ListItem[],finance:FinanceState):void{
  const active=activeWorkflowOperations(finance);
  for(const old of previous){const item=next.find(i=>i.id===old.id);if(!item)continue;
    if(old.scheduledPayments && ['price','totalPrice','months','startMonth','scheduledPayments','paidPayments','linkedPurchaseId'].some(k=>!same((old as unknown as Record<string,unknown>)[k],(item as unknown as Record<string,unknown>)[k])))throw new Error('Use linked payment actions to change this schedule. Cancel future payments and create a new plan to change its terms.');
    if(active.some(o=>o.kind==='shopping'&&o.sourceId===old.id)&&['done','price','purchasedOn','paymentStatus'].some(k=>!same((old as unknown as Record<string,unknown>)[k],(item as unknown as Record<string,unknown>)[k])))throw new Error('Undo the linked purchase before changing its price or payment state. Its name can still be edited.');
  }
}

export function trackedCommitmentPlan(finance:FinanceState,date:string):ListItem|undefined{
  const purchase=finance.purchase;if(purchase.paymentMode!=='installment'||purchase.isActiveCommitment===false||!purchase.startDate||!finance.ledger)return undefined;
  const id=purchase.ledgerPlanId??'finance-purchase';
  const schedule=calculatePurchaseCommitment(purchase,0,0,0,0,new Date(date+'T12:00:00')).payoffSchedule.filter(p=>p.dueDate>=finance.ledger!.cutoverDate).map(p=>({id:p.dueDate,date:p.dueDate,amountCents:moneyToCents(p.payment)}));
  if(!schedule.length)return undefined;
  return {id,kind:'commitment',name:(purchase.name||'Tracked purchase')+' (purchase calculator)',price:purchase.monthlyPayment,totalPrice:schedule.reduce((n,p)=>n+p.amountCents,0)/100,months:schedule.length,startMonth:schedule[0].date.slice(0,7),done:false,scheduledPayments:schedule,paidPayments:Object.fromEntries(schedule.map(p=>[p.id,workflowPaid(finance,'installment',id,p.id)]))};
}
export function unpaidTrackedPayment(finance:FinanceState,dueDate:string,payment:number):number{
  if(!finance.purchase.ledgerPlanId)return payment;
  return Math.max(0,moneyToCents(payment)-workflowPaid(finance,'installment',finance.purchase.ledgerPlanId,dueDate))/100;
}
