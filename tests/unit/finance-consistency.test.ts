import { describe, expect, it } from 'vitest';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '@/src/state/defaults';
import type { FinanceState } from '@/src/types/finance';
import type { ListItem } from '@/src/state/lists';
import { paymentAt } from '@/src/state/lists';
import { createFinanceForecast } from '@/src/utils/financeForecast';
import { savingsImpact, purchaseImpactAt, monthKey } from '@/src/utils/savingsImpact';
import { installmentAmountAt } from '@/src/utils/installmentAmounts';
import { goalInstallmentAt, listCommitmentGoalPayments } from '@/src/utils/goalInstallments';
import { activateLedger, assertReconciled } from '@/src/utils/transactionLedger';
import { calculateGoalPlan } from '@/src/utils/goalCalculator';

const today=new Date(2026,10,6);
const finance: FinanceState={...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:10000,annualRatePercent:12,isEpf:false,isStock:false,fixedDepositTenureMonths:null}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{...DEFAULT_FINANCE_STATE.runway,monthlyBaseExpenses:1000,includeSubscriptions:true},subscriptions:[{id:'m',name:'Monthly',amount:100,billingCycle:'monthly',category:'utilities',isActive:true},{id:'a',name:'Annual',amount:120,billingCycle:'annual',category:'software',isActive:true},{id:'paused',name:'Paused',amount:999,billingCycle:'monthly',category:'other',isActive:false}],timelinePurchases:[{id:'manual',name:'Manual cost',amount:40,month:'2026-12'}],timelineRules:[{id:'raise',name:'Raise',enabled:true,kind:'raise',unit:'percent',value:10,startMonth:'2026-12',repeat:'ongoing'},{id:'bonus',name:'Bonus',enabled:true,kind:'bonus',unit:'salary',value:1,startMonth:'2026-12',repeat:'annual'},{id:'cost',name:'Holiday costs',enabled:true,kind:'expenses',unit:'amount',value:500,startMonth:'2026-12',repeat:'once'}]};
const goalItem={id:'g',name:'Separate commitment',monthlyPayment:100/3,totalPrice:100,startMonth:'2026-12',endMonth:'2027-02'};
const goals={...DEFAULT_GOALS_STATE,monthlyIncome:3000,installmentItems:[goalItem]};
const commitment: ListItem={id:'c',name:'Manual installment',kind:'commitment',price:100/3,totalPrice:100,startMonth:'2026-12',months:3,done:false};
const tracked: ListItem={...commitment,id:'tracked',months:1,totalPrice:200,price:200,scheduledPayments:[{id:'p',date:'2026-12-01',amountCents:20000}],paidPayments:{p:5000}};
const shopping: ListItem={id:'shop',name:'Wishlist',kind:'purchase',price:100,done:false,purchasePlan:{enabled:true,mode:'installment',months:3,month:'2026-11'}};
const items=[commitment,tracked,shopping];
function freeze<T>(value:T):T { if(value&&typeof value==='object'){Object.freeze(value);Object.values(value).forEach(freeze);}return value; }
describe('financial consistency audit',()=>{
  it('passes unpaid Finance installment amounts into Goals instead of charging the original payment again',()=>{
    const state={...goals,installmentItems:[],includeInstallments:true};
    const costs={monthlySubscriptions:0,routeAMonthlyCost:0,routeBMonthlyCost:0,monthlyInstallment:200,installmentMonths:1,installmentDueDates:['2026-11-10'],installmentDueAmounts:{'2026-11-10':150}};
    expect(calculateGoalPlan(state,costs,today).monthlyInstallment).toBe(150);
    expect(calculateGoalPlan({...state,includeInstallments:false},costs,today).monthlyInstallment).toBe(0);
  });
  it.each([6,12,24])('matches every monthly field of both forecast paths over %i months',months=>{
    const timeline=createFinanceForecast(finance,goals,items,today,months);
    const impact=savingsImpact(finance,goals,items,today,months);
    expect(impact.planned).toEqual(timeline.rows);
    expect(timeline.rows[0]).toMatchObject({month:'2026-11',income:3000,expenses:1110,purchases:33.33,commitments:0});
    expect(timeline.rows[1]).toMatchObject({month:'2026-12',income:6600,expenses:610,purchases:73.33});
    expect(timeline.rows[1].commitments).toBeCloseTo(216.66,8);
    expect(timeline.rows[2].income).toBe(3300);
    expect(timeline.rows[2].expenses).toBe(1110);
    expect(impact.planned[0].commitments).toBe(impact.existing[0].commitments);
    expect(impact.planned[0].purchases-impact.existing[0].purchases).toBeCloseTo(33.33,8);
    timeline.rows.forEach((row,index)=>{
      expect(row.commitments).toBe(timeline.commitmentDetails(row.month,index).reduce((sum,part)=>sum+part.amount,0));
      expect(row.closing).toBe(row.opening+row.income+row.interest-row.expenses-row.commitments-row.purchases);
    });
  });
  it('adds active subscriptions exactly once and obeys the inclusion switch with expense rules',()=>{
    const included=createFinanceForecast(finance,goals,items,today,1,{startMonthOffset:1}).rows[0];
    const excluded=createFinanceForecast({...finance,runway:{...finance.runway,includeSubscriptions:false}},goals,items,today,1,{startMonthOffset:1}).rows[0];
    expect(included.expenses-excluded.expenses).toBe(110);
    expect(excluded.expenses).toBe(500);
    expect(excluded.closing-included.closing).toBeCloseTo(110,8);
  });
  it('preserves total cents across wishlist, list and goal installments',()=>{
    for(const total of [0.01,100,100.01,999.99]) for(const count of [1,3,12]) {
      const amounts=Array.from({length:count},(_,i)=>installmentAmountAt(total,count,i));
      expect(amounts.reduce((sum,value)=>sum+Math.round(value*100),0)).toBe(Math.round(total*100));
    }
    expect([1,2,3].map(offset=>paymentAt(commitment,offset,today))).toEqual([33.33,33.33,33.34]);
    expect(['2026-12','2027-01','2027-02'].map(month=>goalInstallmentAt(goalItem,month))).toEqual([33.33,33.33,33.34]);
    expect(listCommitmentGoalPayments(tracked).map(item=>item.monthlyPayment)).toEqual([150]);
    expect(listCommitmentGoalPayments(commitment).map(item=>item.monthlyPayment)).toEqual([33.33,33.33,33.34]);
  });
  it('shares wishlist selections, excludes bought/unpriced items and retains independent planned costs',()=>{
    const without=createFinanceForecast(finance,goals,items.map(item=>item.id===shopping.id?{...item,purchasePlan:{...shopping.purchasePlan!,enabled:false}}:item),today,3);
    expect(without.rows[0].purchases).toBe(0);
    expect(without.rows[1].purchases).toBe(40);
    expect(createFinanceForecast(finance,goals,[{...shopping,done:true}],today,2).rows[1].purchases).toBe(40);
    expect(purchaseImpactAt({...shopping,price:null},'2026-12','2026-12')).toBe(0);
  });
  it('does not mutate accounts, paid schedules, rules or persisted input data',()=>{
    const input=freeze(structuredClone({finance:activateLedger(finance,'2026-11-01',today),goals,items})), before=JSON.stringify(input);
    createFinanceForecast(input.finance,input.goals,input.items,today,24);
    savingsImpact(input.finance,input.goals,input.items,today,24);
    expect(JSON.stringify(input)).toBe(before);
    assertReconciled(input.finance);
  });
  it('keeps the common anchor correct across year and leap-month boundaries',()=>{
    for(const anchor of [new Date(2026,11,31),new Date(2028,0,31),new Date(2028,1,29)]){
      const rows=createFinanceForecast(finance,goals,items,anchor,6).rows;
      expect(rows[0].month).toBe(monthKey(anchor));
      expect(rows[1].month).toBe(monthKey(anchor,1));
      expect(savingsImpact(finance,goals,items,anchor,6).planned).toEqual(rows);
    }
  });
  it('includes unpaid current-month salary and only unpaid scheduled installments without moving their dates',()=>{
    const currentGoal={...goalItem,startMonth:'2026-11',endMonth:'2027-01'};
    const currentItems=[{...commitment,startMonth:'2026-11'},{...tracked,startMonth:'2026-11',scheduledPayments:[{id:'p',date:'2026-11-10',amountCents:20000}]},shopping];
    const current=createFinanceForecast(finance,{...goals,installmentItems:[currentGoal]},currentItems,today,3);
    const next=createFinanceForecast(finance,{...goals,installmentItems:[currentGoal]},currentItems,today,3,{startMonthOffset:1});
    expect(current.rows[0]).toMatchObject({month:'2026-11',income:3000,expenses:1110,purchases:33.33});
    expect(current.rows[0].commitments).toBeCloseTo(216.66,8);
    expect(current.rows[1].month).toBe('2026-12');
    expect(next.rows[0].month).toBe('2026-12');
    expect(current.rows[1].commitments).toBe(next.rows[0].commitments);
    expect(next.rows[0].commitments).toBeCloseTo(66.66,8);
  });
});
