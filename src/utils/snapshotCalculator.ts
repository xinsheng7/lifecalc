import type { CashHolding } from '@/src/types/finance';
import type { FinancialSnapshot, SnapshotComparison } from '@/src/types/snapshots';
import { isFixedDeposit } from '@/src/utils/yieldCalculator';

export function getSnapshotMonth(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function isSnapshotMonth(value: unknown): value is string {
  return typeof value === 'string' && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isFinancialSnapshot(value: unknown): value is FinancialSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return isSnapshotMonth(record.month)
    && typeof record.capturedAt === 'string' && Number.isFinite(Date.parse(record.capturedAt))
    && ['cash', 'fixedDeposits', 'stocks', 'epf', 'liabilities'].every((key) => (
      typeof record[key] === 'number' && Number.isFinite(record[key]) && record[key] >= 0
    ))
    && (record.netContributions === null
      || (typeof record.netContributions === 'number' && Number.isFinite(record.netContributions)))
    && (record.contributionStartMonth === null
      || (isSnapshotMonth(record.contributionStartMonth) && record.contributionStartMonth < record.month))
    && typeof record.notes === 'string';
}

export function normalizeFinancialSnapshots(value: unknown): FinancialSnapshot[] {
  if (!Array.isArray(value)) return [];
  const months = new Set<string>();
  return value.filter(isFinancialSnapshot).filter((snapshot) => {
    if (months.has(snapshot.month)) return false;
    months.add(snapshot.month);
    return true;
  }).map((snapshot) => ({
    month: snapshot.month,
    capturedAt: snapshot.capturedAt,
    cash: snapshot.cash,
    fixedDeposits: snapshot.fixedDeposits,
    stocks: snapshot.stocks,
    epf: snapshot.epf,
    liabilities: snapshot.liabilities,
    netContributions: snapshot.netContributions,
    contributionStartMonth: snapshot.contributionStartMonth,
    notes: snapshot.notes,
  })).sort((a, b) => a.month.localeCompare(b.month));
}

export function snapshotHoldingBalances(holdings: CashHolding[]) {
  const balances = { cash: 0, fixedDeposits: 0, stocks: 0, epf: 0 };
  for (const holding of holdings) {
    const category = holding.isEpf ? 'epf' : holding.isStock ? 'stocks'
      : isFixedDeposit(holding) ? 'fixedDeposits' : 'cash';
    balances[category] += holding.balance;
  }
  return balances;
}

export function snapshotAssets(snapshot: FinancialSnapshot): number {
  return snapshot.cash + snapshot.fixedDeposits + snapshot.stocks + snapshot.epf;
}

export function compareFinancialSnapshots(snapshots: FinancialSnapshot[]): SnapshotComparison[] {
  const ordered = [...snapshots].sort((a, b) => a.month.localeCompare(b.month));
  return ordered.map((snapshot, index) => {
    const previous = ordered[index - 1] ?? null;
    const assets = snapshotAssets(snapshot);
    const netWorth = assets - snapshot.liabilities;
    const assetChange = previous ? assets - snapshotAssets(previous) : null;
    // Inserting or removing a baseline must not silently reinterpret an entered cash flow.
    const netContributions = previous && snapshot.contributionStartMonth === previous.month
      ? snapshot.netContributions : null;
    return {
      snapshot, previous, assets, netWorth, assetChange, netContributions,
      netWorthChange: previous ? netWorth - (snapshotAssets(previous) - previous.liabilities) : null,
      debtReduction: previous ? previous.liabilities - snapshot.liabilities : null,
      estimatedReturn: assetChange !== null && netContributions !== null
        ? assetChange - netContributions : null,
    };
  });
}

export function formatSnapshotMonth(month: string): string {
  return new Intl.DateTimeFormat('en-MY', { month: 'short', year: 'numeric' })
    .format(new Date(`${month}-01T12:00:00`));
}
