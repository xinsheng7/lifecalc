import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import type { FinanceState } from '@/src/types/finance';
import { activateLedger, assertReconciled, isFinanceLedger, ledgerBalances, ledgerMonthlyCashFlow, moneyToCents, parseLedgerAmount, postTransaction, prepareFinanceWrite, reverseTransaction } from '@/src/utils/transactionLedger';
import type { TransactionDraft } from '@/src/utils/transactionLedger';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { StorageClient } from '@/src/state/storageClient';

const today='2026-11-04'; const now=new Date(2026,10,4,12);
const base: FinanceState={...DEFAULT_FINANCE_STATE,activeTab:'activity',holdings:[
  {id:'a',name:'Bank A',balance:1000.25,annualRatePercent:3,isEpf:false,fixedDepositTenureMonths:null},
  {id:'b',name:'E-wallet',balance:100,annualRatePercent:0,isEpf:false,fixedDepositTenureMonths:null},
  {id:'fd',name:'Deposit',balance:5000,annualRatePercent:4,isEpf:false,fixedDepositTenureMonths:12},
]};
const enabled=()=>activateLedger(structuredClone(base),today,now);
const draft=(changes:Partial<TransactionDraft>={}):TransactionDraft=>({id:'op-1',kind:'expense',accountId:'a',amountCents:80000,date:today,description:'Headphones',...changes});
const post=(state:FinanceState,d:TransactionDraft)=>postTransaction(state,d,today,now);

describe('ledger migration and amounts',()=>{
  it('preserves every opening balance and the exact recovery checkpoint without mutating its input',()=>{
    const result=enabled(); expect(result.holdings).toEqual(base.holdings);expect(result.ledger!.entries).toEqual([]);expect(JSON.parse(result.ledger!.checkpoint)).toEqual(base);expect(base.ledger).toBeUndefined();assertReconciled(result);
    expect(prepareFinanceWrite(result,JSON.parse(result.ledger!.checkpoint),today,now)).toEqual(base);
  });
  it('uses integer cents, rejecting subcent, invalid, excessive, zero and negative payment amounts',()=>{
    expect(moneyToCents(0.29)).toBe(29);expect(parseLedgerAmount('123456789.12')).toBe(12345678912);
    for(const n of ['0','-1','1.005','1e2','Infinity','NaN',''])expect(()=>parseLedgerAmount(n)).toThrow();
    expect(()=>activateLedger({...base,holdings:[{...base.holdings[0],balance:1.005}]},today,now)).toThrow();
    expect(()=>activateLedger(base,'2026-02-30',now)).toThrow();expect(()=>activateLedger(base,'2026-11-05',now)).toThrow();
  });
});
describe('atomic financial operations',()=>{
  it('records an RM800 expense exactly once, survives normalization and leaves plans unchanged',()=>{
    const before=enabled();const result=post(before,draft());expect(result.holdings[0].balance).toBe(200.25);expect(result.ledger!.entries).toHaveLength(1);expect(post(result,draft())).toBe(result);expect(result.purchase).toEqual(before.purchase);expect(result.subscriptions).toEqual(before.subscriptions);expect(normalizeFinanceState(result).ledger).toEqual(result.ledger);assertReconciled(result);
    expect(()=>post(result,draft({amountCents:100}))).toThrow(/already recorded/);
  });
  it('transfers conserve assets with paired movements and reverse together',()=>{
    const result=post(enabled(),draft({kind:'transfer',toAccountId:'b'}));expect(result.holdings.map(h=>h.balance)).toEqual([200.25,900,5000]);expect(result.ledger!.entries[0].legs.reduce((n,l)=>n+l.deltaCents,0)).toBe(0);
    const reversed=reverseTransaction(result,'op-1',today,'rev-1',now);expect(reversed.holdings).toEqual(base.holdings);expect(reverseTransaction(reversed,'op-1',today,'rev-2',now)).toBe(reversed);expect(reversed.ledger!.entries).toHaveLength(2);
  });
  it('supports income and refunds and rejects insufficient funds, restricted accounts and future dates',()=>{
    expect(post(enabled(),draft({kind:'income'})).holdings[0].balance).toBe(1800.25);expect(post(enabled(),draft({kind:'refund'})).holdings[0].balance).toBe(1800.25);
    for(const change of [{amountCents:200000},{accountId:'fd'},{kind:'transfer' as const,toAccountId:'a'},{kind:'transfer' as const,toAccountId:'fd'},{date:'2026-11-05'},{date:'2026-11-03'},{date:'2026-02-30'}])expect(()=>post(enabled(),draft(change))).toThrow();
    const income=post(enabled(),draft({kind:'income',amountCents:100}));const spent=post(income,draft({id:'expense',amountCents:100125}));expect(()=>reverseTransaction(spent,'op-1',today,'reverse',now)).toThrow();
  });
  it('reconciles repeated decimal movements without floating point drift',()=>{
    let state=enabled();for(let i=0;i<100;i++)state=post(state,draft({id:String(i),amountCents:1}));expect(state.holdings[0].balance).toBe(999.25);assertReconciled(state);
  });
  it('links a legacy purchase once, without requiring old records to be migrated',()=>{
    const result=post(enabled(),draft({sourcePurchaseId:'old-purchase'}));expect(()=>post(result,draft({id:'second',sourcePurchaseId:'old-purchase'}))).toThrow();
    const reversed=reverseTransaction(result,'op-1',today,'reverse',now);expect(post(reversed,draft({id:'new',sourcePurchaseId:'old-purchase'})).ledger!.entries).toHaveLength(3);
  });
  it('preserves editable balances as adjustments and archives removed accounts',()=>{
    let state=post(enabled(),draft());state=prepareFinanceWrite(state,{...state,holdings:state.holdings.map(h=>h.id==='a'?{...h,balance:500}:h)},today,now);expect(state.ledger!.entries[1]).toMatchObject({kind:'adjustment',legs:[{accountId:'a',deltaCents:29975}]});
    const removed=prepareFinanceWrite(state,{...state,holdings:state.holdings.filter(h=>h.id!=='a')},today,now);expect(removed.ledger!.accounts).toHaveLength(3);expect(ledgerBalances(removed.ledger!).get('a')).toBe(50000);assertReconciled(removed);
    const added=prepareFinanceWrite(removed,{...removed,holdings:[...removed.holdings,{...base.holdings[0],id:'new',balance:50}]},today,now);expect(added.ledger!.accounts).toHaveLength(4);assertReconciled(added);
    expect(()=>prepareFinanceWrite(state,{...state,ledger:undefined},today,now)).toThrow();
    expect(()=>prepareFinanceWrite(state,{...state,ledger:{...state.ledger!,entries:[]}},today,now)).toThrow();
  });
});
describe('validation, backups and durable retries',()=>{
  it('round trips ledger backups and rejects a mismatched balance or altered transfer',()=>{
    const result=post(enabled(),draft());const backup=createLifeCalcBackup(DEFAULT_COMMUTE_STATE,result);expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).finance).toMatchObject({ledger:result.ledger,holdings:result.holdings});
    const bad=structuredClone(backup);bad['lifecalc.finance'].holdings[0].balance=999;expect(()=>parseLifeCalcBackup(bad)).toThrow();
    expect(()=>parseLifeCalcBackup({...bad,schemaVersion:1})).toThrow();
    const ledger=post(enabled(),draft({kind:'transfer',toAccountId:'b'})).ledger!;ledger.entries[0].legs[1].deltaCents=1;expect(isFinanceLedger(ledger)).toBe(false);
    const corrupt={...result,ledger:{...result.ledger!,version:99}};expect(normalizeFinanceState(corrupt).ledger).toMatchObject({version:99});expect(()=>assertReconciled(corrupt as unknown as FinanceState)).toThrow();
    const legacy=createLifeCalcBackup(DEFAULT_COMMUTE_STATE,base);legacy.schemaVersion=13;expect(parseLifeCalcBackup(legacy).finance.ledger).toBeUndefined();
  });
  it('keeps a whole ledger update together when a save response is lost, then reloads and retries once',async()=>{
    localStorage.clear();const before=JSON.stringify(enabled());const after=JSON.stringify(post(enabled(),draft()));let saved=before;let lose=true;
    const request=async(url:string|URL|Request,init?:RequestInit)=>{
      if(String(url).endsWith('/status'))return new Response(JSON.stringify({initialized:true}));
      if(String(url).endsWith('/batch')){const change=JSON.parse(String(init?.body)).changes['lifecalc.finance'];if(saved!==change.expected && saved!==change.value)return new Response('{}',{status:409});saved=change.value;if(lose){lose=false;throw new Error('lost response');}return new Response('{}');}
      return new Response(JSON.stringify({found:true,value:saved}));
    };
    localStorage.setItem('lifecalc.finance',before);const client=new StorageClient(localStorage,true,request);expect(await client.write({'lifecalc.finance':after})).toBe(false);
    const reloaded=new StorageClient(localStorage,true,request);expect(await reloaded.flush()).toBe(true);expect(JSON.parse(saved).ledger.entries).toHaveLength(1);expect(JSON.parse(saved).holdings[0].balance).toBe(200.25);localStorage.clear();
  });
});

it('monthly actual cash flow nets refunds and reversals while excluding transfers and valuations',()=>{
  let state=post(enabled(),draft({id:'income',kind:'income',amountCents:10000}));
  state=post(state,draft({id:'expense'}));state=post(state,draft({id:'refund',kind:'refund',amountCents:5000}));
  state=post(state,draft({id:'transfer',kind:'transfer',toAccountId:'b',amountCents:10000}));
  state=post(state,draft({id:'valuation',kind:'adjustment',amountCents:1000}));
  state=reverseTransaction(state,'expense',today,'reversal',now);
  expect(ledgerMonthlyCashFlow(state.ledger!,'2026-11')).toEqual({incomeCents:10000,expenseCents:-5000,netCents:15000});
  expect(ledgerMonthlyCashFlow(state.ledger!,'2026-10')).toEqual({incomeCents:0,expenseCents:0,netCents:0});
});
