import {describe,it,expect} from 'vitest';
import {upcomingPayments} from '../../src/utils/upcomingPayments';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE} from '../../src/state/defaults';
import type {SubscriptionItem} from '../../src/types/finance';
import type {ListItem} from '../../src/state/lists';
import {createFinanceForecast} from '../../src/utils/financeForecast';

const now=new Date(2026,10,7,12);
const base={...DEFAULT_FINANCE_STATE,purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},subscriptions:[]};
const goals={...DEFAULT_GOALS_STATE,installmentItems:[]};
const sub=(id:string,date?:string,amount=17):SubscriptionItem=>({id,name:id,amount,billingCycle:'monthly',category:'other',isActive:true,renewalDate:date});
describe('upcoming payments',()=>{
  it('sorts exact dates and counts only the next 30 days, including future-start subscriptions',()=>{
    const finance={...base,subscriptions:[sub('later','2026-12-15'),sub('second','2026-11-22',11),{...sub('first','2026-11-15'),startDate:'2026-11-10'},{...sub('paused','2026-11-12'),isActive:false}]};
    const result=upcomingPayments(finance,goals,[],now);
    expect(result.upcoming.map(p=>[p.name,p.days,p.amount])).toEqual([['first',8,17],['second',15,11]]);
    expect(result.total).toBe(28);expect(result.next?.date).toBe('2026-12-15');
  });
  it('keeps stale renewals overdue instead of silently advancing them',()=>{
    const result=upcomingPayments({...base,subscriptions:[sub('stale','2026-10-15')]},goals,[],now);
    expect(result.overdue).toHaveLength(1);expect(result.upcoming).toHaveLength(0);expect(result.total).toBe(0);
  });
  it('keeps missing and invalid dates out of dated totals and supplies the next later payment',()=>{
    const result=upcomingPayments({...base,subscriptions:[sub('missing'),sub('invalid','2026-02-30'),sub('next','2026-12-15')]},goals,[],now);
    expect(result.undated.map(p=>p.name)).toEqual(['missing','invalid']);expect(result.total).toBe(0);expect(result.next?.name).toBe('next');
  });
  it('respects billing anchor days and counts every occurrence in the window',()=>{
    const result=upcomingPayments({...base,subscriptions:[{...sub('month-end','2026-11-07',5),billingAnchorDay:7}]},goals,[],now);
    expect(result.upcoming.map(p=>p.date)).toEqual(['2026-11-07','2026-12-07']);expect(result.total).toBe(10);
  });
  it('uses unpaid dated installment amounts and separates month-only Lists and Goals',()=>{
    const items:ListItem[]=[{id:'dated',kind:'commitment',name:'Dated',price:100,done:false,startMonth:'2026-11',months:2,scheduledPayments:[{id:'paid',date:'2026-11-08',amountCents:10000},{id:'partial',date:'2026-11-15',amountCents:10000}],paidPayments:{paid:10000,partial:2500}},{id:'monthly',kind:'commitment',name:'Month only',price:50,done:false,startMonth:'2026-11',months:3},{id:'disabled',kind:'commitment',name:'Disabled',price:60,done:true,startMonth:'2026-11',months:3}];
    const withGoals={...goals,installmentItems:[{id:'goal',name:'Goal plan',monthlyPayment:30,startMonth:'2026-11',endMonth:'2027-02'}]};
    const result=upcomingPayments(base,withGoals,items,now);
    expect(result.upcoming.map(p=>p.amount)).toEqual([75]);expect(result.total).toBe(75);
    expect(result.undated.map(p=>p.source)).toEqual(['Lists','Goals']);
    expect(result.commitments).toBe(155);
    expect(result.commitments).toBe(createFinanceForecast(base,withGoals,items,now,1).rows[0].commitments);
  });
  it('shows future month-only schedules without fabricating a date or mutating records',()=>{
    const items:ListItem[]=[{id:'future',kind:'commitment',name:'Future',price:90,done:false,startMonth:'2027-01',months:2}];
    const before=JSON.stringify({base,goals,items});
    const result=upcomingPayments(base,goals,items,now);
    expect(result.undated[0]).toMatchObject({month:'2027-01',amount:90});expect(result.total).toBe(0);expect(result.commitments).toBe(0);
    expect(JSON.stringify({base,goals,items})).toBe(before);
  });
});
