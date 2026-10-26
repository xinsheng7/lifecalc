import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { PurchasePlanner } from '@/src/components/finance/PurchasePlanner';
import type { CashHolding, Purchase } from '@/src/types/finance';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateHoldingFutureValue, calculateFixedDepositMaturityValue, getFixedDepositDates, calculateScheduledPurchaseOpportunityCost, calculateInstallmentVsDiscountOpportunity, calculatePurchaseCommitment, getTrackedCommitment, getIncludedHoldings, getLiquidHoldings } from '@/src/utils/yieldCalculator';

afterEach(() => { cleanup(); vi.useRealTimers(); });
const cash: CashHolding = { id: 'cash', name: 'Savings', balance: 20000, annualRatePercent: 4, isEpf: false, fixedDepositTenureMonths: null };
const fd: CashHolding = { ...cash, id: 'fd', name: 'Deposit', balance: 12000, annualRatePercent: 6, fixedDepositTenureMonths: 6, placementDate: '2026-01-31' };
const purchase: Purchase = { name: 'Laptop', price: 1200, paymentMode: 'installment', downPayment: 0, monthlyPayment: 100, installmentMonths: 12, startDate: '2026-01-31', isActiveCommitment: false };
const today = new Date(2026, 0, 31, 12);

describe('dated fixed deposits', () => {
  it('accrues only the unelapsed portion and stops on the actual maturity date', () => {
    const halfway = new Date(2026, 3, 30, 12);
    // Jan 31 to Jul 31 = 181 days; Apr 30 to Jul 31 = 92 days.
    expect(calculateHoldingFutureValue(fd, 0, 0, halfway)).toBe(12000);
    expect(calculateHoldingFutureValue(fd, 30, 1, halfway)).toBeCloseTo(12000 + 360 * 30 / 181, 6);
    expect(calculateHoldingFutureValue(fd, 92, undefined, halfway)).toBeCloseTo(12000 + 360 * 92 / 181, 6);
    expect(calculateHoldingFutureValue(fd, 1825, 60, halfway)).toBeCloseTo(12000 + 360 * 92 / 181, 6);
    expect(calculateFixedDepositMaturityValue(fd)).toBe(12360);
  });
  it('does not renew or add past earnings to matured accounts', () => {
    expect(calculateHoldingFutureValue(fd, 365, 12, new Date(2026, 7, 1))).toBe(12000);
    expect(calculateHoldingFutureValue(fd, 365, 12, new Date(2026, 6, 31))).toBe(12000);
  });
  it('clamps month ends, including leap years, and waits for future placements', () => {
    expect(getFixedDepositDates({ ...fd, fixedDepositTenureMonths: 1 }, today).maturity.toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(getFixedDepositDates({ ...fd, placementDate: '2028-01-31', fixedDepositTenureMonths: 1 }, today).maturity.toISOString().slice(0, 10)).toBe('2028-02-29');
    expect(calculateHoldingFutureValue({ ...fd, placementDate: '2026-06-01' }, 30, 1, today)).toBe(12000);
  });
  it('retains legacy undated simple-interest behavior', () => {
    expect(calculateHoldingFutureValue({ ...fd, placementDate: null }, 90, 3, today)).toBe(12180);
    expect(calculateHoldingFutureValue({ ...fd, placementDate: null }, 1825, 60, today)).toBe(12360);
  });
});

describe('payment strategy comparisons', () => {
  it('uses the same month-end-clamped due dates as the payoff schedule', () => {
    const plan = calculatePurchaseCommitment(purchase, 4000, 30, 2000, 20000, today);
    expect(plan.payoffSchedule[0].dueDate).toBe('2026-02-28');
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 27, today).paymentsMade).toBe(0);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 28, today).paymentsMade).toBe(100);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 28, today).lostInterest).toBe(0);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 29, today).lostInterest).toBeCloseTo(100 * .04 / 365, 8);
  });
  it('waits for future starts and excludes past payments already reflected in balances', () => {
    const future = { ...purchase, startDate: '2026-06-01', downPayment: 200 };
    expect(calculateScheduledPurchaseOpportunityCost([cash], future, 30, today)).toMatchObject({ paymentsMade: 0, lostInterest: 0 });
    const afterOnePayment = new Date(2026, 2, 1, 12);
    expect(calculateScheduledPurchaseOpportunityCost([cash], purchase, 30, afterOnePayment)).toMatchObject({ paymentsMade: 100, paymentsRemaining: 1000 });
  });
  it('shows only the incremental interest difference as the zero-fee advantage', () => {
    const result = calculateInstallmentVsDiscountOpportunity([cash], purchase, 365, today);
    expect(result.installmentNetAdvantage).toBeCloseTo(result.discountCashLostInterest - result.installmentLostInterest, 8);
    expect(result.installmentNetAdvantage).toBeGreaterThan(0);
    expect(result.installmentNetAdvantage).toBeLessThan(result.discountCashLostInterest);
  });
  it('includes the entire long plan and financing fees at one common comparison date', () => {
    const long = { ...purchase, installmentMonths: 24, monthlyPayment: 60, cashDiscountPercent: 5 };
    const result = calculateInstallmentVsDiscountOpportunity([{ ...cash, annualRatePercent: 0 }], long, 365, today);
    expect(result.comparisonDays).toBe(730);
    expect(result.installmentTotalCost).toBe(1440);
    expect(result.discountCashTotalCost).toBe(1140);
    expect(result.installmentNetAdvantage).toBe(-300);
  });
  it('includes down payments in runway loss and excludes simulations from tracked burn', () => {
    const calc = calculatePurchaseCommitment({ ...purchase, downPayment: 2000 }, 4000, 30, 2000, 20000, today);
    expect(calc.runwayBeforeMonths).toBe(10);
    expect(calc.runwayDuringMonths).toBeCloseTo(18000 / 2100);
    expect(getTrackedCommitment(purchase, today).monthlyPayment).toBe(0);
    expect(getTrackedCommitment({ ...purchase, isActiveCommitment: true }, new Date(2026, 2, 1))).toEqual({ monthlyPayment: 100, remainingMonths: 11 });
    expect(getTrackedCommitment({ ...purchase, isActiveCommitment: true }, new Date(2027, 1, 1)).monthlyPayment).toBe(0);
    expect(calculateEmergencyRunway(20000, DEFAULT_FINANCE_STATE.runway, 0, 100).commitmentExpenses).toBe(100);
  });
  it('keeps EPF inclusion configurable without making retirement savings liquid', () => {
    const epf = { ...cash, id: 'epf', isEpf: true };
    expect(getIncludedHoldings([cash, epf], false)).toEqual([cash]);
    expect(getIncludedHoldings([cash, epf], true)).toHaveLength(2);
    expect(getLiquidHoldings([cash, epf, fd])).toEqual([cash]);
    expect(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, purchase: { ...purchase, isActiveCommitment: true } }).purchase.isActiveCommitment).toBe(true);
  });
});

describe('finance editing', () => {
  it('keeps balance editing available collapsed, expands all, converts and undoes deletion', () => {
    function Harness() {
      const [holdings, setHoldings] = useState([cash, fd]);
      return <CashHoldingsCard holdings={holdings} onChange={setHoldings} includeEpf={false} onIncludeEpfChange={() => {}} />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /Full Details/ }));
    expect(screen.queryByRole('textbox', { name: 'Account name' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Balance'), { target: { value: '12345.67' } });
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getAllByLabelText('Account name')).toHaveLength(2);
    expect(screen.getByLabelText('Balance')).toHaveValue(12345.67);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Savings' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Convert to FD' }));
    expect(within(screen.getByRole('region', { name: 'Fixed Deposits', exact: true })).getAllByLabelText('Principal')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Deposit' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove Deposit' }));
    expect(screen.queryByRole('button', { name: 'Actions for Deposit' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(screen.getByRole('button', { name: 'Actions for Deposit' })).toBeInTheDocument();
  });
  it('never saves presets or draft edits; tracking and stopping require explicit actions', () => {
    const onSave = vi.fn();
    const saved = { ...purchase, isActiveCommitment: true };
    render(<PurchasePlanner holdings={[cash]} purchase={saved} onSave={onSave} monthlyIncome={4000} hourlyTimeValue={30} monthlyBurnRate={2000} />);
    fireEvent.click(screen.getByRole('button', { name: /\+ MacBook Air/ }));
    fireEvent.change(screen.getByLabelText('Purchase price'), { target: { value: '2400' } });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Tracked: Laptop/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save as active commitment' }));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'MacBook Air', price: 2400, monthlyPayment: 200, isActiveCommitment: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop tracking' }));
    expect(onSave).toHaveBeenLastCalledWith({ ...saved, isActiveCommitment: false });
  });
  it('anchors a new tracked plan to today so its payoff date cannot drift after reload', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 11, 0, 30));
    const onSave = vi.fn();
    render(<PurchasePlanner holdings={[cash]} purchase={{ ...purchase, startDate: null }} onSave={onSave} monthlyIncome={4000} hourlyTimeValue={30} monthlyBurnRate={2000} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as active commitment' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ startDate: '2026-10-11', isActiveCommitment: true }));
    const dates = calculatePurchaseCommitment({ ...purchase, startDate: null }, 4000, 30, 2000, 20000, new Date(2026, 9, 11, 0, 30));
    expect(dates.startDate).toBe('2026-10-11');
  });
});
