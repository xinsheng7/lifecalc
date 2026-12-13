import {describe,expect,it} from 'vitest';
import {DEFAULT_COMMUTE_STATE,DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE,normalizeFinanceState} from '@/src/state/defaults';
import {calculateEmergencyRunway,calculateSurvivalRunway,getMonthlyLivingExpenses} from '@/src/utils/runwayCalculator';
import {createFinanceForecast} from '@/src/utils/financeForecast';
import {savingsImpact} from '@/src/utils/savingsImpact';
import {createLifeCalcBackup,parseLifeCalcBackup} from '@/src/utils/backup';

const today=new Date(2026,10,6);
const finance={...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:37240,annualRatePercent:0}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{monthlyBaseExpenses:900,monthlyHouseholdContribution:500,includeSubscriptions:true,targetRunwayMonths:6},subscriptions:[{id:'bill',name:'Bill',amount:40,billingCycle:'monthly',category:'other',isActive:true} as const]};
const goals={...DEFAULT_GOALS_STATE,monthlyIncome:4300,installmentItems:[]};

describe('monthly household budget',()=>{
 it('keeps old budgets unchanged when the new optional amount is absent',()=>{
  const legacy={monthlyBaseExpenses:900,includeSubscriptions:true,targetRunwayMonths:6};
  const restored=normalizeFinanceState({...finance,runway:legacy});
  expect(restored.runway.monthlyHouseholdContribution).toBe(0);
  expect(restored.runway.monthlyBaseExpenses).toBe(900);
  expect(calculateEmergencyRunway(37240,restored.runway,40).totalMonthlyBurnRate).toBe(940);
  expect(normalizeFinanceState({...finance,runway:{...legacy,monthlyHouseholdContribution:-500}}).runway.monthlyHouseholdContribution).toBe(0);
 });
 it('includes the contribution once in burn rate, targets and all forecast months',()=>{
  const result=calculateEmergencyRunway(37240,finance.runway,40);
  expect(result.totalMonthlyBurnRate).toBe(1440);expect(result.targetAmount).toBe(8640);expect(result.surplusOrShortfall).toBe(28600);expect(result.runwayMonths).toBeCloseTo(37240/1440);
  expect(getMonthlyLivingExpenses(finance.runway)).toBe(1400);
  const before=JSON.stringify(finance),forecast=createFinanceForecast(finance,goals,[],today,12);
  expect(forecast.rows.every(row=>row.expenses===1440)).toBe(true);expect(forecast.rows[0].closing).toBe(40100);
  expect(savingsImpact(finance,goals,[],today,12).planned).toEqual(forecast.rows);
  expect(JSON.stringify(finance)).toBe(before);
 });
 it('keeps household costs separate from living-cost overrides and the subscription switch',()=>{
  const state={...finance,timelineRules:[{id:'cost',name:'Remaining November costs',enabled:true,kind:'expenses',unit:'amount',repeat:'once',startMonth:'2026-11',value:700} as const]};
  expect(createFinanceForecast(state,goals,[],today,2).rows.map(row=>row.expenses)).toEqual([1240,1440]);
  expect(createFinanceForecast({...state,runway:{...state.runway,includeSubscriptions:false}},goals,[],today,2).rows.map(row=>row.expenses)).toEqual([1200,1400]);
 });
 it('preserves the amount through backup/restore and rejects invalid backup amounts',()=>{
  const backup=createLifeCalcBackup(DEFAULT_COMMUTE_STATE,finance);
  expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).finance.runway.monthlyHouseholdContribution).toBe(500);
  const invalid=JSON.parse(JSON.stringify(backup));invalid['lifecalc.finance'].runway.monthlyHouseholdContribution=-1;
  expect(()=>parseLifeCalcBackup(invalid)).toThrow();
 });
 it('calculates job-loss daily survival runway and custom buffer targets independently of monthly forecasts',()=>{
  const survivalState=normalizeFinanceState({
   ...finance,
   runway:{
    ...finance.runway,
    targetRunwayMonths:18,
    useSurvivalMode:true,
    survivalDailyExpense:30,
    survivalIncludeHousehold:false,
    survivalIncludeSubscriptions:true,
    survivalIncludeFd:true,
   },
  });
  expect(survivalState.runway.targetRunwayMonths).toBe(18);
  expect(survivalState.runway.useSurvivalMode).toBe(true);
  const result=calculateSurvivalRunway(37240,survivalState.runway,40,0,20000);
  // 30/day * 30 = 900 + 40 subscriptions = 940/month; cash = 37240 + 20000 = 57240
  expect(result.isSurvivalMode).toBe(true);
  expect(result.includesFixedDeposits).toBe(true);
  expect(result.totalMonthlyBurnRate).toBe(940);
  expect(result.dailyBurnRate).toBeCloseTo(940/30);
  expect(result.runwayMonths).toBeCloseTo(57240/940);
  expect(result.targetMonths).toBe(18);
  expect(result.targetAmount).toBe(940*18);
  // Normal monthly forecast still uses monthlyBaseExpenses + monthlyHouseholdContribution.
  expect(createFinanceForecast(survivalState,goals,[],today,2).rows.every(row=>row.expenses===1440)).toBe(true);
 });
});
