import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { isLists, LISTS_KEY, normalizeLists } from '@/src/state/lists';

const items = [{ id: 'task', name: 'Book service', kind: 'todo' as const, price: null, done: true },
  { id: 'buy', name: 'Headphones', kind: 'purchase' as const, price: 1250.50, done: false }];
describe('lists persistence and backups', () => {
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
