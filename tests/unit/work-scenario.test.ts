import { describe, expect, it } from 'vitest';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '@/src/state/defaults';
import { buildWorkIncome, savedWorkScenario, validateWorkScenario } from '@/src/utils/workScenario';
import { projectWorkingAssets } from '@/src/utils/workingAssetsProjection';
import type { WorkScenarioSettings } from '@/src/utils/workScenario';

const defaults: WorkScenarioSettings = { ...savedWorkScenario(DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE), monthlySalary: 1000 };

describe('work scenario income calendar', () => {
  it('pays one annual bonus in the selected month, using that month’s salary', () => {
    const rows = buildWorkIncome({ ...defaults, bonusMonths: 2, bonusMonth: 12 }, '2027-01', 24);
    expect(rows.filter(row => row.bonus > 0).map(row => row.month)).toEqual(['2027-12', '2028-12']);
    expect(rows.reduce((sum, row) => sum + row.income, 0)).toBe(28000);
  });
  it('stops salary and bonuses during a break, then resumes without losing the saved pay rate', () => {
    const rows = buildWorkIncome({ ...defaults, bonusMonths: 2, bonusMonth: 3, changes: [
      { id: 'stop', kind: 'stop-work', month: '2027-03' }, { id: 'resume', kind: 'resume-work', month: '2027-05' },
    ] }, '2027-01', 12);
    expect(rows.map(row => row.salary)).toEqual([1000, 1000, 0, 0, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]);
    expect(rows[2].bonus).toBe(0);
    expect(rows.reduce((sum, row) => sum + row.income, 0)).toBe(10000);
  });
  it('can start unemployed and begin a new salary with a future job', () => {
    const rows = buildWorkIncome({ ...defaults, employment: 'not-working', changes: [
      { id: 'pay', kind: 'salary', month: '2027-03', value: 2000 }, { id: 'job', kind: 'resume-work', month: '2027-03' },
    ] }, '2027-01', 4);
    expect(rows.map(row => row.income)).toEqual([0, 0, 2000, 2000]);
  });
  it('applies a changed salary and bonus multiplier before a payout, regardless of their list order', () => {
    const changes: WorkScenarioSettings['changes'] = [{ id: 'bonus', kind: 'bonus', month: '2027-12', value: 2 }, { id: 'salary', kind: 'salary', month: '2027-12', value: 2000 }];
    const forward = buildWorkIncome({ ...defaults, changes }, '2027-12', 1);
    const reversed = buildWorkIncome({ ...defaults, changes: [...changes].reverse() }, '2027-12', 1);
    expect(forward[0]).toMatchObject({ salary: 2000, bonus: 4000, income: 6000 });
    expect(reversed).toEqual(forward);
  });
  it('compounds annual raises once per 12 employed months rather than every month', () => {
    const rows = buildWorkIncome({ ...defaults, annualRaisePercent: 10 }, '2027-01', 25);
    expect(rows.slice(0, 12).every(row => row.salary === 1000)).toBe(true);
    expect(rows[12].salary).toBeCloseTo(1100);
    expect(rows[24].salary).toBeCloseTo(1210);
  });
  it('resets the annual raise clock for a new salary or return to work', () => {
    const rows = buildWorkIncome({ ...defaults, annualRaisePercent: 10, changes: [{ id: 'pay', kind: 'salary', month: '2027-07', value: 1500 }] }, '2027-01', 20);
    expect(rows[12].salary).toBe(1500);
    expect(rows[18].salary).toBeCloseTo(1650);
    const resumed = buildWorkIncome({ ...defaults, annualRaisePercent: 10, changes: [
      { id: 'stop', kind: 'stop-work', month: '2027-07' }, { id: 'start', kind: 'resume-work', month: '2028-01' },
    ] }, '2027-01', 25);
    expect(resumed[12].salary).toBe(1000);
    expect(resumed[24].salary).toBeCloseTo(1100);
  });
  it('supports a salary reduction down to zero without negative pay', () => {
    const rows = buildWorkIncome({ ...defaults, annualRaisePercent: -100 }, '2027-01', 24);
    expect(rows[11].salary).toBe(1000);
    expect(rows.slice(12).every(row => row.income === 0)).toBe(true);
  });
  it('rejects conflicting employment changes and invalid dates or amounts', () => {
    const check = (patch: Partial<WorkScenarioSettings>) => validateWorkScenario({ ...defaults, ...patch }, '2027-01', '2076-12');
    expect(check({ changes: [{ id: 'a', kind: 'stop-work', month: '2027-02' }, { id: 'b', kind: 'resume-work', month: '2027-02' }] })).toMatch(/cannot share a month/);
    expect(check({ changes: [{ id: 'a', kind: 'salary', month: '2026-12', value: 500 }] })).toMatch(/Change dates/);
    expect(check({ bonusMonths: 25 })).toMatch(/0 and 24/);
    expect(check({ annualRaisePercent: Number.NaN })).toMatch(/Annual salary/);
    expect(check({ monthlySalary: -1 })).toMatch(/Enter amounts/);
    expect(check({ changes: [{ id: 'a', kind: 'salary', month: '2027-02', value: 500 }, { id: 'b', kind: 'bonus', month: '2027-02', value: 2 }] })).toBeNull();
  });
  it('changes the scenario’s income and expenses without editing source records or double-counting investments', () => {
    const cash = { ...DEFAULT_FINANCE_STATE.holdings[0], balance: 10000, annualRatePercent: 0 };
    const finance = { ...DEFAULT_FINANCE_STATE, holdings: [cash], subscriptions: [], timelinePurchases: [], purchase: { ...DEFAULT_FINANCE_STATE.purchase, isActiveCommitment: false } };
    const goals = { ...DEFAULT_GOALS_STATE, monthlyIncome: 2000, installmentItems: [] };
    const settings = { ...savedWorkScenario(finance, goals), monthlySalary: 3000, bonusMonths: 1, monthlyBaseExpenses: 1000, monthlyHouseholdContribution: 200, monthlyInvestment: 500 };
    const before = structuredClone({ finance, goals, settings });
    const result = projectWorkingAssets(finance, goals, [], finance.holdings, 2, new Date(2026, 10, 7), settings);
    expect(result.points[2]).toMatchObject({ total: 16600, netSalarySaved: 6600, bonusIncome: 3000, cash: 15600, investmentTransfers: 1000, growth: 0 });
    expect({ finance, goals, settings }).toEqual(before);
  });
});
