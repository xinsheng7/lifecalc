export type GoalTag = 'emergency' | 'sinking_fund' | 'general' | 'investment';

export interface CashHolding {
  id: string;
  name: string;
  balance: number;
  annualRatePercent: number;
  isEpf: boolean;
  fixedDepositTenureMonths: number | null;
  goalTag?: GoalTag;
  placementDate?: string | null; // ISO YYYY-MM-DD for Fixed Deposit start date
}

export interface Purchase {
  name: string;
  price: number;
  paymentMode: 'cash' | 'installment';
  downPayment: number;
  monthlyPayment: number;
  installmentMonths: number;
  cashDiscountPercent?: number;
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

export type FinanceTab = 'cash' | 'runway' | 'subscriptions';

export interface FinanceState {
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
  epfBalance: number;
  epfPercent: number;
  totalBalance: number;
}

export interface InstallmentVsDiscountComparison {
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
