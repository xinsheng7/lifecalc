import type {
  CashHolding,
  FdLadderItem,
  GoalBucketSummary,
  RunwayCalculation,
  RunwaySettings,
  RunwayStatus,
  SurvivalRunwayCalculation,
} from '@/src/types/finance';

import { getFixedDepositDates, isFixedDeposit } from '@/src/utils/yieldCalculator';

export const GOAL_TAGS = [
  { id: 'emergency', label: 'Emergency Cushion', icon: '🛡️', color: '#347052' },
  { id: 'sinking_fund', label: 'Sinking Fund / Goals', icon: '🎯', color: '#e86f51' },
  { id: 'investment', label: 'Investments / Growth', icon: '📈', color: '#4a90e2' },
  { id: 'general', label: 'General Flexible Cash', icon: '💵', color: '#7d8fb7' },
] as const;

export function getHouseholdExpenses(settings: RunwaySettings) {
  return Math.max(0, settings.monthlyHouseholdContribution ?? 0);
}

export function getMonthlyLivingExpenses(settings: RunwaySettings) {
  return Math.max(0, settings.monthlyBaseExpenses) + getHouseholdExpenses(settings);
}

export function getMonthlyInvestment(settings: RunwaySettings) {
  return Math.max(0, settings.monthlyInvestment ?? 0);
}

function classifyRunwayStatus(runwayMonths: number): {
  status: RunwayStatus;
  statusLabel: string;
  statusDescription: string;
} {
  if (runwayMonths < 3) {
    return {
      status: 'danger',
      statusLabel: 'Tight Runway (< 3 Months)',
      statusDescription: 'Building at least 3 months of emergency expenses provides vital peace of mind.',
    };
  }
  if (runwayMonths < 6) {
    return {
      status: 'cushion',
      statusLabel: 'Healthy Cushion (3–6 Months)',
      statusDescription: 'Solid foundation covering typical unexpected interruptions.',
    };
  }
  if (runwayMonths < 12) {
    return {
      status: 'secure',
      statusLabel: 'Secure Runway (6–12 Months)',
      statusDescription: 'Extremely resilient cushion allowing full career and lifestyle flexibility.',
    };
  }
  return {
    status: 'freedom',
    statusLabel: 'Financial Freedom Runway (1+ Year)',
    statusDescription: 'Over a full year of living expenses covered—you have substantial freedom.',
  };
}

function buildRunwayCalculation(params: {
  availableCash: number;
  baseExpenses: number;
  householdExpenses: number;
  subscriptionExpenses: number;
  commitmentExpenses: number;
  targetRunwayMonths: number;
}): RunwayCalculation {
  const safeLiquidCash = Math.max(0, params.availableCash);
  const totalMonthlyBurnRate = params.baseExpenses + params.householdExpenses + params.subscriptionExpenses + params.commitmentExpenses;

  let runwayMonths = 0;
  if (totalMonthlyBurnRate > 0) {
    runwayMonths = safeLiquidCash / totalMonthlyBurnRate;
  } else if (safeLiquidCash > 0) {
    runwayMonths = 999;
  }

  const runwayYears = runwayMonths / 12;
  const { status, statusLabel, statusDescription } = classifyRunwayStatus(runwayMonths);
  const targetMonths = Math.max(1, params.targetRunwayMonths);
  const targetAmount = totalMonthlyBurnRate * targetMonths;
  const surplusOrShortfall = safeLiquidCash - targetAmount;

  return {
    totalMonthlyBurnRate,
    baseExpenses: params.baseExpenses,
    householdExpenses: params.householdExpenses,
    subscriptionExpenses: params.subscriptionExpenses,
    commitmentExpenses: params.commitmentExpenses,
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

export function calculateEmergencyRunway(
  liquidCash: number,
  settings: RunwaySettings,
  monthlySubscriptions = 0,
  monthlyCommitment = 0,
): RunwayCalculation {
  return buildRunwayCalculation({
    availableCash: liquidCash,
    baseExpenses: Math.max(0, settings.monthlyBaseExpenses),
    householdExpenses: getHouseholdExpenses(settings),
    subscriptionExpenses: settings.includeSubscriptions ? Math.max(0, monthlySubscriptions) : 0,
    commitmentExpenses: Math.max(0, monthlyCommitment),
    targetRunwayMonths: settings.targetRunwayMonths,
  });
}

/** Calculates runway using either the job-loss daily expense estimate or normal monthly budget. */
export function calculateSurvivalRunway(
  liquidCash: number,
  settings: RunwaySettings,
  monthlySubscriptions = 0,
  monthlyCommitment = 0,
  fixedDepositCash = 0,
): SurvivalRunwayCalculation {
  const isSurvivalMode = Boolean(settings.useSurvivalMode);
  if (!isSurvivalMode) {
    const base = calculateEmergencyRunway(liquidCash, settings, monthlySubscriptions, monthlyCommitment);
    const dailyBurnRate = base.totalMonthlyBurnRate / 30;
    const runwayDays = base.totalMonthlyBurnRate > 0 ? Math.round(base.liquidCash / dailyBurnRate) : base.liquidCash > 0 ? 999 * 30 : 0;
    return { ...base, dailyBurnRate, runwayDays, isSurvivalMode: false, includesFixedDeposits: false };
  }

  const dailyBase = Math.max(0, settings.survivalDailyExpense ?? settings.monthlyBaseExpenses / 30);
  const includesFixedDeposits = Boolean(settings.survivalIncludeFd && fixedDepositCash > 0);
  const availableCash = Math.max(0, liquidCash) + (includesFixedDeposits ? Math.max(0, fixedDepositCash) : 0);
  const base = buildRunwayCalculation({
    availableCash,
    baseExpenses: dailyBase * 30,
    householdExpenses: settings.survivalIncludeHousehold !== false ? getHouseholdExpenses(settings) : 0,
    subscriptionExpenses: settings.survivalIncludeSubscriptions !== false ? Math.max(0, monthlySubscriptions) : 0,
    commitmentExpenses: Math.max(0, monthlyCommitment),
    targetRunwayMonths: settings.targetRunwayMonths,
  });
  const dailyBurnRate = base.totalMonthlyBurnRate / 30;
  const runwayDays = base.totalMonthlyBurnRate > 0 ? Math.round(base.liquidCash / dailyBurnRate) : base.liquidCash > 0 ? 999 * 30 : 0;
  return { ...base, dailyBurnRate, runwayDays, isSurvivalMode: true, includesFixedDeposits };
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
  const fdHoldings = holdings.filter(isFixedDeposit);

  const ladderItems: FdLadderItem[] = fdHoldings.map((h) => {
    const tenureMonths = h.fixedDepositTenureMonths as number;
    const dates = getFixedDepositDates(h);
    const placementDate = formatDateIso(dates.placement);
    const maturityDate = formatDateIso(dates.maturity);
    const daysUntilMaturity = dates.daysUntilMaturity;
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
