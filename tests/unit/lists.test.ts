import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { isLists, LISTS_KEY, normalizeLists, paymentAt } from '@/src/state/lists';

const items = [{ id: 'task', name: 'Book service', kind: 'todo' as const, price: null, done: true },
  { id: 'buy', name: 'Headphones', kind: 'purchase' as const, price: 1250.50, done: false },
  { id: 'trip', name: 'Japan trip', kind: 'trip' as const, price: 4500, done: false, purchasePlan: { enabled: true, mode: 'cash' as const, months: 12, month: '2026-12' } }];
describe('lists persistence and backups', () => {
  it('tracks scheduled payments across start and end months and in backups', () => {
    const commitment = { id: 'loan', name: 'Laptop', kind: 'commitment' as const, price: 100, done: false, startMonth: '2026-12', months: 2 };
    const now = new Date(2026, 10, 3);
    expect([0, 1, 2, 3].map(offset => paymentAt(commitment, offset, now))).toEqual([0, 100, 100, 0]);
    expect(paymentAt({ ...commitment, done: true }, 1, now)).toBe(0);
    expect(isLists([commitment])).toBe(true);
    expect(isLists([{ ...commitment, months: 0 }])).toBe(false);
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, [commitment]);
    expect(parseLifeCalcBackup(backup).lists).toEqual([commitment]);
  });
  it('preserves purchase history and unrounded installment values in backups', () => {
    const records = [{ id: 'purchase', name: 'Camera', kind: 'history' as const, price: 234.5, done: true, purchasedOn: '2026-10-01', paymentStatus: 'paying' as const }, { id: 'plan', name: 'Phone', kind: 'commitment' as const, price: 1000 / 3, totalPrice: 1000, done: false, startMonth: '2026-12', months: 3 }];
    expect(isLists(records)).toBe(true);
    expect(isLists([{ ...records[0], purchasedOn: '2026-02-30' }])).toBe(false);
    expect(isLists([{ ...records[0], paymentStatus: 'unknown' }])).toBe(false);
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, records);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).lists).toEqual(records);
  });
  it('preserves prices, task types, and completion through backup restore', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, items);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).lists).toEqual(items);
  });
  it('keeps lists unspecified in older backups', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
    delete backup[LISTS_KEY];
    expect(parseLifeCalcBackup(backup).lists).toBeNull();
  });
  it('rejects malformed lists instead of silently losing data on restore', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
    for (const invalid of [[items[0], items[0]], [{ ...items[1], price: -1 }], [{ ...items[1], price: Infinity }], [{ ...items[0], done: 'yes' }]]) {
      expect(isLists(invalid)).toBe(false);
      expect(() => parseLifeCalcBackup({ ...backup, [LISTS_KEY]: invalid })).toThrow('lists data');
    }
    expect(normalizeLists(null)).toEqual([]);
  });
});
