import type { FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';

export type EmploymentStatus = 'employed' | 'not-working';
export type WorkScenarioChange = { id: string; month: string } & (
  { kind: 'salary' | 'bonus'; value: number } | { kind: 'stop-work' | 'resume-work' }
);
export interface WorkScenarioSettings {
  employment: EmploymentStatus;
  monthlySalary: number;
  annualRaisePercent: number;
  bonusMonths: number;
  bonusMonth: number;
  monthlyBaseExpenses: number;
  monthlyHouseholdContribution: number;
  monthlyInvestment: number;
  includeSubscriptions: boolean;
  changes: WorkScenarioChange[];
}

export function savedWorkScenario(finance: FinanceState, goals: GoalsState): WorkScenarioSettings {
  return { employment: 'employed', monthlySalary: goals.monthlyIncome, annualRaisePercent: 0,
    bonusMonths: 0, bonusMonth: 12, monthlyBaseExpenses: finance.runway.monthlyBaseExpenses,
    monthlyHouseholdContribution: finance.runway.monthlyHouseholdContribution ?? 0,
    monthlyInvestment: finance.runway.monthlyInvestment ?? 0, includeSubscriptions: finance.runway.includeSubscriptions, changes: [] };
}

export function validateWorkScenario(value: WorkScenarioSettings, firstMonth: string, lastMonth: string): string | null {
  const money = (amount: number) => Number.isFinite(amount) && amount >= 0 && amount <= 999999999.99;
  if (!['employed', 'not-working'].includes(value.employment)) return 'Choose a valid employment status.';
  if (![value.monthlySalary, value.monthlyBaseExpenses, value.monthlyHouseholdContribution, value.monthlyInvestment].every(money)) return 'Enter amounts between RM0 and RM999,999,999.99.';
  if (!Number.isFinite(value.annualRaisePercent) || value.annualRaisePercent < -100 || value.annualRaisePercent > 100) return 'Annual salary adjustment must be between −100% and 100%.';
  if (!Number.isFinite(value.bonusMonths) || value.bonusMonths < 0 || value.bonusMonths > 24) return 'Annual bonus must be between 0 and 24 months of salary.';
  if (!Number.isInteger(value.bonusMonth) || value.bonusMonth < 1 || value.bonusMonth > 12) return 'Choose a valid bonus payout month.';
  if (value.changes.length > 50) return 'Use up to 50 scheduled changes.';
  const dates = new Set<string>(), ids = new Set<string>();
  for (const change of value.changes) {
    if (!change.id || ids.has(change.id)) return 'Each scheduled change needs a unique identifier.';
    ids.add(change.id);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(change.month) || change.month < firstMonth || change.month > lastMonth) return `Change dates must be between ${firstMonth} and ${lastMonth}.`;
    const category = change.kind === 'stop-work' || change.kind === 'resume-work' ? 'employment' : change.kind;
    const key = `${change.month}:${category}`;
    if (dates.has(key)) return 'Use one change of each type per month; stopping and resuming work cannot share a month.';
    dates.add(key);
    if (!['salary', 'bonus', 'stop-work', 'resume-work'].includes(change.kind)) return 'Choose a valid scheduled change.';
    if (change.kind === 'salary' && !money(change.value)) return 'Scheduled salaries must be between RM0 and RM999,999,999.99.';
    if (change.kind === 'bonus' && (!Number.isFinite(change.value) || change.value < 0 || change.value > 24)) return 'Scheduled bonuses must be between 0 and 24 months of salary.';
  }
  return null;
}

/** Employment and pay changes take effect before that month's salary and bonus. */
export function buildWorkIncome(settings: WorkScenarioSettings, firstMonth: string, months: number) {
  const [year, month] = firstMonth.split('-').map(Number);
  let employed = settings.employment === 'employed', salary = settings.monthlySalary;
  let bonusMonths = settings.bonusMonths, employedMonthsAtSalary = 0;
  return Array.from({ length: months }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 + index, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    for (const change of settings.changes.filter(change => change.month === key)) {
      if (change.kind === 'salary') { salary = change.value; employedMonthsAtSalary = 0; }
      else if (change.kind === 'bonus') bonusMonths = change.value;
      else if (change.kind === 'stop-work') { employed = false; employedMonthsAtSalary = 0; }
      else if (change.kind === 'resume-work') { employed = true; employedMonthsAtSalary = 0; }
    }
    if (employed && employedMonthsAtSalary >= 12) { salary *= 1 + settings.annualRaisePercent / 100; employedMonthsAtSalary = 0; }
    const paidSalary = employed ? salary : 0;
    const bonus = employed && date.getUTCMonth() + 1 === settings.bonusMonth ? salary * bonusMonths : 0;
    if (employed) employedMonthsAtSalary++;
    return { month: key, employment: employed ? 'employed' as const : 'not-working' as const, salary: paidSalary, bonus, bonusMonths, income: paidSalary + bonus };
  });
}
