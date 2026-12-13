import {describe,it,expect} from 'vitest';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE,DEFAULT_COMMUTE_STATE,normalizeFinanceState} from '../../src/state/defaults';
import {investmentCapitalAt} from '../../src/utils/investmentCapital';
import {createFinanceForecast} from '../../src/utils/financeForecast';
import {createLifeCalcBackup,parseLifeCalcBackup} from '../../src/utils/backup';
import type {CashHolding} from '../../src/types/finance';

const stock:CashHolding={id:'s',name:'ETF',balance:9000,annualRatePercent:0,isEpf:false,isStock:true,fixedDepositTenureMonths:null,recurringInvestment:true,investedCapital:3000};
const finance={...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:37240,annualRatePercent:0},stock,{...stock,id:'s2',name:'Other ETF',balance:10000,investedCapital:2000},{...stock,id:'untagged',recurringInvestment:false,investedCapital:99999}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{monthlyBaseExpenses:900,monthlyInvestment:500,investmentCapitalAsOfMonth:'2026-11',includeSubscriptions:false,targetRunwayMonths:6},timelinePurchases:[],timelineRules:[]};
const goals={...DEFAULT_GOALS_STATE,monthlyIncome:4300,installmentItems:[]};
describe('tagged stock recurring investment principal',()=>{
 it('starts the reported SPMO case at RM1170, then adds the shared RM1000 budget once per future month',()=>{
  const state={...finance,holdings:[{...stock,name:'Moomoo- SPMO',balance:1170,investedCapital:1170}],runway:{...finance.runway,monthlyInvestment:1000}};
  expect(investmentCapitalAt(state,'2026-11','2026-11').total).toBe(1170);
  expect(investmentCapitalAt(state,'2026-12','2026-11').total).toBe(2170);
  expect(investmentCapitalAt(state,'2027-01','2026-11').total).toBe(3170);
 });
 it('uses principal, not market value, and adds the single monthly budget once across multiple tagged stocks',()=>{
  const first=investmentCapitalAt(finance,'2026-11','2026-11');expect(first.recorded).toBe(5000);expect(first.planned).toBe(0);expect(first.total).toBe(5000);
  expect(investmentCapitalAt(finance,'2026-12','2026-11').total).toBe(5500);expect(investmentCapitalAt(finance,'2027-11','2026-11').total).toBe(11000);
  expect(investmentCapitalAt({...finance,includeStock:false},'2026-12','2026-11').total).toBe(5500);
 });
 it('anchors future totals to the saved checkpoint when time and forecast start advance',()=>{
  expect(investmentCapitalAt(finance,'2027-02','2027-02').total).toBe(6500);
  expect(investmentCapitalAt({...finance,runway:{...finance.runway,monthlyInvestment:0}},'2027-02','2027-02').total).toBe(5000);
 });
 it('never deducts contributions already included in recorded principal, and never mutates actual accounts',()=>{
  const before=JSON.stringify(finance),forecast=createFinanceForecast(finance,goals,[],new Date(2026,10,6),2);
  expect(forecast.opening).toBe(37240);expect(forecast.rows[0].investments??0).toBe(0);expect(forecast.rows[0].closing).toBe(40640);expect(forecast.rows[1].investments).toBe(500);expect(forecast.rows[1].closing).toBe(43540);expect(JSON.stringify(finance)).toBe(before);
  expect(createFinanceForecast(finance,goals,[],new Date(2026,11,6),1).rows[0].investments).toBe(500);
 });
 it('keeps the original forecast-only behavior without tagged stocks',()=>{
  const legacy={...finance,holdings:finance.holdings.map(holding=>({...holding,recurringInvestment:false}))};
  expect(investmentCapitalAt(legacy,'2026-12','2026-11').total).toBe(1000);expect(createFinanceForecast(legacy,goals,[],new Date(2026,10,6),1).rows[0].investments).toBe(500);
 });
 it('preserves tags, principal and checkpoint in normalization and backups; rejects malformed fields',()=>{
  const normalized=normalizeFinanceState(finance);expect(normalized.holdings[1].recurringInvestment).toBe(true);expect(normalized.holdings[1].investedCapital).toBe(3000);expect(normalized.runway.investmentCapitalAsOfMonth).toBe('2026-11');
  const backup=JSON.parse(JSON.stringify(createLifeCalcBackup(DEFAULT_COMMUTE_STATE,finance)));expect(parseLifeCalcBackup(backup).finance.holdings[1].investedCapital).toBe(3000);
  for(const patch of [{investedCapital:-1},{recurringInvestment:'yes'}]){const invalid=structuredClone(backup);Object.assign(invalid['lifecalc.finance'].holdings[1],patch);expect(()=>parseLifeCalcBackup(invalid)).toThrow();}
  const invalid=structuredClone(backup);invalid['lifecalc.finance'].runway.investmentCapitalAsOfMonth='2026-13';expect(()=>parseLifeCalcBackup(invalid)).toThrow();
 });
});
