import type {
  CashHolding,
  FdLadderItem,
  GoalBucketSummary,
  RunwayCalculation,
  RunwaySettings,
  RunwayStatus,
} from '@/src/types/finance';

export const GOAL_TAGS = [
  { id: 'emergency', label: 'Emergency Cushion', icon: '🛡️', color: '#347052' },
  { id: 'sinking_fund', label: 'Sinking Fund / Goals', icon: '🎯', color: '#e86f51' },
  { id: 'investment', label: 'Investments / Growth', icon: '📈', color: '#4a90e2' },
  { id: 'general', label: 'General Flexible Cash', icon: '💵', color: '#7d8fb7' },
] as const;

export function calculateEmergencyRunway(
  liquidCash: number,
  settings: RunwaySettings,
  monthlySubscriptions = 0,
): RunwayCalculation {
  const safeLiquidCash = Math.max(0, liquidCash);
  const baseExpenses = Math.max(0, settings.monthlyBaseExpenses);
  const subscriptionExpenses = settings.includeSubscriptions ? Math.max(0, monthlySubscriptions) : 0;
  const totalMonthlyBurnRate = baseExpenses + subscriptionExpenses;

  let runwayMonths = 0;
  if (totalMonthlyBurnRate > 0) {
    runwayMonths = safeLiquidCash / totalMonthlyBurnRate;
  } else if (safeLiquidCash > 0) {
    runwayMonths = 999;
  }

  const runwayYears = runwayMonths / 12;

  let status: RunwayStatus = 'cushion';
  let statusLabel = 'Moderate Cushion';
  let statusDescription = 'You have a reasonable safety buffer for minor emergencies.';

  if (runwayMonths < 3) {
    status = 'danger';
    statusLabel = 'Tight Runway (< 3 Months)';
    statusDescription = 'Building at least 3 months of emergency expenses provides vital peace of mind.';
  } else if (runwayMonths < 6) {
    status = 'cushion';
    statusLabel = 'Healthy Cushion (3–6 Months)';
    statusDescription = 'Solid foundation covering typical unexpected interruptions.';
  } else if (runwayMonths < 12) {
    status = 'secure';
    statusLabel = 'Secure Runway (6–12 Months)';
    statusDescription = 'Extremely resilient cushion allowing full career and lifestyle flexibility.';
  } else {
    status = 'freedom';
    statusLabel = 'Financial Freedom Runway (1+ Year)';
    statusDescription = 'Over a full year of living expenses covered—you have substantial freedom.';
  }

  const targetMonths = Math.max(1, settings.targetRunwayMonths);
  const targetAmount = totalMonthlyBurnRate * targetMonths;
  const surplusOrShortfall = safeLiquidCash - targetAmount;

  return {
    totalMonthlyBurnRate,
    baseExpenses,
    subscriptionExpenses,
    liquidCash: safeLiquidCash,
    runwayMonths,
    runwayYears,
    status,
    statusLabel,
    statusDescription,
    targetMonths,
    targetAmount,
    surplusOrShortfall,
  };
}

export function addCalendarMonthsClamped(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const targetMonthStart = new Date(Date.UTC(year, month + months, 1));
  const finalDayOfTargetMonth = new Date(Date.UTC(
    targetMonthStart.getUTCFullYear(),
    targetMonthStart.getUTCMonth() + 1,
    0,
  )).getUTCDate();

  return new Date(Date.UTC(
    targetMonthStart.getUTCFullYear(),
    targetMonthStart.getUTCMonth(),
    Math.min(day, finalDayOfTargetMonth),
  ));
}

function formatDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function calculateFdLadder(holdings: CashHolding[]): FdLadderItem[] {
  const fdHoldings = holdings.filter(
    (h) => !h.isEpf && typeof h.fixedDepositTenureMonths === 'number' && h.fixedDepositTenureMonths > 0,
  );

  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

  const ladderItems: FdLadderItem[] = fdHoldings.map((h) => {
    const tenureMonths = h.fixedDepositTenureMonths as number;
    let placementDate = h.placementDate;
    if (!placementDate || !/^\d{4}-\d{2}-\d{2}$/.test(placementDate)) {
      placementDate = formatDateIso(todayUtc);
    }

    const [year, month, day] = placementDate.split('-').map(Number);
    const startDate = new Date(Date.UTC(year, month - 1, day));
    const maturityDateObj = addCalendarMonthsClamped(startDate, tenureMonths);
    const maturityDate = formatDateIso(maturityDateObj);

    const diffMs = maturityDateObj.getTime() - todayUtc.getTime();
    const daysUntilMaturity = Math.round(diffMs / (1000 * 60 * 60 * 24));
    const isMatured = daysUntilMaturity <= 0;

    const estimatedInterestPayout = (h.balance * (h.annualRatePercent / 100)) * (tenureMonths / 12);
    const totalMaturityValue = h.balance + estimatedInterestPayout;

    return {
      holdingId: h.id,
      name: h.name,
      principal: h.balance,
      annualRatePercent: h.annualRatePercent,
      tenureMonths,
      placementDate,
      maturityDate,
      daysUntilMaturity,
      isMatured,
      estimatedInterestPayout,
      totalMaturityValue,
    };
  });

  // Sort by maturity date (soonest maturity first)
  ladderItems.sort((a, b) => a.daysUntilMaturity - b.daysUntilMaturity);

  return ladderItems;
}

export function calculateGoalBucketAllocation(
  holdings: CashHolding[],
  includeEpf = false,
): GoalBucketSummary {
  let emergencyBalance = 0;
  let sinkingFundBalance = 0;
  let generalBalance = 0;
  let investmentBalance = 0;
  let epfBalance = 0;

  for (const holding of holdings) {
    if (holding.isEpf) {
      epfBalance += holding.balance;
      continue;
    }

    const tag = holding.goalTag || 'general';
    if (tag === 'emergency') {
      emergencyBalance += holding.balance;
    } else if (tag === 'sinking_fund') {
      sinkingFundBalance += holding.balance;
    } else if (tag === 'investment') {
      investmentBalance += holding.balance;
    } else {
      generalBalance += holding.balance;
    }
  }

  const liquidTotal = emergencyBalance + sinkingFundBalance + generalBalance + investmentBalance;
  const totalBalance = includeEpf ? liquidTotal + epfBalance : liquidTotal;
  const denom = totalBalance > 0 ? totalBalance : 1;

  return {
    emergencyBalance,
    emergencyPercent: (emergencyBalance / denom) * 100,
    sinkingFundBalance,
    sinkingFundPercent: (sinkingFundBalance / denom) * 100,
    generalBalance,
    generalPercent: (generalBalance / denom) * 100,
    investmentBalance,
    investmentPercent: (investmentBalance / denom) * 100,
    epfBalance,
    totalBalance,
  };
}
