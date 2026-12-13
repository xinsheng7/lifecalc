import type { FinanceWorkflows } from '@/src/types/financeWorkflows';
import type { FinanceLedger } from '@/src/utils/transactionLedger';
import type { FinancialSnapshot } from '@/src/types/snapshots';

export type GoalTag = 'emergency' | 'sinking_fund' | 'general' | 'investment';

export interface CashHolding {
  id: string;
  name: string;
  balance: number;
  annualRatePercent: number;
  isEpf: boolean;
  isStock?: boolean; // stock/share market value, separate from cash and fixed deposits
  recurringInvestment?: boolean;
  investedCapital?: number; // recorded contributed principal, not market value
  fixedDepositTenureMonths: number | null;
  goalTag?: GoalTag;
  placementDate?: string | null; // ISO YYYY-MM-DD for Fixed Deposit start date
}

export type CommitmentPlanType = 'zero_interest' | 'bnpl' | 'loan' | 'custom';

export interface Purchase {
  ledgerPlanId?: string;
  name: string;
  price: number;
  paymentMode: 'cash' | 'installment';
  downPayment: number;
  monthlyPayment: number;
  installmentMonths: number;
  cashDiscountPercent?: number;
  planType?: CommitmentPlanType;
  annualInterestRatePercent?: number;
  startDate?: string | null; // ISO YYYY-MM-DD for commitment start date
  notes?: string;
  isActiveCommitment?: boolean;
}

export type ProjectionPeriod =
  | '1month'
  | '3months'
  | '6months'
  | '9months'
  | '10months'
  | '1year'
  | '3years'
  | '5years'
  | '10years'
  | '20years'
  | '30years'
  | '40years'
  | '50years';

export type SubscriptionCategory =
  | 'utilities'
  | 'entertainment'
  | 'fitness'
  | 'insurance'
  | 'software'
  | 'lifestyle'
  | 'other';

export type SubscriptionBillingCycle = 'monthly' | 'annual';

export interface SubscriptionItem {
  id: string;
  name: string;
  amount: number;
  billingCycle: SubscriptionBillingCycle;
  category: SubscriptionCategory;
  renewalDate?: string | null; // ISO YYYY-MM-DD for next billing / renewal reminder
  startDate?: string | null; // ISO YYYY-MM-DD; the subscription is scheduled until this date
  isActive: boolean;
  notes?: string;
  billingAnchorDay?: number;
}

export interface RunwaySettings {
  monthlyBaseExpenses: number; // living expenses (rent/mortgage, food, essentials)
  monthlyHouseholdContribution?: number; // separate monthly family / household contribution (家用)
  monthlyInvestment?: number; // planned recurring investment (定投), separate from living costs
  investmentCapitalAsOfMonth?: string; // shared month already covered by tagged stock principal
  includeSubscriptions: boolean;
  targetRunwayMonths: number; // target cushion (e.g. 6 months)
  useSurvivalMode?: boolean;
  survivalDailyExpense?: number;
  survivalIncludeHousehold?: boolean;
  survivalIncludeSubscriptions?: boolean;
  survivalIncludeFd?: boolean;
}

export type FinanceTab = 'overview' | 'accounts' | 'activity' | 'planning' | 'salary' | 'tax' | 'cash' | 'runway' | 'subscriptions' | 'lists' | 'snapshots' | 'timeline';
export type SpendingCategory = 'food' | 'groceries' | 'petrol_tolls' | 'bills' | 'shopping' | 'other';
export interface TimelinePurchase { id: string; name: string; month: string; amount: number }
export interface TimelineRule {
  id: string; name: string; enabled: boolean;
  kind: 'raise' | 'bonus' | 'expenses';
  unit: 'amount' | 'percent' | 'salary';
  value: number; startMonth: string; endMonth?: string;
  repeat: 'once' | 'ongoing' | 'annual';
}

export interface FinanceState {
  ledger?: FinanceLedger;
  workflows?: FinanceWorkflows;
  snapshots?: FinancialSnapshot[];
  activeTab?: FinanceTab;
  holdings: CashHolding[];
  includeEpf: boolean;
  includeStock?: boolean;
  categoryBudgets?: Partial<Record<SpendingCategory, number>>;
  timelinePurchases?: TimelinePurchase[];
  timelineRules?: TimelineRule[];
  purchase: Purchase;
  projectionPeriod: ProjectionPeriod;
  subscriptions: SubscriptionItem[];
  runway: RunwaySettings;
}

export interface PortfolioAllocation {
  flexibleBalance: number;
  flexiblePercent: number;
  fixedDepositBalance: number;
  fixedDepositPercent: number;
  stockBalance: number;
  stockPercent: number;
  epfBalance: number;
  epfPercent: number;
  totalBalance: number;
}

export interface InstallmentVsDiscountComparison {
  comparisonDays: number;
  discountPercent: number;
  discountAmount: number;
  discountedCashPrice: number;
  scheduledTotal: number;
  installmentLostInterest: number;
  discountCashLostInterest: number;
  installmentTotalCost: number; // scheduledTotal + installmentLostInterest
  discountCashTotalCost: number; // discountedCashPrice + discountCashLostInterest
  installmentNetAdvantage: number; // discountCashTotalCost - installmentTotalCost (positive = installment is better)
}

export interface SubscriptionCalculation {
  monthlyTotal: number;
  annualTotal: number;
  activeCount: number;
  scheduledCount: number;
  capitalRequiredToFund: number;
  workHoursPerMonth: number;
  categoryBreakdown: Record<SubscriptionCategory, number>;
  upcomingRenewals: Array<{
    item: SubscriptionItem;
    daysUntil: number;
    formattedDate: string;
  }>;
}

export type RunwayStatus = 'danger' | 'cushion' | 'secure' | 'freedom';

export interface RunwayCalculation {
  totalMonthlyBurnRate: number;
  baseExpenses: number;
  householdExpenses: number;
  subscriptionExpenses: number;
  commitmentExpenses: number;
  liquidCash: number;
  runwayMonths: number;
  runwayYears: number;
  status: RunwayStatus;
  statusLabel: string;
  statusDescription: string;
  targetMonths: number;
  targetAmount: number;
  surplusOrShortfall: number; // positive = surplus, negative = shortfall
}

export interface SurvivalRunwayCalculation extends RunwayCalculation {
  dailyBurnRate: number;
  runwayDays: number;
  isSurvivalMode: boolean;
  includesFixedDeposits: boolean;
}

export interface FdLadderItem {
  holdingId: string;
  name: string;
  principal: number;
  annualRatePercent: number;
  tenureMonths: number;
  placementDate: string;
  maturityDate: string;
  daysUntilMaturity: number;
  isMatured: boolean;
  estimatedInterestPayout: number;
  totalMaturityValue: number;
}

export interface GoalBucketSummary {
  emergencyBalance: number;
  emergencyPercent: number;
  sinkingFundBalance: number;
  sinkingFundPercent: number;
  generalBalance: number;
  generalPercent: number;
  investmentBalance: number;
  investmentPercent: number;
  epfBalance: number;
  totalBalance: number;
}

export type CommitmentBurdenLevel = 'safe' | 'moderate' | 'heavy';

export interface CommitmentPayoffPoint {
  monthIndex: number;
  dueDate: string;
  dueLabel: string;
  payment: number;
  remainingBalance: number;
  isPayoff: boolean;
}

export interface PurchaseCommitmentCalculation {
  principalFinanced: number;
  totalMonthlyPayments: number;
  totalScheduledCommitment: number;
  financingFeeOrInterest: number;
  effectiveMonthlyPayment: number;
  startDate: string;
  payoffDate: string;
  payoffLabel: string;
  incomeBurdenPercent: number;
  burdenLevel: CommitmentBurdenLevel;
  workHoursPerMonth: number;
  runwayBeforeMonths: number;
  runwayDuringMonths: number;
  runwayMonthsLost: number;
  monthlyCashBufferRemaining: number;
  payoffSchedule: CommitmentPayoffPoint[];
}
