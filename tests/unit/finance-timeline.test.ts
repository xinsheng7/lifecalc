import { describe, expect, it } from 'vitest';
import { projectTimeline, isTimelinePurchases } from '@/src/utils/financeTimeline';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';

describe('balance timeline', () => {
  it('projects monthly income, interest and scheduled costs without rounding intermediate values', () => {
    const purchases = [{ id: 'p', name: 'Computer', month: '2026-12', amount: 2000 }];
    const rows = projectTimeline({ opening: 1000, income: 1000, annualRate: 0, expenses: 500, purchases, commitments: (_month, offset) => offset === 1 ? 100 : 0, today: new Date(2026, 10, 3), months: 2 });
    expect(rows[0]).toMatchObject({ month: '2026-12', opening: 1000, purchases: 2000, commitments: 100, closing: -600 });
    expect(rows[1]).toMatchObject({ month: '2027-01', opening: -600, closing: -100 });
  });
  it('does not accrue interest on a deficit and preserves planned purchases through backup', () => {
    const purchases = [{ id: 'p', name: 'Computer', month: '2026-12', amount: 2000 }];
    const rows = projectTimeline({ opening: -100, income: 0, annualRate: 12, expenses: 0, purchases: [], commitments: () => 0, today: new Date(2026, 10, 3), months: 1 });
    expect(rows[0].interest).toBe(0);
    expect(isTimelinePurchases([...purchases, ...purchases])).toBe(false);
    const finance = normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, activeTab: 'timeline', timelinePurchases: purchases });
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, finance);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).finance).toMatchObject({ activeTab: 'timeline', timelinePurchases: purchases });
  });
});
