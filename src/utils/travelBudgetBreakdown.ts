import type { TripBudgetCalculation } from '@/src/types/travel';

export type PlannedExpenseCategory = Exclude<keyof TripBudgetCalculation['percentages'], 'contingency'>;

/** Presentation breakdown of planned spending; the budget's buffer and totals stay unchanged. */
export function getPlannedExpenseBreakdown(calculation: TripBudgetCalculation) {
  const categories = [
    ['transport', 'Transport', calculation.transportCostMyr],
    ['stay', 'Accommodation', calculation.accommodationCostMyr],
    ['food', 'Food & daily', calculation.foodCostMyr],
    ['activities', 'Activities', calculation.activitiesCostMyr],
    ['shopping', 'Shopping & other', calculation.shoppingMiscCostMyr],
  ] as const;
  return categories.map(([key, name, amount]) => ({
    key, name, amount,
    percentage: calculation.subtotalCostMyr > 0 ? amount / calculation.subtotalCostMyr * 100 : 0,
  }));
}
