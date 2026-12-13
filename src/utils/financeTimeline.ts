import type { TimelinePurchase } from '@/src/types/finance';
import type { TimelineRule } from '@/src/types/finance';
import { applyTimelineRules } from './timelineRules';
export function isTimelinePurchases(value: unknown): value is TimelinePurchase[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every(item => { if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || ids.has(item.id) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 200 || typeof item.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(item.month) || typeof item.amount !== 'number' || !Number.isFinite(item.amount) || item.amount < 0 || item.amount > 999999999.99) return false; ids.add(item.id); return true; });
}
export interface TimelineMonth { month: string; opening: number; income: number; interest: number; expenses: number; commitments: number; purchases: number; investments?:number; closing: number }
export function projectTimeline(input: { opening: number; income: number; incomeForMonth?: (month: string, offset: number) => number; annualRate: number; expenses: number; monthlyInvestment?:number; investmentRecordedThrough?:string; baseExpenses?: number; rules?: TimelineRule[]; purchases: TimelinePurchase[]; commitments: (month: string, offset: number) => number; subscriptions?: (month: string, offset: number) => number; today: Date; months: number; startMonthOffset?: 0 | 1 }): TimelineMonth[] {
  let balance = input.opening;
  // Keep the low-level future-only default for existing callers. Finance's shared
  // forecast explicitly includes the current month unless the user chooses next.
  const startMonthOffset = input.startMonthOffset ?? 1;
  return Array.from({ length: input.months }, (_, index) => {
    const d = new Date(input.today.getFullYear(), input.today.getMonth() + index + startMonthOffset, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const opening = balance;
    const interest = Math.max(0, opening) * (Math.pow(1 + Math.max(0, input.annualRate) / 100, 1 / 12) - 1);
    const commitments = input.commitments(month, index + startMonthOffset);
    const subscriptionExpenses = input.subscriptions?.(month, index + startMonthOffset) ?? 0;
    const purchases = input.purchases.filter(item => item.month === month).reduce((sum, item) => sum + item.amount, 0);
    const adjusted = applyTimelineRules(input.rules ?? [], month, input.income, input.baseExpenses ?? input.expenses);
    const income = input.incomeForMonth?.(month, index + startMonthOffset) ?? adjusted.income;
    const expenses = adjusted.baseExpenses + input.expenses - (input.baseExpenses ?? input.expenses) + subscriptionExpenses;
    const investments=input.investmentRecordedThrough&&month<=input.investmentRecordedThrough?0:Math.max(0,input.monthlyInvestment ?? 0);
    balance = opening + income + interest - expenses - commitments - purchases - investments;
    return { month, opening, income, interest, expenses, commitments, purchases, ...(investments>0?{investments}:{}), closing: balance };
  });
}
