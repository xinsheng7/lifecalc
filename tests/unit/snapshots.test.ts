import { describe, expect, it } from 'vitest';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, normalizeFinanceState } from '@/src/state/defaults';
import type { FinancialSnapshot } from '@/src/types/snapshots';
import { createLifeCalcBackup, LIFECALC_BACKUP_VERSION, parseLifeCalcBackup } from '@/src/utils/backup';
import { compareFinancialSnapshots, getSnapshotMonth, normalizeFinancialSnapshots, snapshotHoldingBalances } from '@/src/utils/snapshotCalculator';

const baseline: FinancialSnapshot = {
  month: '2026-07', capturedAt: '2026-07-31T12:00:00Z', cash: 10000,
  fixedDeposits: 5000, stocks: 2000, epf: 3000, liabilities: 4000,
  netContributions: null, contributionStartMonth: null, notes: 'Baseline',
};
const next: FinancialSnapshot = {
  ...baseline, month: '2026-08', cash: 11100, stocks: 2200, epf: 3300,
  liabilities: 3500, netContributions: 1200, contributionStartMonth: '2026-07',
};

describe('monthly financial snapshots', () => {
  it('separates cash, FD, stocks and EPF irrespective of the live EPF display toggle', () => {
    expect(snapshotHoldingBalances(DEFAULT_FINANCE_STATE.holdings)).toEqual({
      cash: 45000, fixedDeposits: 20000, stocks: 0, epf: 0,
    });
    expect(snapshotHoldingBalances([
      ...DEFAULT_FINANCE_STATE.holdings,
      { id: 'stock', name: 'Stocks', balance: 2000, annualRatePercent: 0, isEpf: false, isStock: true, fixedDepositTenureMonths: null },
      { id: 'epf2', name: 'EPF', balance: 3000, annualRatePercent: 0, isEpf: true, fixedDepositTenureMonths: null },
    ])).toMatchObject({ stocks: 2000, epf: 3000 });
  });

  it('separates deposits and returns from debt reduction, and orders unsorted history', () => {
    const [first, second] = compareFinancialSnapshots([next, baseline]);
    expect(first).toMatchObject({ assets: 20000, netWorth: 16000, netWorthChange: null, estimatedReturn: null });
    expect(second).toMatchObject({ assets: 21600, netWorth: 18100, netWorthChange: 2100,
      assetChange: 1600, netContributions: 1200, estimatedReturn: 400, debtReduction: 500 });
    expect(second.netWorthChange).toBe(second.netContributions! + second.estimatedReturn! + second.debtReduction!);
  });

  it('handles negative net worth, withdrawals, losses and newly borrowed money', () => {
    const [first, second] = compareFinancialSnapshots([
      { ...baseline, liabilities: 25000 },
      { ...next, cash: 9200, stocks: 1600, epf: 3000, liabilities: 26000, netContributions: -1000 },
    ]);
    expect(first.netWorth).toBe(-5000);
    expect(second).toMatchObject({ netWorth: -7200, netWorthChange: -2200, assetChange: -1200,
      estimatedReturn: -200, debtReduction: -1000 });
  });

  it('distinguishes unknown contributions from a confirmed zero', () => {
    expect(compareFinancialSnapshots([baseline, { ...next, netContributions: null }])[1].estimatedReturn).toBeNull();
    expect(compareFinancialSnapshots([baseline, { ...next, netContributions: 0 }])[1].estimatedReturn).toBe(1600);
  });

  it('uses the full recorded interval for skipped months and invalidates changed baselines', () => {
    const september = { ...next, month: '2026-09' };
    expect(compareFinancialSnapshots([baseline, september])[1].estimatedReturn).toBe(400);
    const august = { ...baseline, month: '2026-08', cash: 10500 };
    expect(compareFinancialSnapshots([baseline, august, september])[2].estimatedReturn).toBeNull();
    expect(compareFinancialSnapshots([{ ...baseline, month: '2026-06' }, next])[1].estimatedReturn).toBeNull();
  });

  it('migrates legacy finance and filters invalid or duplicate cached snapshots', () => {
    expect(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, snapshots: undefined }).snapshots).toEqual([]);
    const list = [next, baseline, baseline, { ...next, month: '2026-13' }, { ...next, cash: -5 }];
    expect(normalizeFinancialSnapshots(list)).toEqual([baseline, next]);
    expect(normalizeFinanceState({ ...DEFAULT_FINANCE_STATE, activeTab: 'snapshots', snapshots: list }))
      .toMatchObject({ activeTab: 'lists', snapshots: [baseline, next] });
    expect(getSnapshotMonth(new Date(2026, 9, 2))).toBe('2026-10');
  });

  it('round-trips snapshots in v9 and identifies older backups with no snapshot data', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, { ...DEFAULT_FINANCE_STATE, snapshots: [baseline, next] });
    expect(backup.schemaVersion).toBe(LIFECALC_BACKUP_VERSION);
    const restored = parseLifeCalcBackup(JSON.parse(JSON.stringify(backup)));
    expect(restored.hasFinancialSnapshots).toBe(true);
    expect(restored.finance.snapshots).toEqual([baseline, next]);
    for (const schemaVersion of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const legacy = parseLifeCalcBackup({ ...backup, schemaVersion, 'lifecalc.finance': { ...DEFAULT_FINANCE_STATE, snapshots: undefined } });
      expect(legacy.hasFinancialSnapshots).toBe(false);
      expect(legacy.finance.snapshots).toEqual([]);
    }
  });

  it('rejects corrupt backup history instead of dropping it', () => {
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE);
    for (const snapshots of [undefined, [baseline, baseline], [{ ...baseline, month: '0000-01' }],
      [{ ...baseline, capturedAt: 'bad' }], [{ ...baseline, liabilities: -1 }],
      [{ ...baseline, cash: Infinity }], [{ ...baseline, netContributions: '100' }],
      [{ ...baseline, contributionStartMonth: '2027-01' }]]) {
      expect(() => parseLifeCalcBackup({ ...backup, 'lifecalc.finance': { ...DEFAULT_FINANCE_STATE, snapshots } })).toThrow();
    }
  });
});

