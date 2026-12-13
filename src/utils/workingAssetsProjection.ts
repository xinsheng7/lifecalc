import type { CashHolding, FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import type { ListItem } from '@/src/state/lists';
import { buildWorkIncome, savedWorkScenario, validateWorkScenario } from './workScenario';
import type { WorkScenarioSettings } from './workScenario';
import { monthKey } from './plannedPurchaseForecast';
import { createFinanceForecast } from './financeForecast';
import { calculatePortfolioBalance, calculatePortfolioFutureValue, getLiquidHoldings } from './yieldCalculator';

export interface WorkingAssetsPoint {
  months: number;
  month: string;
  total: number;
  cash: number;
  otherAssets: number;
  investmentTransfers: number;
  netSalarySaved: number;
  growth: number;
  bonusIncome: number;
}

/** A read-only work/income scenario. Investments move between assets once. */
export function projectWorkingAssets(
  finance: FinanceState,
  goals: GoalsState,
  items: ListItem[],
  holdings: CashHolding[],
  months: number,
  today = new Date(),
  settings?: WorkScenarioSettings | null,
) {
  const horizon = Math.min(600, Math.max(0, Math.floor(Number.isFinite(months) ? months : 0)));
  const effectiveSettings = settings ?? savedWorkScenario(finance, goals);
  const firstMonth = monthKey(today, 1);
  const error = validateWorkScenario(effectiveSettings, firstMonth, monthKey(today, 600));
  if (error) throw new Error(error);
  const incomeSchedule = buildWorkIncome(effectiveSettings, firstMonth, horizon);
  const incomeByMonth = new Map(incomeSchedule.map(row => [row.month, row.income]));
  const scenario = { ...finance, holdings, timelineRules: [], runway: { ...finance.runway,
    monthlyBaseExpenses: effectiveSettings.monthlyBaseExpenses,
    monthlyHouseholdContribution: effectiveSettings.monthlyHouseholdContribution,
    monthlyInvestment: effectiveSettings.monthlyInvestment,
    includeSubscriptions: effectiveSettings.includeSubscriptions } };
  const forecast = createFinanceForecast(scenario, goals, items, today, horizon, { startMonthOffset: 1, incomeForMonth: month => incomeByMonth.get(month) ?? 0 });
  const liquidIds = new Set(getLiquidHoldings(holdings).map(holding => holding.id));
  const otherHoldings = holdings.filter(holding => !liquidIds.has(holding.id));
  const startingAssets = calculatePortfolioBalance(holdings);
  const startingMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  let netSalarySaved = 0;
  let bonusIncome = 0;
  let investmentTransfers = 0;
  const points: WorkingAssetsPoint[] = [{ months: 0, month: startingMonth, total: startingAssets,
    cash: forecast.opening, otherAssets: calculatePortfolioBalance(otherHoldings), investmentTransfers: 0, netSalarySaved: 0, growth: 0, bonusIncome: 0 }];
  for (const [index, row] of forecast.rows.entries()) {
    const elapsedMonths = index + 1;
    const target = new Date(Date.UTC(today.getFullYear(), today.getMonth() + elapsedMonths + 1, 0));
    target.setUTCDate(Math.min(today.getDate(), target.getUTCDate()));
    const asOf = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const days = (target.getTime() - asOf) / 86_400_000;
    bonusIncome += incomeSchedule[index].bonus;
    netSalarySaved += row.income - row.expenses - row.commitments - row.purchases;
    investmentTransfers += row.investments ?? 0;
    // Existing stock market values and future investment principal earn no invented return.
    // FD maturity and existing EPF dividend assumptions retain the shared account rules.
    const otherAssets = calculatePortfolioFutureValue(otherHoldings, days, elapsedMonths, today);
    const total = row.closing + otherAssets + investmentTransfers;
    points.push({ months: elapsedMonths, month: row.month, total, cash: row.closing, otherAssets,
      investmentTransfers, netSalarySaved, growth: total - startingAssets - netSalarySaved, bonusIncome });
  }
  return { startingAssets, points, firstMonth: forecast.rows[0], annualCashRate: forecast.rate, settings: effectiveSettings, incomeSchedule };
}
