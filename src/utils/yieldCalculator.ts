import type { CashHolding, ProjectionPeriod, Purchase } from '@/src/types/finance';

export const PROJECTION_PERIODS: ReadonlyArray<{
  value: ProjectionPeriod;
  label: string;
  shortLabel: string;
  days: number;
}> = [
  { value: '1month', label: '1 Month', shortLabel: '1M', days: 30 },
  { value: '3months', label: '3 Months', shortLabel: '3M', days: 90 },
  { value: '6months', label: '6 Months', shortLabel: '6M', days: 182 },
  { value: '1year', label: '1 Year', shortLabel: '1Y', days: 365 },
  { value: '3years', label: '3 Years', shortLabel: '3Y', days: 1095 },
  { value: '5years', label: '5 Years', shortLabel: '5Y', days: 1825 },
];

function safeAmount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function annualRateDecimal(annualRatePercent: number): number {
  return safeAmount(annualRatePercent) / 100;
}

export function getIncludedHoldings(holdings: CashHolding[], includeEpf: boolean): CashHolding[] {
  return includeEpf ? holdings : holdings.filter((holding) => !holding.isEpf);
}

export function calculateDailyInterest(balance: number, annualRatePercent: number): number {
  return (safeAmount(balance) * annualRateDecimal(annualRatePercent)) / 365;
}

export function calculateMonthlyInterest(balance: number, annualRatePercent: number): number {
  return (safeAmount(balance) * annualRateDecimal(annualRatePercent)) / 12;
}

export function calculateAnnualInterest(balance: number, annualRatePercent: number): number {
  return safeAmount(balance) * annualRateDecimal(annualRatePercent);
}

export function calculateFutureValue(principal: number, annualRatePercent: number, days: number): number {
  const safePrincipal = safeAmount(principal);
  const safeDays = safeAmount(days);
  const dailyRate = annualRateDecimal(annualRatePercent) / 365;
  return safePrincipal * Math.pow(1 + dailyRate, safeDays);
}

export function calculateInterestEarned(principal: number, annualRatePercent: number, days: number): number {
  return calculateFutureValue(principal, annualRatePercent, days) - safeAmount(principal);
}

export function calculatePurchaseOpportunityCost(purchasePrice: number, annualRatePercent: number, days: number) {
  const price = safeAmount(purchasePrice);
  const futureValue = calculateFutureValue(price, annualRatePercent, days);
  const lostInterest = futureValue - price;
  return { futureValue, lostInterest, opportunityAdjustedCost: price + lostInterest };
}

export function calculatePortfolioBalance(holdings: CashHolding[]): number {
  return holdings.reduce((total, holding) => total + safeAmount(holding.balance), 0);
}

export function calculatePortfolioDailyInterest(holdings: CashHolding[]): number {
  return holdings.reduce(
    (total, holding) => total + calculateDailyInterest(holding.balance, holding.annualRatePercent),
    0,
  );
}

export function calculatePortfolioMonthlyInterest(holdings: CashHolding[]): number {
  return holdings.reduce(
    (total, holding) => total + calculateMonthlyInterest(holding.balance, holding.annualRatePercent),
    0,
  );
}

export function calculatePortfolioAnnualInterest(holdings: CashHolding[]): number {
  return holdings.reduce(
    (total, holding) => total + calculateAnnualInterest(holding.balance, holding.annualRatePercent),
    0,
  );
}

export function calculateWeightedAnnualRate(holdings: CashHolding[]): number {
  const balance = calculatePortfolioBalance(holdings);
  if (balance === 0) return 0;
  return (calculatePortfolioAnnualInterest(holdings) / balance) * 100;
}

export function calculatePortfolioFutureValue(holdings: CashHolding[], days: number): number {
  return holdings.reduce(
    (total, holding) => total + calculateFutureValue(holding.balance, holding.annualRatePercent, days),
    0,
  );
}

export function calculatePortfolioInterestEarned(holdings: CashHolding[], days: number): number {
  return calculatePortfolioFutureValue(holdings, days) - calculatePortfolioBalance(holdings);
}

export function calculatePortfolioPurchaseOpportunityCost(
  holdings: CashHolding[],
  purchasePrice: number,
  days: number,
) {
  const price = safeAmount(purchasePrice);
  const totalBalance = calculatePortfolioBalance(holdings);

  if (price === 0 || totalBalance === 0) {
    return { futureValue: price, lostInterest: 0, opportunityAdjustedCost: price };
  }

  const futureValue = holdings.reduce((total, holding) => {
    const proportionalWithdrawal = price * (safeAmount(holding.balance) / totalBalance);
    return total + calculateFutureValue(proportionalWithdrawal, holding.annualRatePercent, days);
  }, 0);
  const lostInterest = futureValue - price;

  return { futureValue, lostInterest, opportunityAdjustedCost: price + lostInterest };
}

export interface ScheduledPurchaseOpportunityCost {
  scheduledTotal: number;
  paymentsMade: number;
  paymentsRemaining: number;
  lostInterest: number;
  opportunityAdjustedCashImpact: number;
}

export function calculatePurchaseScheduledTotal(purchase: Purchase): number {
  if (purchase.paymentMode === 'cash') return safeAmount(purchase.price);
  const months = Math.max(1, Math.round(safeAmount(purchase.installmentMonths)));
  return safeAmount(purchase.downPayment) + safeAmount(purchase.monthlyPayment) * months;
}

export function calculateScheduledPurchaseOpportunityCost(
  holdings: CashHolding[],
  purchase: Purchase,
  horizonDays: number,
): ScheduledPurchaseOpportunityCost {
  const horizon = Math.round(safeAmount(horizonDays));
  const scheduledTotal = calculatePurchaseScheduledTotal(purchase);
  const payments = purchase.paymentMode === 'cash'
    ? [{ day: 0, amount: safeAmount(purchase.price) }]
    : [
        { day: 0, amount: safeAmount(purchase.downPayment) },
        ...Array.from(
          { length: Math.max(1, Math.round(safeAmount(purchase.installmentMonths))) },
          (_, index) => ({ day: (index + 1) * 30, amount: safeAmount(purchase.monthlyPayment) }),
        ),
      ];

  let paymentsMade = 0;
  let lostInterest = 0;
  const portfolioAtHorizon = calculatePortfolioFutureValue(holdings, horizon);

  for (const payment of payments) {
    if (payment.amount === 0 || payment.day > horizon) continue;
    paymentsMade += payment.amount;
    const portfolioAtPaymentDate = calculatePortfolioFutureValue(holdings, payment.day);
    if (portfolioAtPaymentDate > 0) {
      lostInterest += payment.amount * Math.max(0, portfolioAtHorizon / portfolioAtPaymentDate - 1);
    }
  }

  return {
    scheduledTotal,
    paymentsMade,
    paymentsRemaining: Math.max(0, scheduledTotal - paymentsMade),
    lostInterest,
    opportunityAdjustedCashImpact: paymentsMade + lostInterest,
  };
}

export function getProjectionPeriod(period: ProjectionPeriod) {
  return PROJECTION_PERIODS.find((option) => option.value === period) ?? PROJECTION_PERIODS[3];
}
