export type GoalType = 'travel' | 'purchase' | 'emergency' | 'custom';

export type GoalCommuteChoice = 'routeA' | 'routeB';

export interface GoalInstallmentItem { id: string; name: string; monthlyPayment: number; startMonth: string; endMonth: string; totalPrice?: number }

export interface GoalsState {
  goalType: GoalType;
  customName: string;
  targetAmount: number;
  targetDate: string;
  startingAmount: number;
  syncFinanceSavings?: boolean;
  monthlyIncome: number;
  essentialExpenses: number;
  syncFinanceExpenses?: boolean;
  plannedMonthlyContribution: number;
  commuteChoice: GoalCommuteChoice;
  includeSubscriptions: boolean;
  includeInstallments: boolean;
  installmentItems?: GoalInstallmentItem[];
  excludedSubscriptionIds?: string[];
  excludedCommitmentIds?: string[];
  cashflowOverrides?: { subscriptions?: number; routeA?: number; routeB?: number; installment?: number; installmentMonths?: number };
}

export interface GoalTimelinePoint {
  month: number;
  date: string;
  label: string;
  startingBalance: number;
  balance: number;
  contribution: number;
  progressPercent: number;
}

export interface GoalPlanResult {
  monthlySubscriptions: number;
  monthlyCommute: number;
  monthlyInstallment: number;
  availableThisMonth: number;
  affordableContributionThisMonth: number;
  safeContributionThisMonth: number;
  requiredMonthlyContribution: number;
  monthsUntilTarget: number;
  projectedAtTarget: number;
  surplusOrShortfall: number;
  isOnTrack: boolean;
  completionMonth: number | null;
  completionDate: string | null;
  timeline: GoalTimelinePoint[];
}

