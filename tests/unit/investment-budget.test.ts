import {describe,it,expect} from 'vitest';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE,DEFAULT_COMMUTE_STATE,normalizeFinanceState} from '../../src/state/defaults';
import {createFinanceForecast} from '../../src/utils/financeForecast';
import {calculateEmergencyRunway} from '../../src/utils/runwayCalculator';
import {comparePurchaseOptions} from '../../src/utils/purchaseComparison';
import {savingsImpact} from '../../src/utils/savingsImpact';
import {createLifeCalcBackup,parseLifeCalcBackup} from '../../src/utils/backup';

const today=new Date(2026,10,6);
const finance={...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:37240,annualRatePercent:0}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{monthlyBaseExpenses:900,monthlyHouseholdContribution:0,monthlyInvestment:500.25,includeSubscriptions:true,targetRunwayMonths:6},subscriptions:[{id:'bill',name:'Bill',amount:40,billingCycle:'monthly',category:'other',isActive:true} as const],timelineRules:[],timelinePurchases:[]};
const goals={...DEFAULT_GOALS_STATE,monthlyIncome:4300,installmentItems:[]};
describe('monthly investment budget',()=>{
 it('defaults old records to zero and normalizes invalid amounts safely',()=>{
  for(const monthlyInvestment of [undefined,-1,NaN,Infinity])expect(normalizeFinanceState({...finance,runway:{...finance.runway,monthlyInvestment}}).runway.monthlyInvestment).toBe(0);
 });
 it('reduces projected cash once each month without changing living expenses, emergency targets or accounts',()=>{
  const before=JSON.stringify(finance),forecast=createFinanceForecast(finance,goals,[],today,12);
  expect(forecast.rows[0].expenses).toBe(940);expect(forecast.rows[0].investments).toBe(500.25);expect(forecast.rows[0].closing).toBe(40099.75);expect(forecast.rows[1].closing).toBe(42959.5);
  const noInvestment={...finance,runway:{...finance.runway,monthlyInvestment:0}};
  expect(createFinanceForecast(noInvestment,goals,[],today,12).rows.at(-1)!.closing-forecast.rows.at(-1)!.closing).toBe(6003);
  expect(calculateEmergencyRunway(37240,finance.runway,40)).toEqual(calculateEmergencyRunway(37240,noInvestment.runway,40));expect(JSON.stringify(finance)).toBe(before);
  expect(savingsImpact(finance,goals,[],today,12).planned).toEqual(forecast.rows);
 });
 it('keeps investment allocations when expenses are overridden or subscriptions excluded',()=>{
  const state={...finance,timelineRules:[{id:'e',name:'Expenses',enabled:true,kind:'expenses',unit:'amount',value:700,startMonth:'2026-11',repeat:'once'} as const],runway:{...finance.runway,includeSubscriptions:false}};
  const row=createFinanceForecast(state,goals,[],today,1).rows[0];expect(row.expenses).toBe(700);expect(row.investments).toBe(500.25);expect(row.closing).toBe(40339.75);
 });
 it('uses the same allocation in purchase comparisons',()=>{
  const compared=comparePurchaseOptions(finance,goals,[],today,'2026-11',[{id:'a',label:'A',total:1000,months:1},{id:'b',label:'B',total:1100,months:3}]);
  expect(compared.baseline.rows[0].investments).toBe(500.25);expect(compared.results[0].final).toBe(compared.baseline.rows.at(-1)!.closing-1000);expect(compared.bestBalance-compared.results[1].final).toBeCloseTo(100);
 });
 it('preserves investment budgets through backup and rejects invalid backups',()=>{
  const backup=JSON.parse(JSON.stringify(createLifeCalcBackup(DEFAULT_COMMUTE_STATE,finance)));
  expect(parseLifeCalcBackup(backup).finance.runway.monthlyInvestment).toBe(500.25);
  backup['lifecalc.finance'].runway.monthlyInvestment=-1;expect(()=>parseLifeCalcBackup(backup)).toThrow();
 });
});
