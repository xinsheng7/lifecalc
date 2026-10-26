import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GOALS_STATE, DEFAULT_FINANCE_STATE, DEFAULT_TRAVEL_STATE, normalizeGoalsState } from '@/src/state/defaults';
import { calculateGoalPlan } from '@/src/utils/goalCalculator';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import { GoalsPage } from '@/src/views/GoalsPage';
import type { GoalsState } from '@/src/types/goals';

const today = new Date('2026-10-11T12:00:00Z');
const state = { ...DEFAULT_GOALS_STATE, goalType: 'custom' as const, startingAmount: 200, targetAmount: 2000, targetDate: '2027-01-11', monthlyIncome: 2000, essentialExpenses: 1000, plannedMonthlyContribution: 700 };
const costs = { monthlySubscriptions: 100, routeAMonthlyCost: 200, routeBMonthlyCost: 100, monthlyInstallment: 300, installmentMonths: 3 };
afterEach(() => { cleanup(); window.localStorage.clear(); vi.useRealTimers(); });

describe('goal projection boundaries', () => {
  it('keeps a funded goal complete even when future capacity is negative', () => {
    const plan = calculateGoalPlan({ ...state, startingAmount: 2500, monthlyIncome: 0 }, costs, today);
    expect(plan).toMatchObject({ isOnTrack: true, completionMonth: 0, completionDate: '2026-10-11', affordableContributionThisMonth: 0, safeContributionThisMonth: 0, projectedAtTarget: 2500 });
    expect(plan.availableThisMonth).toBe(-1600);
    expect(plan.timeline.every(point => point.balance === 2500)).toBe(true);
  });
  it('adds each monthly deposit exactly once after the opening balance', () => {
    const plan = calculateGoalPlan(state, costs, today);
    expect(plan.timeline[0]).toMatchObject({ date: '2026-11-11', startingBalance: 200, contribution: 400, balance: 600 });
    expect(plan.timeline[2].balance).toBe(1400);
    expect(plan.timeline[3]).toMatchObject({ startingBalance: 1400, contribution: 700, balance: 2100 });
    expect(plan.projectedAtTarget).toBe(1400);
    expect(plan.completionDate).toBe('2027-02-11');
  });
  it.each(['2026-10-10', '2026-10-11', '2026-11-10'])('does not count a future deposit before target %s', targetDate => {
    const plan = calculateGoalPlan({ ...state, targetDate }, costs, today);
    expect(plan).toMatchObject({ monthsUntilTarget: 0, projectedAtTarget: 200, isOnTrack: false });
  });
  it('counts a deposit on a clamped month-end date but not the day before', () => {
    const jan31 = new Date('2028-01-31T00:00:00Z');
    expect(calculateGoalPlan({ ...state, targetDate: '2028-02-29' }, costs, jan31).monthsUntilTarget).toBe(1);
    expect(calculateGoalPlan({ ...state, targetDate: '2028-02-28' }, costs, jan31).monthsUntilTarget).toBe(0);
  });
  it('waits for actual future payments and releases capacity after the last due date', () => {
    const plan = calculateGoalPlan(state, { ...costs, installmentDueDates: ['2026-12-11', '2027-01-11', '2027-02-11'] }, today);
    expect(plan.monthlyInstallment).toBe(0);
    expect(plan.timeline.slice(0, 5).map(point => point.contribution)).toEqual([700, 400, 400, 400, 700]);
    const excluded = calculateGoalPlan({ ...state, includeInstallments: false, includeSubscriptions: false }, costs, today);
    expect(excluded.safeContributionThisMonth).toBe(700);
  });
  it('counts a payment on today once and never recounts a period boundary', () => {
    const plan = calculateGoalPlan(state, { ...costs, installmentDueDates: ['2026-10-11', '2026-11-11', '2026-12-11'] }, today);
    expect(plan.timeline.slice(0, 3).map(point => point.contribution)).toEqual([100, 400, 700]);
  });
  it('keeps affordable capacity separate from a smaller planned deposit', () => {
    const plan = calculateGoalPlan({ ...state, plannedMonthlyContribution: 50 }, costs, today);
    expect(plan.affordableContributionThisMonth).toBe(400);
    expect(plan.safeContributionThisMonth).toBe(50);
  });
  it('preserves equal completion dates when a goal is already funded or the plan caps savings', () => {
    for (const startingAmount of [200, 2500]) {
      const capped = { ...state, startingAmount, plannedMonthlyContribution: 50 };
      const current = calculateGoalPlan(capped, costs, today);
      const other = calculateGoalPlan(capped, costs, today, 'routeB');
      expect(other.completionDate).toBe(current.completionDate);
      expect(other.timeline[11].balance).toBe(current.timeline[11].balance);
      expect(other.availableThisMonth - current.availableThisMonth).toBe(100);
    }
  });
});

function renderGoal(update: Partial<GoalsState> = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(today);
  localStorage.setItem('lifecalc.goals', JSON.stringify({ ...state, ...update }));
  localStorage.setItem('lifecalc.finance', JSON.stringify(DEFAULT_FINANCE_STATE));
  return render(<GoalsPage />);
}

describe('goal planner interactions and saved data', () => {
  it('separates a completed goal from a cash flow warning and caps visual progress', () => {
    renderGoal({ startingAmount: 2500, monthlyIncome: 0 });
    expect(screen.getByRole('heading', { name: 'Fully funded today' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('progressbar')).toHaveAccessibleName('Goal funded today');
    expect(screen.getByText('RM500.00 excess allocated')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Monthly deficit');
    expect(screen.getByRole('status')).toHaveTextContent('your goal remains funded');
    expect(screen.getByText(/funded today on either route/)).toBeInTheDocument();
    expect(screen.queryByText(/Projected completion:/)).not.toBeInTheDocument();
  });
  it('uses the affordable amount only on request and preserves the target and allocation', () => {
    renderGoal();
    const savedBefore = JSON.parse(localStorage.getItem('lifecalc.goals')!);
    fireEvent.click(screen.getByRole('button', { name: 'Use affordable amount' }));
    const saved = JSON.parse(localStorage.getItem('lifecalc.goals')!);
    expect(saved.targetAmount).toBe(savedBefore.targetAmount);
    expect(saved.startingAmount).toBe(200);
    expect(Number(screen.getByLabelText('Planned monthly savings').getAttribute('value'))).toBe(saved.plannedMonthlyContribution);
    expect(saved.plannedMonthlyContribution).not.toBe(savedBefore.plannedMonthlyContribution);
    expect(normalizeGoalsState(saved)).toEqual(saved);
  });
  it('never automatically adds Finance liquid cash, and copying replaces the allocation', () => {
    renderGoal();
    expect(screen.getByLabelText('Already saved')).toHaveValue(200);
    expect(screen.getByLabelText('Already saved')).toHaveAccessibleDescription(/allocated to this goal/);
    fireEvent.click(screen.getByRole('button', { name: 'Copy liquid balance' }));
    expect(screen.getByLabelText('Already saved')).toHaveValue(45000);
    expect(JSON.parse(localStorage.getItem('lifecalc.finance')!)).toEqual(DEFAULT_FINANCE_STATE);
  });
  it('preserves all presets and supports manual overrides with explicit module refresh', () => {
    renderGoal();
    fireEvent.click(screen.getByRole('button', { name: /Purchase.*Use your Finance purchase/ }));
    expect(screen.getByLabelText('Target amount')).toHaveValue(DEFAULT_FINANCE_STATE.purchase.price);
    expect(screen.getByText('Matches Finance purchase')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Target amount'), { target: { value: '1000' } });
    expect(screen.getByText('Manual target override')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use Finance purchase amount' }));
    expect(screen.getByLabelText('Target amount')).toHaveValue(DEFAULT_FINANCE_STATE.purchase.price);
    fireEvent.click(screen.getByRole('button', { name: /Vacation.*Use your active Travel budget/ }));
    expect(screen.getByLabelText('Target amount')).toHaveValue(calculateTripBudget(DEFAULT_TRAVEL_STATE.budget).totalTripCostMyr);
    fireEvent.click(screen.getByRole('button', { name: /Emergency fund.*Use your runway target/ }));
    expect(screen.getByText('Matches Finance runway')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Custom.*Plan any target amount/ }));
    expect(screen.getByLabelText('Goal name')).toBeInTheDocument();
  });
  it('distinguishes today from the first deposit and exposes every monthly value', () => {
    renderGoal({ includeSubscriptions: false, includeInstallments: false });
    expect(screen.getByLabelText('Target date', { exact: true })).toHaveAccessibleDescription('11 Jan 2027');
    const forecast = screen.getByRole('region', { name: 'Your goal savings balance' });
    expect(within(forecast).getByText('Allocated today')).toBeInTheDocument();
    const selector = within(forecast).getByRole('slider');
    expect(selector).toHaveAttribute('aria-valuetext', 'Today: RM200.00');
    fireEvent.change(selector, { target: { value: '1' } });
    expect(selector.getAttribute('aria-valuetext')).toMatch(/^11 Nov 2026:/);
    expect(within(forecast).getByText('End of period')).toBeInTheDocument();
    expect(within(forecast).getAllByRole('row')).toHaveLength(14);
    expect(within(forecast).getByText(/Interest and withdrawals are excluded/)).toBeInTheDocument();
  });
});
