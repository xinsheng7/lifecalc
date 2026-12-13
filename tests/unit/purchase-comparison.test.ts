import {describe,it,expect} from 'vitest';
import {comparePurchaseOptions,purchaseRecommendation,purchaseCashImpact} from '../../src/utils/purchaseComparison';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE} from '../../src/state/defaults';
import type {ListItem} from '../../src/state/lists';

const today=new Date(2026,10,6);
const finance={...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:10000,annualRatePercent:0}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{...DEFAULT_FINANCE_STATE.runway,monthlyBaseExpenses:0,monthlyHouseholdContribution:0,includeSubscriptions:false},timelinePurchases:[],timelineRules:[]};
const goals={...DEFAULT_GOALS_STATE,monthlyIncome:0,installmentItems:[]};
describe('purchase comparison',()=>{
 it('reports upfront lock, peak gap and sustained crossover without including interest in paid totals',()=>{
  const comparison=comparePurchaseOptions(finance,goals,[],today,'2026-12',[{id:'a',label:'A',total:1300,months:1},{id:'b',label:'B',total:1350,months:6}]);
  const impact=purchaseCashImpact(comparison.results[0],comparison.results[1],'2026-12');
  expect(impact.rows).toHaveLength(12);expect(impact.rows.at(-1)?.month).toBe('2027-11');
  expect(impact.rows[0]).toMatchObject({month:'2026-12',paidA:1300,paidB:225,cashDifference:-1075});
  expect(impact.locked).toBe(1075);expect(impact.peak.month).toBe('2026-12');expect(impact.crossover?.month).toBe('2027-05');expect(impact.crossover?.cashDifference).toBe(50);
  expect(impact.forecastCrossover?.month).toBe('2027-05');expect(impact.rows.at(-1)?.paidB).toBe(1350);
  const reverse=purchaseCashImpact(comparison.results[1],comparison.results[0],'2026-12');expect(reverse.locked).toBe(1075);expect(reverse.crossover?.month).toBe('2027-05');
 });
 it('does not invent a crossover for equal totals or a deferred lead outside the horizon',()=>{
  const comparison=comparePurchaseOptions(finance,goals,[],today,'2026-11',[{id:'a',label:'A',total:1000,months:1},{id:'b',label:'B',total:1000,months:3}]);
  const impact=purchaseCashImpact(...comparison.results as [typeof comparison.results[0],typeof comparison.results[0]],'2026-11');
  expect(impact.crossover).toBeUndefined();expect(impact.cheaper).toBeUndefined();expect(impact.rows.at(-1)?.cashDifference).toBe(0);
 });
 it('highlights the highest endpoint balance and explains its advantage over the next option',()=>{
  const ranking=purchaseRecommendation([{id:'a',label:'Option A',final:76982.54},{id:'b',label:'Option B',final:76789.73},{id:'c',label:'Option C',final:76000}]);
  expect(ranking.winners.map(item=>item.id)).toEqual(['a']);expect(ranking.runnerUp?.id).toBe('b');expect(ranking.advantage).toBe(192.81);
 });
 it('treats sub-cent differences as a tie and handles negative closing balances',()=>{
  expect(purchaseRecommendation([{id:'a',label:'A',final:100.001},{id:'b',label:'B',final:100.002}]).winners).toHaveLength(2);
  expect(purchaseRecommendation([{id:'a',label:'A',final:-100},{id:'b',label:'B',final:-200}]).winners[0].id).toBe('a');
 });
 it('separates extra quoted cost from monthly cash flow and includes every rounded payment',()=>{
  const comparison=comparePurchaseOptions(finance,goals,[],today,'2026-11',[{id:'cash',label:'Cash',total:1000,months:1},{id:'plan',label:'Plan',total:1100,months:3}]);
  const [cash,plan]=comparison.results;
  expect(plan.extraCost).toBe(100);expect(plan.payments.map(payment=>payment.amount)).toEqual([366.66,366.66,366.68]);expect(plan.payments.reduce((sum,payment)=>sum+Math.round(payment.amount*100),0)).toBe(110000);
  expect(cash.final).toBe(9000);expect(plan.final).toBeCloseTo(8900);expect(plan.lostInterest).toBe(0);expect(plan.rows[0].closing).toBeGreaterThan(cash.rows[0].closing);
 });
 it('compares at one endpoint beyond the full duration and accounts for retained interest',()=>{
  const yielding={...finance,holdings:finance.holdings.map(holding=>({...holding,annualRatePercent:6}))};
  const comparison=comparePurchaseOptions(yielding,goals,[],today,'2027-01',[{id:'cash',label:'Cash',total:1200,months:1},{id:'plan',label:'Plan',total:1200,months:24}]);
  expect(comparison.months).toBe(26);expect(comparison.endMonth).toBe('2028-12');expect(comparison.results[1].extraCost).toBe(0);expect(comparison.results[1].final).toBeGreaterThan(comparison.results[0].final);expect(comparison.results[0].lostInterest).toBeGreaterThan(comparison.results[1].lostInterest);
 });
 it('replaces the loaded item once, keeps other purchases, and never mutates saved input',()=>{
  const items:ListItem[]=[{id:'loaded',kind:'purchase',name:'Item',done:false,price:1000,purchasePlan:{enabled:true,mode:'cash',month:'2026-11',months:1}},{id:'other',kind:'purchase',name:'Other',done:false,price:200,purchasePlan:{enabled:true,mode:'cash',month:'2026-11',months:1}}];
  const before=JSON.stringify({finance,goals,items});const comparison=comparePurchaseOptions(finance,goals,items,today,'2026-11',[{id:'a',label:'A',total:900,months:1}], 'loaded');
  expect(comparison.results[0].final).toBe(8900);expect(comparison.baseline.rows[0].closing).toBe(9800);expect(JSON.stringify({finance,goals,items})).toBe(before);
 });
 it('rejects invalid numbers, dates and durations instead of showing misleading results',()=>{
  for(const total of [0,-1,NaN,Infinity])expect(()=>comparePurchaseOptions(finance,goals,[],today,'2026-11',[{id:'a',label:'A',total,months:3}])).toThrow();
  for(const month of ['', '2026-13','2026-10','2029-01'])expect(()=>comparePurchaseOptions(finance,goals,[],today,month,[{id:'a',label:'A',total:100,months:3}])).toThrow();
  for(const months of [0,1.5,601])expect(()=>comparePurchaseOptions(finance,goals,[],today,'2026-11',[{id:'a',label:'A',total:100,months}])).toThrow();
 });
});

