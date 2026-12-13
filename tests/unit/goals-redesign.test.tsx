import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GOALS_STATE, DEFAULT_FINANCE_STATE, DEFAULT_TRAVEL_STATE, normalizeGoalsState } from '@/src/state/defaults';
import { calculateGoalPlan } from '@/src/utils/goalCalculator';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { DEFAULT_COMMUTE_STATE } from '@/src/state/defaults';
import { GoalsPage } from '@/src/views/GoalsPage';
import { ListsPage } from '@/src/views/ListsPage';
import type { GoalsState } from '@/src/types/goals';

const today = new Date('2026-10-11T12:00:00Z');
const state = { ...DEFAULT_GOALS_STATE, syncFinanceSavings: false, goalType: 'custom' as const, startingAmount: 200, targetAmount: 2000, targetDate: '2027-01-11', monthlyIncome: 2000, essentialExpenses: 1000, plannedMonthlyContribution: 700 };
const costs = { monthlySubscriptions: 100, routeAMonthlyCost: 200, routeBMonthlyCost: 100, monthlyInstallment: 300, installmentMonths: 3 };
afterEach(() => { cleanup(); window.localStorage.clear(); vi.useRealTimers(); });

describe('goal projection boundaries', () => {
  it('adds individual installment items only in their inclusive calendar months', () => {
    const installmentItems = [
      { id: 'a', name: 'Phone', monthlyPayment: 100, startMonth: '2026-10', endMonth: '2026-11' },
      { id: 'b', name: 'Laptop', monthlyPayment: 200, startMonth: '2026-11', endMonth: '2026-12' },
    ];
    const plan = calculateGoalPlan({ ...state, monthlyIncome: 2000, essentialExpenses: 0, includeSubscriptions: false, plannedMonthlyContribution: 2000, installmentItems }, { ...costs, routeAMonthlyCost: 0, monthlyInstallment: 0, installmentMonths: 0 }, today);
    expect(plan.monthlyInstallment).toBe(100);
    expect(plan.timeline.slice(0, 4).map(point => point.contribution)).toEqual([1900, 1700, 1800, 2000]);
  });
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
  it('keeps available cash distinct from allocated savings', () => {
    renderGoal({ syncFinanceSavings: true });
    expect(screen.getByRole('heading', { name: 'Cash could cover this goal' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAccessibleName('Goal covered by available cash');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', expect.stringContaining('not allocated'));
    expect(JSON.parse(localStorage.getItem('lifecalc.goals')!).startingAmount).toBe(200);
    expect(JSON.parse(localStorage.getItem('lifecalc.finance')!).holdings).toEqual(DEFAULT_FINANCE_STATE.holdings);
  });
  it('leaves the saved plan intact when reset is cancelled and preserves income and installments on confirmation', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const installmentItems = [{ id: 'phone', name: 'Phone', monthlyPayment: 50, startMonth: '2026-10', endMonth: '2026-12' }];
    renderGoal({ monthlyIncome: 2345, installmentItems });
    const before = localStorage.getItem('lifecalc.goals');
    fireEvent.click(screen.getByRole('button', { name: 'Reset plan' }));
    expect(localStorage.getItem('lifecalc.goals')).toBe(before);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reset plan' }));
    expect(JSON.parse(localStorage.getItem('lifecalc.goals')!)).toMatchObject({ targetAmount: DEFAULT_GOALS_STATE.targetAmount, monthlyIncome: 2345, installmentItems });
    confirm.mockRestore();
  });
  it('totals and filters purchase history, and edits a bought shopping item without changing its type', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(today);
    localStorage.setItem('lifecalc.lists', JSON.stringify([
      { id: 'a', name: 'Monitor', kind: 'history', price: 500, done: true, purchasedOn: '2026-10-01' },
      { id: 'b', name: 'Mouse', kind: 'purchase', price: 100, done: true },
      { id: 'c', name: 'Cable', kind: 'purchase', price: null, done: true },
    ]));
    render(<ListsPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Purchase history' }));
    const panel = screen.getByRole('region', { name: /Purchase history/i });
    expect(within(panel).getByText('RM600.00')).toBeInTheDocument();
    expect(within(panel).getByText(/3 items · 1 without a price/)).toBeInTheDocument();
    expect(within(panel).getByText(/shopping-list price, which may be an estimate/)).toBeInTheDocument();
    expect(within(panel).getByLabelText('Payment status for Monitor')).toHaveValue('');
    fireEvent.change(within(panel).getByLabelText('Payment status for Monitor'), { target: { value: 'paying' } });
    expect(JSON.parse(localStorage.getItem('lifecalc.lists')!).find((item: { id: string }) => item.id === 'a').paymentStatus).toBe('paying');
    fireEvent.change(within(panel).getByLabelText('Period'), { target: { value: 'month' } });
    expect(within(panel).getAllByText('RM500.00')).toHaveLength(2);
    expect(within(panel).queryByText('Mouse')).not.toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText('Period'), { target: { value: 'all' } });
    fireEvent.change(within(panel).getByLabelText('Search purchases'), { target: { value: 'Mouse' } });
    expect(within(panel).getAllByText('RM100.00', { selector: 'strong' })).toHaveLength(2);
    fireEvent.click(within(panel).getByRole('button', { name: 'Edit Mouse' }));
    fireEvent.change(within(panel).getByLabelText('Purchase price (RM)'), { target: { value: '125' } });
    fireEvent.change(within(panel).getByLabelText('Payment status'), { target: { value: 'paid' } });
    fireEvent.change(within(panel).getByLabelText('Note (optional)'), { target: { value: 'Warranty card saved' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Save changes' }));
    expect(JSON.parse(localStorage.getItem('lifecalc.lists')!).find((item: { id: string }) => item.id === 'b')).toMatchObject({ kind: 'purchase', done: true, price: 125, paymentStatus: 'paid', note: 'Warranty card saved' });
    expect(within(panel).getByText('Warranty card saved', { selector: 'p.purchase-history-item-note' })).toBeInTheDocument();
  });
  it('switches Lists sections with keyboard navigation without discarding an unfinished form', () => {
    render(<ListsPage />);
    const listTab = screen.getByRole('tab', { name: 'To-do & shopping' });
    expect(listTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', {name:'+ Add item'}));
    fireEvent.change(screen.getByLabelText('Item name', { exact: true }), { target: { value: 'Draft task' } });
    listTab.focus();
    fireEvent.keyDown(listTab, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Purchase history' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: /Purchase history/i })).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'To-do & shopping' }));
    expect(screen.getByLabelText('Item name', { exact: true })).toHaveValue('Draft task');
  });
  it('calculates a commitment from the total and records purchase history', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(today);
    render(<ListsPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Commitments' }));
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.open = true; } });
    fireEvent.click(screen.getByRole('button', { name: '+ Add', exact: true }));
    fireEvent.change(screen.getByLabelText('Commitment name'), { target: { value: 'Camera' } });
    fireEvent.change(screen.getByLabelText('Total price (RM)'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Number of payments'), { target: { value: '3' } });
    expect(screen.getByRole('dialog', { name: 'Add commitment' }).querySelector('.installment-preview')).toHaveTextContent('RM333.33');
    fireEvent.click(screen.getByRole('button', { name: 'Add commitment' }));
    const savedCommitment = JSON.parse(localStorage.getItem('lifecalc.lists')!).find((item: { name: string }) => item.name === 'Camera');
    expect(savedCommitment.totalPrice).toBe(1000);
    expect(savedCommitment.price).toBe(1000 / 3);
    fireEvent.click(screen.getByRole('tab', { name: 'Purchase history' }));
    const historyPanel = screen.getByRole('region', { name: /Purchase history/i });
    fireEvent.click(within(historyPanel).getByRole('button', { name: '+ Add', exact: true }));
    fireEvent.change(within(historyPanel).getByLabelText('Purchased item name'), { target: { value: 'Coffee machine' } });
    fireEvent.change(within(historyPanel).getByLabelText('Purchase price (RM)'), { target: { value: '250.50' } });
    fireEvent.change(within(historyPanel).getByLabelText('Payment status', { exact: true }), { target: { value: 'paying' } });
    fireEvent.change(within(historyPanel).getByLabelText('Purchase date (optional)'), { target: { value: '2026-09-15' } });
    fireEvent.click(within(historyPanel).getByRole('button', { name: 'Record purchase' }));
    const savedHistory = JSON.parse(localStorage.getItem('lifecalc.lists')!).find((item: { name: string }) => item.name === 'Coffee machine');
    expect(savedHistory).toMatchObject({ kind: 'history', price: 250.5, purchasedOn: '2026-09-15', paymentStatus: 'paying' });
    expect(screen.getByText('Coffee machine')).toBeInTheDocument();
  });
  it('saves individual installments and preserves them in backups', () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(today);
    localStorage.setItem('lifecalc.goals', JSON.stringify(state));
    render(<ListsPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Commitments' }));
    fireEvent.click(screen.getByText(/Advanced installment records|Additional saved installment records/));
    const editor = within(screen.getByText('Individual installments').closest('.goal-installment-items') as HTMLElement);
    fireEvent.click(editor.getByRole('button', {name:'+ Add installment'}));
    fireEvent.change(editor.getByLabelText('Installment name'), { target: { value: 'Laptop' } });
    fireEvent.change(editor.getByLabelText('Installment total price (RM)'), { target: { value: '600' } });
    fireEvent.change(editor.getByLabelText('First payment month'), { target: { value: '2026-10' } });
    fireEvent.change(editor.getByLabelText('Installment number of payments'), { target: { value: '3' } });
    fireEvent.click(editor.getByRole('button', { name: 'Add installment' }));
    expect(screen.getByText(/RM200.00\/month · Oct 2026 – Dec 2026/)).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem('lifecalc.goals')!);
    expect(normalizeGoalsState(saved).installmentItems).toEqual(saved.installmentItems);
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, saved);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).goals?.installmentItems).toEqual(saved.installmentItems);
  });
  it('uses list commitments and supports individual exclusions without changing saved records', () => {
    localStorage.setItem('lifecalc.lists', JSON.stringify([{ id: 'laptop', name: 'Laptop', kind: 'commitment', price: 250, done: false, startMonth: '2026-10', months: 2 }]));
    renderGoal({ syncFinanceExpenses: false, monthlyIncome: 5000, installmentItems: [{ id: 'phone', name: 'Phone', monthlyPayment: 100, startMonth: '2026-10', endMonth: '2026-12' }] });
    fireEvent.click(screen.getByText('Choose subscriptions and commitments'));
    expect(screen.getByText(/Installments · first period/).nextElementSibling).toHaveTextContent('RM350.00');
    fireEvent.click(screen.getByLabelText(/Laptop · RM250.00\/month/));
    expect(screen.getByText(/Installments · first period/).nextElementSibling).toHaveTextContent('RM100.00');
    const beforeSubscriptions = screen.getByText('Subscriptions', { selector: 'dt' }).nextElementSibling!.textContent;
    fireEvent.click(screen.getByLabelText(/Home Fiber Broadband/));
    expect(screen.getByText('Subscriptions', { selector: 'dt' }).nextElementSibling!.textContent).not.toBe(beforeSubscriptions);
    const saved = JSON.parse(localStorage.getItem('lifecalc.goals')!);
    expect(saved.excludedCommitmentIds).toEqual(['list:laptop']);
    expect(saved.excludedSubscriptionIds).toContain('sub-1');
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, saved);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).goals?.excludedCommitmentIds).toEqual(['list:laptop']);
    expect(JSON.parse(localStorage.getItem('lifecalc.lists')!)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reset plan' }));
    expect(JSON.parse(localStorage.getItem('lifecalc.goals')!).installmentItems).toHaveLength(1);
  });
  it('edits cash-flow amounts, recalculates capacity and restores linked sources', () => {
    renderGoal({ syncFinanceExpenses: false, includeSubscriptions: true, includeInstallments: true });
    fireEvent.click(screen.getByText('Edit cash-flow amounts'));
    fireEvent.change(screen.getByLabelText('Income per month'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Essentials per month'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Subscriptions per month'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Installments per month'), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText('Installment periods remaining'), { target: { value: '3' } });
    expect(screen.getByText('Net monthly capacity').nextElementSibling).toHaveTextContent('RM3,600.00');
    const saved = JSON.parse(localStorage.getItem('lifecalc.goals')!);
    expect(normalizeGoalsState(saved).cashflowOverrides).toMatchObject({ subscriptions: 100, installment: 300, installmentMonths: 3 });
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, saved);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).goals?.cashflowOverrides).toEqual(saved.cashflowOverrides);
    fireEvent.click(screen.getAllByRole('button', { name: 'Use Finance' })[0]);
    expect(JSON.parse(localStorage.getItem('lifecalc.goals')!).cashflowOverrides.subscriptions).toBeUndefined();
  });
  it('supports an unknown deadline, preserves it, and allows setting a date later', () => {
    renderGoal({ monthlyIncome: 10000 });
    fireEvent.click(screen.getByRole('button', { name: "I don't know the target date" }));
    expect(screen.getByRole('heading', { name: 'No target date' })).toBeInTheDocument();
    expect(screen.getByText(/At your current savings pace/)).toBeInTheDocument();
    expect(screen.queryByText(/Projected shortfall at target/)).not.toBeInTheDocument();
    expect(normalizeGoalsState(JSON.parse(localStorage.getItem('lifecalc.goals')!)).targetDate).toBe('');
    fireEvent.change(screen.getByLabelText('Target date'), { target: { value: '2028-03-01' } });
    expect(screen.getByLabelText('Target date')).toHaveValue('2028-03-01');
  });
  it('retains an unknown deadline through backup and restore', () => {
    const noDeadline = { ...state, targetDate: '' };
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, noDeadline);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).goals?.targetDate).toBe('');
  });
  it('uses Finance liquid cash when enabled and restores the saved allocation when disabled', () => {
    renderGoal();
    expect(screen.getByLabelText('Already saved')).toHaveValue(200);
    fireEvent.click(screen.getByLabelText(/Follow Finance liquid cash/));
    expect(screen.getByText(/Following Finance liquid cash/)).toBeInTheDocument();
    expect(screen.getByText('Finance liquid cash · not reserved')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    fireEvent.click(screen.getByLabelText(/Follow Finance liquid cash/));
    expect(screen.getByLabelText('Already saved')).toHaveValue(200);
  });
  it('follows Finance expenses when enabled and restores the separate Goals amount when disabled', () => {
    renderGoal({ syncFinanceExpenses: false });
    expect(screen.getByLabelText('Essential monthly expenses')).toHaveValue(1000);
    fireEvent.click(screen.getByLabelText(/Follow Finance runway expenses/));
    expect(screen.getByText('Following Finance runway expenses.')).toBeInTheDocument();
    expect(screen.getByText('Essentials').nextElementSibling).toHaveTextContent('RM3,500.00');
    fireEvent.click(screen.getByLabelText(/Follow Finance runway expenses/));
    expect(screen.getByLabelText('Essential monthly expenses')).toHaveValue(1000);
  });
  it('preserves legacy separate expenses when the sync setting is missing', () => {
    const legacy = { ...state };
    delete legacy.syncFinanceExpenses;
    expect(normalizeGoalsState(legacy).syncFinanceExpenses).toBe(false);
  });
  it('separates a completed goal from a cash flow warning and caps visual progress', () => {
    renderGoal({ startingAmount: 2500, monthlyIncome: 0 });
    expect(screen.getByRole('heading', { name: 'Fully funded today' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('progressbar')).toHaveAccessibleName('Goal funded today');
    expect(screen.getByText('RM500.00 excess allocated')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Monthly deficit');
    expect(screen.getByRole('status')).toHaveTextContent('your goal remains funded');
    expect(screen.queryByRole('heading', { name: 'Compare commute savings' })).not.toBeInTheDocument();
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
