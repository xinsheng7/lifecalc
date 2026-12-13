import type { FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import type { ListItem } from '@/src/state/lists';
import { createFinanceForecast } from './financeForecast';
export { monthKey, purchaseImpactAt } from './plannedPurchaseForecast';

/** Same current-month default, rules and sources as Balance Timeline. */
export function savingsImpact(finance: FinanceState, goals: GoalsState, items: ListItem[], today: Date, months: number) {
  const baseline=createFinanceForecast(finance,goals,items,today,months,{commitments:false,shopping:false});
  const existing=createFinanceForecast(finance,goals,items,today,months,{shopping:false});
  const planned=createFinanceForecast(finance,goals,items,today,months);
  return { opening:planned.opening, expenses:planned.expenses,
    existingNow:existing.rows[0]?.commitments??0,
    shoppingNow:(planned.rows[0]?.purchases??0)-(existing.rows[0]?.purchases??0),
    baseline:baseline.rows,existing:existing.rows,planned:planned.rows };
}
