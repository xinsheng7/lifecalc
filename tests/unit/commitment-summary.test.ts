import { expect, it } from 'vitest';
import { commitmentSummary } from '@/src/utils/commitmentSummary';
import type { ListItem } from '@/src/state/lists';
const item: ListItem = { id:'i',name:'Phone',kind:'commitment',price:100,done:false,months:6,startMonth:'2026-11' };
it('uses inclusive monthly schedule boundaries without inventing paid records',()=>{
  expect(commitmentSummary(item,new Date(2026,10,6))).toEqual({count:6,end:'2027-04',tracked:false});
  expect(commitmentSummary(item,new Date(2026,11,6)).count).toBe(5);
  expect(commitmentSummary(item,new Date(2026,9,6)).count).toBe(6);
  expect(commitmentSummary(item,new Date(2027,4,1)).count).toBe(0);
});
it('takes actual tracked dates and unpaid installments as the source of truth',()=>{
  const tracked={...item,scheduledPayments:[{id:'p1',date:'2026-12-01',amountCents:10000},{id:'p2',date:'2027-03-01',amountCents:10000}],paidPayments:{p1:10000,p2:5000}};
  expect(commitmentSummary(tracked)).toEqual({count:1,end:'2027-03',tracked:true});
  expect(commitmentSummary({...tracked,done:true}).count).toBe(0);
});
