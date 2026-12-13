import { describe, expect, it } from 'vitest';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '../../src/state/defaults';
import { isListItem, type ListItem } from '../../src/state/lists';
import { monthKey, purchaseImpactAt, savingsImpact } from '../../src/utils/savingsImpact';

const today = new Date(2026, 10, 5);
const finance = { ...DEFAULT_FINANCE_STATE, holdings: [{ ...DEFAULT_FINANCE_STATE.holdings[0], balance: 10000, annualRatePercent: 0, isEpf: false, isStock: false, fixedDepositTenureMonths: null }], subscriptions: [], purchase: { ...DEFAULT_FINANCE_STATE.purchase, isActiveCommitment: false }, runway: { ...DEFAULT_FINANCE_STATE.runway, monthlyBaseExpenses: 1000 } };
const goals = { ...DEFAULT_GOALS_STATE, monthlyIncome: 3000, installmentItems: [] };
const commitment: ListItem = { id: 'c', name: 'Existing loan', kind: 'commitment', price: 200, totalPrice: 600, months: 3, startMonth: '2026-11', done: false };
const purchase: ListItem = { id: 'p', name: 'Phone', kind: 'purchase', price: 1200, done: false, purchasePlan: { enabled: true, mode: 'cash', months: 12, month: '2026-11' } };

describe('Savings impact forecast', () => {
  it('includes current-month unpaid salary, existing payments and purchases without mutating saved state', () => {
    const before = JSON.stringify({ finance, goals, commitment, purchase });
    const result = savingsImpact(finance, goals, [commitment, purchase], today, 12);
    expect(result.baseline[0].month).toBe('2026-11');
    expect(result.baseline[0].closing).toBe(12000);
    expect(result.existing[0].closing).toBe(11800);
    expect(result.planned[0].closing).toBe(10600);
    expect(result.existing[3].commitments).toBe(0);
    expect(result.existing[11].closing - result.planned[11].closing).toBe(1200);
    expect(JSON.stringify({ finance, goals, commitment, purchase })).toBe(before);
  });
  it('allocates installment cents exactly and excludes disabled, bought and unpriced items', () => {
    const item = { ...purchase, price: 100, purchasePlan: { ...purchase.purchasePlan!, mode: 'installment' as const, months: 3 } };
    expect([0, 1, 2, 3].map(offset => purchaseImpactAt(item, monthKey(today, offset)))).toEqual([33.33, 33.33, 33.34, 0]);
    expect(purchaseImpactAt({ ...item, done: true }, '2026-11')).toBe(0);
    expect(purchaseImpactAt({ ...item, price: null }, '2026-11')).toBe(0);
    expect(purchaseImpactAt({ ...item, purchasePlan: { ...item.purchasePlan, enabled: false } }, '2026-11')).toBe(0);
    expect(purchaseImpactAt(item, '2026-10')).toBe(0);
  });
  it('includes saved scheduled unpaid amounts and goal installments once', () => {
    const scheduled: ListItem = { ...commitment, months: 1, scheduledPayments: [{ id: 'one', date: '2026-12-10', amountCents: 20000 }], paidPayments: { one: 5000 } };
    const result = savingsImpact(finance, { ...goals, installmentItems: [{ id: 'g', name: 'Other loan', monthlyPayment: 70, startMonth: '2026-12', endMonth: '2027-01' }] }, [scheduled], today, 6);
    expect(result.existingNow).toBe(0);
    expect(result.existing[0].commitments).toBe(0);
    expect(result.existing[1].commitments).toBe(220);
    expect(result.existing[2].commitments).toBe(70);
    expect(result.existing[3].commitments).toBe(0);
  });
  it('keeps legacy shopping data valid and rejects invalid scenario options', () => {
    expect(isListItem(purchase)).toBe(true);
    expect(isListItem({ ...purchase, purchasePlan: undefined })).toBe(true);
    expect(isListItem({ ...purchase, purchasePlan: { ...purchase.purchasePlan, months: 0 } })).toBe(false);
    expect(isListItem({ ...purchase, purchasePlan: { ...purchase.purchasePlan, month: '2026-13' } })).toBe(false);
  });
});
