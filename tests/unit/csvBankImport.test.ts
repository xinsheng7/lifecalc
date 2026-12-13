import { describe, expect, it } from 'vitest';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';
import { applyImportedCsvRows, parseBankCsv } from '../../src/utils/csvBankImport';
import { activateLedger, assertReconciled, inferSpendingCategory, ledgerCategoryBreakdown, postTransaction } from '../../src/utils/transactionLedger';

const today = '2026-11-27';

describe('spending categories & budgets', () => {
  it('infers Malaysian merchant categories and computes monthly spending vs budget', () => {
    expect(inferSpendingCategory('Petronas Setel')).toBe('petrol_tolls');
    expect(inferSpendingCategory('Jaya Grocer KL')).toBe('groceries');
    expect(inferSpendingCategory('TNB Bill Payment')).toBe('bills');
    expect(inferSpendingCategory('Shopee Checkout')).toBe('shopping');
    expect(inferSpendingCategory('Zus Coffee')).toBe('food');

    const base = activateLedger({
      ...DEFAULT_FINANCE_STATE,
      holdings: [
        { id: 'bank', name: 'Bank', balance: 5000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null },
      ],
    }, '2026-11-01');

    let state = postTransaction(base, {
      id: 'tx-1',
      kind: 'expense',
      accountId: 'bank',
      amountCents: 35000,
      date: '2026-11-10',
      description: 'Jaya Grocer',
      category: 'groceries',
    }, today);
    state = postTransaction(state, {
      id: 'tx-2',
      kind: 'expense',
      accountId: 'bank',
      amountCents: 12000,
      date: '2026-11-12',
      description: 'Petronas Setel',
      category: 'petrol_tolls',
    }, today);

    const breakdown = ledgerCategoryBreakdown(state.ledger!, '2026-11', { groceries: 300, petrol_tolls: 200 });
    const groceries = breakdown.find(r => r.category === 'groceries')!;
    const petrol = breakdown.find(r => r.category === 'petrol_tolls')!;
    expect(groceries.spentCents).toBe(35000);
    expect(groceries.overBudget).toBe(true);
    expect(groceries.remainingCents).toBe(-5000);
    expect(petrol.spentCents).toBe(12000);
    expect(petrol.overBudget).toBe(false);
    expect(petrol.remainingCents).toBe(8000);
  });
});

describe('CSV bank import & duplicate detection', () => {
  it('parses Maybank/CIMB/TNG/MAE CSV formats, detects duplicates, and posts selected rows cleanly', () => {
    const base = activateLedger({
      ...DEFAULT_FINANCE_STATE,
      holdings: [
        { id: 'bank', name: 'Maybank MAE', balance: 5000, annualRatePercent: 2, isEpf: false, fixedDepositTenureMonths: null },
      ],
    }, '2026-11-01');

    const existing = postTransaction(base, {
      id: 'existing-1',
      kind: 'expense',
      accountId: 'bank',
      amountCents: 1550,
      date: '2026-11-20',
      description: 'Zus Coffee Bangsar',
      category: 'food',
    }, today);

    const csv = [
      'Date,Description,Debit,Credit',
      '20/11/2026,Zus Coffee Bangsar,15.50,',
      '21/11/2026,Petronas Setel,50.00,',
      '22/11/2026,Company Bonus,,250.00',
      '15/10/2026,Before Cutover,10.00,',
    ].join('\n');

    const parsed = parseBankCsv(csv, 'maybank', existing, 'bank', today);
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({ duplicate: true, selected: false, category: 'food' });
    expect(parsed[1]).toMatchObject({ duplicate: false, selected: true, kind: 'expense', amountCents: 5000, category: 'petrol_tolls' });
    expect(parsed[2]).toMatchObject({ duplicate: false, selected: true, kind: 'income', amountCents: 25000 });
    expect(parsed[3]).toMatchObject({ outOfRange: true, selected: false });

    const { nextFinance, importedCount } = applyImportedCsvRows(existing, 'bank', parsed, today);
    expect(importedCount).toBe(2);
    assertReconciled(nextFinance);
    expect(nextFinance.holdings[0].balance).toBe(5184.5);
  });
});
