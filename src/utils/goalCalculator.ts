import { goalInstallmentAt } from './goalInstallments';
import type { GoalPlanResult, GoalsState, GoalTimelinePoint } from '@/src/types/goals';

interface GoalPlanCosts {
  monthlySubscriptions: number;
  routeAMonthlyCost: number;
  routeBMonthlyCost: number;
  monthlyInstallment: number;
  installmentMonths: number;
  /** Actual remaining due dates from Finance; legacy callers can supply only a month count. */
  installmentDueDates?: string[];
  installmentDueAmounts?: Record<string, number>;
}

function safeNumber(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

function addMonthsClamped(date: Date, months: number): Date {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return target;
}

function calendarMonthsUntil(targetDate: Date | null, today: Date): number {
  if (!targetDate || targetDate.getTime() <= today.getTime()) return 0;
  const monthDifference = (targetDate.getUTCFullYear() - today.getUTCFullYear()) * 12
    + targetDate.getUTCMonth() - today.getUTCMonth();
  // Count only scheduled contributions on or before the target, including clamped month ends.
  return Math.max(0, monthDifference - (addMonthsClamped(today, monthDifference) > targetDate ? 1 : 0));
}

function installmentForMonth(state: GoalsState, costs: GoalPlanCosts, month: number, today: Date): number {
  if (!state.includeInstallments) return 0;
  const calendarMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + month - 1, 1)).toISOString().slice(0, 7);
  const itemsTotal = (state.installmentItems ?? []).reduce((sum, item) => sum + goalInstallmentAt(item,calendarMonth), 0);
  if (costs.installmentDueDates) {
    const start = addMonthsClamped(today, month - 1).toISOString().slice(0, 10);
    const end = addMonthsClamped(today, month).toISOString().slice(0, 10);
    const payments = costs.installmentDueDates.filter(date => (month === 1 ? date >= start : date > start) && date <= end);
    return itemsTotal + payments.reduce((sum,date)=>sum+safeNumber(costs.installmentDueAmounts?.[date] ?? costs.monthlyInstallment),0);
  }
  return itemsTotal + (month <= Math.max(0, Math.round(costs.installmentMonths)) ? safeNumber(costs.monthlyInstallment) : 0);
}

function formatTimelineLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-MY', { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(date);
}

function monthlyContribution(
  state: GoalsState,
  costs: GoalPlanCosts,
  month: number,
  routeChoice: GoalsState['commuteChoice'],
  today: Date,
): number {
  const subscriptions = state.includeSubscriptions ? safeNumber(costs.monthlySubscriptions) : 0;
  const commute = routeChoice === 'routeA'
    ? safeNumber(costs.routeAMonthlyCost)
    : safeNumber(costs.routeBMonthlyCost);
  const installment = installmentForMonth(state, costs, month, today);
  const available = safeNumber(state.monthlyIncome) - safeNumber(state.essentialExpenses)
    - subscriptions - commute - installment;
  return Math.max(0, Math.min(safeNumber(state.plannedMonthlyContribution), available));
}

export function calculateGoalPlan(
  state: GoalsState,
  costs: GoalPlanCosts,
  today = new Date(),
  routeChoice = state.commuteChoice,
): GoalPlanResult {
  const normalizedToday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const targetAmount = safeNumber(state.targetAmount);
  const startingAmount = safeNumber(state.startingAmount);
  const subscriptions = state.includeSubscriptions ? safeNumber(costs.monthlySubscriptions) : 0;
  const monthlyCommute = routeChoice === 'routeA'
    ? safeNumber(costs.routeAMonthlyCost)
    : safeNumber(costs.routeBMonthlyCost);
  const monthlyInstallment = installmentForMonth(state, costs, 1, normalizedToday);
  const availableThisMonth = safeNumber(state.monthlyIncome) - safeNumber(state.essentialExpenses)
    - subscriptions - monthlyCommute - monthlyInstallment;
  const safeContributionThisMonth = monthlyContribution(state, costs, 1, routeChoice, normalizedToday);
  const targetDate = parseIsoDate(state.targetDate);
  const monthsUntilTarget = calendarMonthsUntil(targetDate, normalizedToday);
  const remaining = Math.max(0, targetAmount - startingAmount);
  const requiredMonthlyContribution = monthsUntilTarget > 0 ? remaining / monthsUntilTarget : remaining;

  let balance = startingAmount;
  let projectedAtTarget = startingAmount;
  let completionMonth: number | null = targetAmount > 0 && balance >= targetAmount ? 0 : null;
  const timeline: GoalTimelinePoint[] = [];

  for (let month = 1; month <= 600; month += 1) {
    const contribution = monthlyContribution(state, costs, month, routeChoice, normalizedToday);
    const startingBalance = balance;
    balance += contribution;
    if (month <= 12) {
      timeline.push({
        month,
        date: addMonthsClamped(normalizedToday, month).toISOString().slice(0, 10),
        label: formatTimelineLabel(addMonthsClamped(normalizedToday, month)),
        startingBalance,
        balance,
        contribution,
        progressPercent: targetAmount > 0 ? Math.min(100, (balance / targetAmount) * 100) : 0,
      });
    }
    if (month === monthsUntilTarget) projectedAtTarget = balance;
    if (completionMonth === null && targetAmount > 0 && balance >= targetAmount) completionMonth = month;
  }

  if (monthsUntilTarget > 600) {
    const steadyContribution = monthlyContribution(state, costs, 601, routeChoice, normalizedToday);
    projectedAtTarget = balance + steadyContribution * (monthsUntilTarget - 600);
  }
  if (completionMonth === null && targetAmount > 0) {
    const steadyContribution = monthlyContribution(state, costs, 601, routeChoice, normalizedToday);
    if (steadyContribution > 0) {
      completionMonth = 600 + Math.ceil(Math.max(0, targetAmount - balance) / steadyContribution);
    }
  }

  if (monthsUntilTarget === 0) projectedAtTarget = startingAmount;
  const surplusOrShortfall = projectedAtTarget - targetAmount;
  const completionDate = completionMonth === null
    ? null
    : addMonthsClamped(normalizedToday, completionMonth).toISOString().slice(0, 10);

  return {
    monthlySubscriptions: subscriptions,
    monthlyCommute,
    monthlyInstallment,
    availableThisMonth,
    affordableContributionThisMonth: Math.max(0, availableThisMonth),
    safeContributionThisMonth,
    requiredMonthlyContribution,
    monthsUntilTarget,
    projectedAtTarget,
    surplusOrShortfall,
    isOnTrack: targetAmount > 0 && surplusOrShortfall >= -0.005,
    completionMonth,
    completionDate,
    timeline,
  };
}
