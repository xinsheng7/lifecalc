import type { FinancialSnapshot } from '@/src/types/snapshots';

export type GoalTag = 'emergency' | 'sinking_fund' | 'general' | 'investment';

export interface CashHolding {
  id: string;
  name: string;
  balance: number;
  annualRatePercent: number;
  isEpf: boolean;
  isStock?: boolean; // stock/share market value, separate from cash and fixed deposits
  fixedDepositTenureMonths: number | null;
  goalTag?: GoalTag;
  placementDate?: string | null; // ISO YYYY-MM-DD for Fixed Deposit start date
}

export type CommitmentPlanType = 'zero_interest' | 'bnpl' | 'loan' | 'custom';

export interface Purchase {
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
  | '5years';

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
  renewalDate?: string | null; // ISO YYYY-MM-DD for annual renewal reminder
  isActive: boolean;
  notes?: string;
}

export interface RunwaySettings {
  monthlyBaseExpenses: number; // living expenses (rent/mortgage, food, essentials)
  includeSubscriptions: boolean;
  targetRunwayMonths: number; // target cushion (e.g. 6 months)
}

export type FinanceTab = 'cash' | 'runway' | 'subscriptions' | 'lists' | 'snapshots';

export interface FinanceState {
  snapshots?: FinancialSnapshot[];
  activeTab?: FinanceTab;
  holdings: CashHolding[];
  includeEpf: boolean;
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
