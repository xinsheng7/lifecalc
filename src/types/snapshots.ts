export interface FinancialSnapshot {
  month: string;
  capturedAt: string;
  cash: number;
  fixedDeposits: number;
  stocks: number;
  epf: number;
  liabilities: number;
  // External additions minus withdrawals since the previous recorded snapshot.
  // null means unknown; zero means the user confirmed no net additions.
  netContributions: number | null;
  contributionStartMonth: string | null;
  notes: string;
}

export interface SnapshotComparison {
  snapshot: FinancialSnapshot;
  previous: FinancialSnapshot | null;
  assets: number;
  netWorth: number;
  netWorthChange: number | null;
  assetChange: number | null;
  debtReduction: number | null;
  netContributions: number | null;
  estimatedReturn: number | null;
}
