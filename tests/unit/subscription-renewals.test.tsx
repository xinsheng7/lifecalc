import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RenewalAlertsCard } from '@/src/components/finance/RenewalAlertsCard';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import type { SubscriptionItem } from '@/src/types/finance';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const monthly: SubscriptionItem = {id:'m',name:'Monthly bill',amount:50,billingCycle:'monthly',category:'utilities',isActive:true,renewalDate:'2027-01-31',billingAnchorDay:31};
it('advances monthly billing by one month and preserves the end-of-month anchor',()=>{
  vi.spyOn(window,'confirm').mockReturnValue(true);
  const onRenew=vi.fn();
  render(<RenewalAlertsCard compact calculation={calculateSubscriptionTotals([monthly])} onRenew={onRenew}/>);
  fireEvent.click(screen.getByRole('button',{name:'Mark renewed',exact:true}));
  expect(onRenew).toHaveBeenCalledWith('m','2027-02-28');
});
it('keeps annual renewal behavior and excludes paused bills from totals',()=>{
  vi.spyOn(window,'confirm').mockReturnValue(true);
  const annual={...monthly,id:'a',billingCycle:'annual' as const,amount:120,renewalDate:'2028-02-29'};
  const calculation=calculateSubscriptionTotals([annual,{...monthly,isActive:false}],4,20);
  expect(calculation.monthlyTotal).toBe(10);
  expect(calculation.annualTotal).toBe(120);
  expect(calculation.workHoursPerMonth).toBe(0.5);
  const onRenew=vi.fn();
  render(<RenewalAlertsCard compact calculation={calculation} onRenew={onRenew}/>);
  fireEvent.click(screen.getByRole('button',{name:'Mark renewed',exact:true}));
  expect(onRenew).toHaveBeenCalledWith('a','2029-02-28');
});
it('excludes subscriptions that start in the future until their start date',()=>{
  const future={...monthly,id:'future',startDate:'2999-01-01'};
  const started={...monthly,id:'started',startDate:'2000-01-01'};
  const calculation=calculateSubscriptionTotals([future,started,{...monthly,id:'paused',isActive:false}],4,20);
  expect(calculation.monthlyTotal).toBe(50);
  expect(calculation.activeCount).toBe(1);
  expect(calculation.scheduledCount).toBe(1);
  expect(calculation.upcomingRenewals.map(entry=>entry.item.id)).toEqual(['started']);
});
