import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { projectWorkingAssets } from '@/src/utils/workingAssetsProjection';
import type { CashHolding, FinanceState, ProjectionPeriod } from '@/src/types/finance';

const today = new Date(2026, 10, 7);
const cash: CashHolding = { id: 'cash', name: 'Cash', balance: 10000, annualRatePercent: 0, isEpf: false, fixedDepositTenureMonths: null };
const finance: FinanceState = { ...DEFAULT_FINANCE_STATE, holdings: [cash,
  { ...cash, id: 'shares', name: 'Shares', balance: 5000, isStock: true, recurringInvestment: true, investedCapital: 4000 },
  { ...cash, id: 'epf', name: 'EPF', balance: 1000, isEpf: true },
  { ...cash, id: 'fd', name: 'FD', balance: 2000, fixedDepositTenureMonths: 6 },
], subscriptions: [], timelineRules: [], timelinePurchases: [], purchase: { ...DEFAULT_FINANCE_STATE.purchase, isActiveCommitment: false }, runway: { ...DEFAULT_FINANCE_STATE.runway, monthlyBaseExpenses: 500, monthlyHouseholdContribution: 100, monthlyInvestment: 200, investmentCapitalAsOfMonth: '2026-11', includeSubscriptions: false } };
const goals = { ...DEFAULT_GOALS_STATE, monthlyIncome: 2000, installmentItems: [] };

describe('continued work asset projection', () => {
  it('adds salary minus the budget once per future month and counts investments as transfers', () => {
    const result = projectWorkingAssets(finance, goals, [], finance.holdings, 120, today);
    expect(result.startingAssets).toBe(18000);
    expect(result.firstMonth?.month).toBe('2026-12');
    expect(result.points).toHaveLength(121);
    expect(result.points[120]).toMatchObject({ total: 186000, cash: 154000, otherAssets: 8000, investmentTransfers: 24000, netSalarySaved: 168000, growth: 0 });
  });
  it('uses all or selected starting holdings without double-counting contributed stock principal', () => {
    const selected = projectWorkingAssets(finance, goals, [], [cash], 120, today);
    expect(selected.points[120].total).toBe(178000);
    const result = projectWorkingAssets(finance, goals, [], finance.holdings, 600, today);
    for (const years of [10, 20, 30, 40, 50]) expect(result.points[years * 12].total).toBe(18000 + 1400 * years * 12);
  });
  it('does not create a salary raise or expense override in the constant-work scenario', () => {
    const result = projectWorkingAssets({ ...finance, timelineRules: [
      { id: 'raise', name: 'Huge raise', enabled: true, kind: 'raise', unit: 'percent', value: 100, startMonth: '2026-12', repeat: 'ongoing' },
      { id: 'expense', name: 'Lower costs', enabled: true, kind: 'expenses', unit: 'amount', value: 0, startMonth: '2026-12', repeat: 'ongoing' },
    ] }, goals, [], finance.holdings, 120, today);
    expect(result.points[120].total).toBe(186000);
  });
  it('keeps stock valuations flat and caps FD accrual at maturity', () => {
    const fd = { ...cash, id: 'fd', balance: 1000, annualRatePercent: 12, placementDate: '2026-01-01', fixedDepositTenureMonths: 6 };
    const shares = { ...cash, id: 'stock', isStock: true, balance: 500, annualRatePercent: 99 };
    const state = { ...finance, holdings: [fd, shares], runway: { ...finance.runway, monthlyBaseExpenses: 0, monthlyHouseholdContribution: 0, monthlyInvestment: 0 } };
    const zeroSalary = { ...goals, monthlyIncome: 0 };
    const result = projectWorkingAssets(state, zeroSalary, [], state.holdings, 600, new Date(2026, 0, 1));
    expect(result.points[120].total).toBeCloseTo(1560, 8);
    expect(result.points[600].total).toBeCloseTo(1560, 8);
    const matured = projectWorkingAssets(state, zeroSalary, [], state.holdings, 120, today);
    expect(matured.points[120].total).toBe(1500);
  });
  it('grows existing EPF from its saved assumption without inventing salary contributions', () => {
    const epf = { ...cash, id: 'epf', isEpf: true, balance: 1000, annualRatePercent: 6 };
    const state = { ...finance, holdings: [epf], runway: { ...finance.runway, monthlyBaseExpenses: 0, monthlyHouseholdContribution: 0, monthlyInvestment: 0 } };
    const result = projectWorkingAssets(state, { ...goals, monthlyIncome: 0 }, [], [epf], 120, today);
    const days = (Date.UTC(2036, 10, 7) - Date.UTC(2026, 10, 7)) / 86400000;
    expect(result.points[120].total).toBeCloseTo(1000 * (1 + .06 / 365) ** days, 6);
    expect(result.points[120].netSalarySaved).toBe(0);
  });
  it('retains a cash funding gap instead of silently liquidating other assets or clamping it away', () => {
    const result = projectWorkingAssets(finance, { ...goals, monthlyIncome: 0 }, [], finance.holdings, 120, today);
    expect(result.points[120].cash).toBe(-86000);
    expect(result.points[120].total).toBe(-54000);
    expect(result.points[120].growth).toBe(0);
  });
  it('deducts finite commitments and a dated purchase only for their saved periods', () => {
    const state = { ...finance, timelinePurchases: [{ id: 'p', name: 'Laptop', amount: 500, month: '2026-12' }] };
    const withPayment = { ...goals, installmentItems: [{ id: 'i', name: 'Phone', monthlyPayment: 100, startMonth: '2026-12', endMonth: '2027-01' }] };
    const result = projectWorkingAssets(state, withPayment, [], state.holdings, 120, today);
    expect(result.points[120].total).toBe(186000 - 500 - 200);
    expect(result.firstMonth?.commitments).toBe(100);
  });
  it('does not change saved records and bounds the longest supported horizon', () => {
    const before = structuredClone({ finance, goals });
    const result = projectWorkingAssets(finance, goals, [], finance.holdings, 9999, today);
    expect(result.points).toHaveLength(601);
    expect({ finance, goals }).toEqual(before);
  });
  it.each(['10years', '20years', '30years', '40years', '50years'] as ProjectionPeriod[])('preserves %s through normalization and backup restore', period => {
    const state = normalizeFinanceState({ ...finance, projectionPeriod: period });
    expect(state.projectionPeriod).toBe(period);
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, state);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).finance.projectionPeriod).toBe(period);
  });
});
