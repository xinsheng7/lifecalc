export type GoalType = 'travel' | 'purchase' | 'emergency' | 'custom';

export type GoalCommuteChoice = 'routeA' | 'routeB';

export interface GoalsState {
  goalType: GoalType;
  customName: string;
  targetAmount: number;
  targetDate: string;
  startingAmount: number;
  monthlyIncome: number;
  essentialExpenses: number;
  plannedMonthlyContribution: number;
  commuteChoice: GoalCommuteChoice;
  includeSubscriptions: boolean;
  includeInstallments: boolean;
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

