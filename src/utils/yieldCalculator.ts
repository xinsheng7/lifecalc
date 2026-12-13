import type {
  CashHolding,
  CommitmentBurdenLevel,
  CommitmentPayoffPoint,
  InstallmentVsDiscountComparison,
  PortfolioAllocation,
  ProjectionPeriod,
  Purchase,
  PurchaseCommitmentCalculation,
} from '@/src/types/finance';

export const PROJECTION_PERIODS: ReadonlyArray<{
  value: ProjectionPeriod;
  label: string;
  shortLabel: string;
  days: number;
  months: number;
}> = [
  { value: '1month', label: '1 Month', shortLabel: '1M', days: 30, months: 1 },
  { value: '3months', label: '3 Months', shortLabel: '3M', days: 90, months: 3 },
  { value: '6months', label: '6 Months', shortLabel: '6M', days: 182, months: 6 },
  { value: '9months', label: '9 Months', shortLabel: '9M', days: 270, months: 9 },
  { value: '10months', label: '10 Months', shortLabel: '10M', days: 300, months: 10 },
  { value: '1year', label: '1 Year', shortLabel: '1Y', days: 365, months: 12 },
  { value: '3years', label: '3 Years', shortLabel: '3Y', days: 1095, months: 36 },
  { value: '5years', label: '5 Years', shortLabel: '5Y', days: 1825, months: 60 },
  { value: '10years', label: '10 Years', shortLabel: '10Y', days: 3650, months: 120 },
  { value: '20years', label: '20 Years', shortLabel: '20Y', days: 7300, months: 240 },
  { value: '30years', label: '30 Years', shortLabel: '30Y', days: 10950, months: 360 },
  { value: '40years', label: '40 Years', shortLabel: '40Y', days: 14600, months: 480 },
  { value: '50years', label: '50 Years', shortLabel: '50Y', days: 18250, months: 600 },
];

function safeAmount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function annualRateDecimal(annualRatePercent: number): number {
  return safeAmount(annualRatePercent) / 100;
}

export function getIncludedHoldings(holdings: CashHolding[], includeEpf: boolean, includeStock = true): CashHolding[] {
  return includeEpf && includeStock
    ? holdings
    : holdings.filter(holding => (includeEpf || !holding.isEpf) && (includeStock || !holding.isStock));
}

export function isFixedDeposit(holding: CashHolding): boolean {
  return !holding.isEpf
    && !holding.isStock
    && Number.isInteger(holding.fixedDepositTenureMonths)
    && (holding.fixedDepositTenureMonths ?? 0) > 0;
}

export function getLiquidHoldings(holdings: CashHolding[]): CashHolding[] {
  return holdings.filter((holding) => !holding.isEpf && !holding.isStock && !isFixedDeposit(holding));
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

export function calculateFixedDepositMaturityInterest(holding: CashHolding): number {
  if (!isFixedDeposit(holding)) return 0;
  const tenureMonths = holding.fixedDepositTenureMonths ?? 0;
  return safeAmount(holding.balance) * annualRateDecimal(holding.annualRatePercent) * (tenureMonths / 12);
}

export function calculateFixedDepositMaturityValue(holding: CashHolding): number {
  return safeAmount(holding.balance) + calculateFixedDepositMaturityInterest(holding);
}

/** Calendar dates shared by account summaries, the FD ladder and projections. */
export function getFixedDepositDates(holding: CashHolding, today = new Date()) {
  const asOf = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const placement = parseIsoDateOrToday(holding.placementDate, asOf);
  const maturity = addCalendarMonthsClamped(placement, holding.fixedDepositTenureMonths ?? 0);
  const daysUntilMaturity = Math.round((maturity.getTime() - asOf.getTime()) / 86_400_000);
  let remainingMonths = 0;
  let remainingDays = 0;
  if (daysUntilMaturity > 0) {
    remainingMonths = (maturity.getUTCFullYear() - asOf.getUTCFullYear()) * 12 + (maturity.getUTCMonth() - asOf.getUTCMonth());
    let anchor = addCalendarMonthsClamped(asOf, remainingMonths);
    if (anchor.getTime() > maturity.getTime()) {
      remainingMonths -= 1;
      anchor = addCalendarMonthsClamped(asOf, remainingMonths);
    }
    remainingDays = Math.max(0, Math.round((maturity.getTime() - anchor.getTime()) / 86_400_000));
  }
  return { asOf, placement, maturity, daysUntilMaturity, remainingMonths, remainingDays };
}

const fdMaturityDateFormatter = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Compact countdown pill + full maturity date label for fixed deposit rows. */
export function formatFixedDepositMaturityBadge(holding: CashHolding, today = new Date()) {
  if (!isFixedDeposit(holding)) return null;
  const fdDates = getFixedDepositDates(holding, today);
  const formatted = fdMaturityDateFormatter.format(fdDates.maturity);
  const shortLabel = fdDates.daysUntilMaturity < 0
    ? 'Matured'
    : fdDates.daysUntilMaturity === 0
      ? 'Today'
      : `${fdDates.remainingMonths}m ${fdDates.remainingDays}d`;
  const tooltip = fdDates.daysUntilMaturity < 0
    ? `Matured ${formatted}`
    : fdDates.daysUntilMaturity === 0
      ? `Matures today · ${formatted}`
      : `${holding.placementDate ? 'Matures' : 'Est. matures'} ${formatted}`;
  return {
    ...fdDates,
    shortLabel,
    tooltip,
    isMaturedOrDue: fdDates.daysUntilMaturity <= 0,
  };
}

export function calculateHoldingFutureValue(holding: CashHolding, days: number, exactMonths?: number, today = new Date()): number {
  if (holding.isStock) return safeAmount(holding.balance);
  if (!isFixedDeposit(holding)) {
    return calculateFutureValue(holding.balance, holding.annualRatePercent, days);
  }

  const tenureMonths = holding.fixedDepositTenureMonths ?? 0;
  if (holding.placementDate) {
    const { asOf, placement, maturity } = getFixedDepositDates(holding, today);
    const duration = maturity.getTime() - placement.getTime();
    const end = asOf.getTime() + safeAmount(days) * 86_400_000;
    // Only future accrual: do not restart the term or count historical earnings twice.
    const accrualMs = Math.max(0, Math.min(end, maturity.getTime()) - Math.max(asOf.getTime(), placement.getTime()));
    return safeAmount(holding.balance) + (duration > 0 ? calculateFixedDepositMaturityInterest(holding) * accrualMs / duration : 0);
  }
  const elapsedMonths = Math.min(
    exactMonths === undefined ? safeAmount(days) * 12 / 365 : safeAmount(exactMonths),
    tenureMonths,
  );
  const interest = safeAmount(holding.balance)
    * annualRateDecimal(holding.annualRatePercent)
    * (elapsedMonths / 12);
  return safeAmount(holding.balance) + interest;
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
    (total, holding) => total + (holding.isStock ? 0 : isFixedDeposit(holding) && holding.placementDate
      ? calculateHoldingFutureValue(holding, 1) - safeAmount(holding.balance)
      : calculateDailyInterest(holding.balance, holding.annualRatePercent)),
    0,
  );
}

export function calculatePortfolioMonthlyInterest(holdings: CashHolding[]): number {
  return holdings.reduce(
    (total, holding) => total + (holding.isStock ? 0 : isFixedDeposit(holding) && holding.placementDate
      ? calculateHoldingFutureValue(holding, 365 / 12) - safeAmount(holding.balance)
      : calculateMonthlyInterest(holding.balance, holding.annualRatePercent)),
    0,
  );
}

export function calculatePortfolioAnnualInterest(holdings: CashHolding[]): number {
  return holdings.reduce(
    (total, holding) => total + (holding.isStock || (isFixedDeposit(holding) && holding.placementDate && getFixedDepositDates(holding).daysUntilMaturity <= 0) ? 0 : calculateAnnualInterest(holding.balance, holding.annualRatePercent)),
    0,
  );
}

export function calculatePortfolioNextTwelveMonthsInterest(holdings: CashHolding[]): number {
  return holdings.reduce(
    (total, holding) => total + calculateHoldingFutureValue(holding, 365, 12) - safeAmount(holding.balance),
    0,
  );
}

export function calculateWeightedAnnualRate(holdings: CashHolding[]): number {
  const balance = calculatePortfolioBalance(holdings);
  if (balance === 0) return 0;
  return (calculatePortfolioAnnualInterest(holdings) / balance) * 100;
}

export function calculatePortfolioFutureValue(holdings: CashHolding[], days: number, exactMonths?: number, today = new Date()): number {
  return holdings.reduce(
    (total, holding) => total + calculateHoldingFutureValue(holding, days, exactMonths, today),
    0,
  );
}

export function calculatePortfolioInterestEarned(holdings: CashHolding[], days: number, exactMonths?: number): number {
  return calculatePortfolioFutureValue(holdings, days, exactMonths) - calculatePortfolioBalance(holdings);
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
    return total + calculateHoldingFutureValue({ ...holding, balance: proportionalWithdrawal }, days);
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
  today = new Date(),
): ScheduledPurchaseOpportunityCost {
  const horizon = Math.round(safeAmount(horizonDays));
  const scheduledTotal = calculatePurchaseScheduledTotal(purchase);
  const asOf = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const start = parseIsoDateOrToday(purchase.startDate, asOf);
  const dayOffset = (date: Date) => Math.round((date.getTime() - asOf.getTime()) / 86_400_000);
  const payments = purchase.paymentMode === 'cash'
    ? [{ day: dayOffset(start), amount: safeAmount(purchase.price) }]
    : [
        { day: dayOffset(start), amount: safeAmount(purchase.downPayment) },
        ...Array.from(
          { length: Math.max(1, Math.round(safeAmount(purchase.installmentMonths))) },
          (_, index) => ({ day: dayOffset(addCalendarMonthsClamped(start, index + 1)), amount: safeAmount(purchase.monthlyPayment) }),
        ),
      ];

  let paymentsMade = 0;
  let lostInterest = 0;
  const portfolioAtHorizon = calculatePortfolioFutureValue(holdings, horizon, undefined, today);
  const pastPayments = payments.filter(payment => payment.day < 0).reduce((total, payment) => total + payment.amount, 0);

  for (const payment of payments) {
    if (payment.amount === 0 || payment.day < 0 || payment.day > horizon) continue;
    paymentsMade += payment.amount;
    const portfolioAtPaymentDate = calculatePortfolioFutureValue(holdings, payment.day, undefined, today);
    if (portfolioAtPaymentDate > 0) {
      lostInterest += payment.amount * Math.max(0, portfolioAtHorizon / portfolioAtPaymentDate - 1);
    }
  }

  return {
    scheduledTotal,
    paymentsMade,
    paymentsRemaining: Math.max(0, scheduledTotal - pastPayments - paymentsMade),
    lostInterest,
    opportunityAdjustedCashImpact: paymentsMade + lostInterest,
  };
}

export function getProjectionPeriod(period: ProjectionPeriod) {
  return PROJECTION_PERIODS.find((option) => option.value === period)
    ?? PROJECTION_PERIODS.find((option) => option.value === '1year')
    ?? PROJECTION_PERIODS[0];
}

export function calculatePortfolioAllocation(holdings: CashHolding[], includeEpf: boolean, includeStock = true): PortfolioAllocation {
  const included = getIncludedHoldings(holdings, includeEpf, includeStock);
  let flexibleBalance = 0;
  let fixedDepositBalance = 0;
  let stockBalance = 0;
  let epfBalance = 0;

  for (const holding of included) {
    const bal = safeAmount(holding.balance);
    if (holding.isEpf) {
      epfBalance += bal;
    } else if (isFixedDeposit(holding)) {
      fixedDepositBalance += bal;
    } else if (holding.isStock) {
      stockBalance += bal;
    } else {
      flexibleBalance += bal;
    }
  }

  const totalBalance = flexibleBalance + fixedDepositBalance + stockBalance + epfBalance;
  const flexiblePercent = totalBalance > 0 ? (flexibleBalance / totalBalance) * 100 : 0;
  const fixedDepositPercent = totalBalance > 0 ? (fixedDepositBalance / totalBalance) * 100 : 0;
  const stockPercent = totalBalance > 0 ? (stockBalance / totalBalance) * 100 : 0;
  const epfPercent = totalBalance > 0 ? (epfBalance / totalBalance) * 100 : 0;

  return {
    flexibleBalance,
    flexiblePercent,
    fixedDepositBalance,
    fixedDepositPercent,
    stockBalance,
    stockPercent,
    epfBalance,
    epfPercent,
    totalBalance,
  };
}

export function calculateInstallmentVsDiscountOpportunity(
  holdings: CashHolding[],
  purchase: Purchase,
  horizonDays = 365,
  today = new Date(),
): InstallmentVsDiscountComparison {
  const discountPercent = Math.min(100, safeAmount(purchase.cashDiscountPercent ?? 0));
  const price = safeAmount(purchase.price);
  const discountAmount = price * (discountPercent / 100);
  const discountedCashPrice = Math.max(0, price - discountAmount);

  const scheduledTotal = calculatePurchaseScheduledTotal(purchase);
  const dates = calculatePurchaseCommitment(purchase, 4000, 30, 3500, 0, today);
  const asOf = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const comparisonDays = Math.max(horizonDays, Math.round((new Date(dates.payoffDate).getTime() - asOf.getTime()) / 86_400_000));
  const installmentCost = calculateScheduledPurchaseOpportunityCost(holdings, purchase, comparisonDays, today);

  const discountedCashPurchase: Purchase = {
    ...purchase,
    price: discountedCashPrice,
    paymentMode: 'cash',
  };
  const cashCost = calculateScheduledPurchaseOpportunityCost(holdings, discountedCashPurchase, comparisonDays, today);

  const installmentTotalCost = scheduledTotal + installmentCost.lostInterest;
  const discountCashTotalCost = discountedCashPrice + cashCost.lostInterest;
  const installmentNetAdvantage = discountCashTotalCost - installmentTotalCost;

  return {
    comparisonDays,
    discountPercent,
    discountAmount,
    discountedCashPrice,
    scheduledTotal,
    installmentLostInterest: installmentCost.lostInterest,
    discountCashLostInterest: cashCost.lostInterest,
    installmentTotalCost,
    discountCashTotalCost,
    installmentNetAdvantage,
  };
}

function parseIsoDateOrToday(value: string | null | undefined, fallback: Date): Date {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value) return parsed;
  }
  return fallback;
}

function addCalendarMonthsClamped(date: Date, months: number): Date {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return target;
}

const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function calculatePurchaseCommitment(
  purchase: Purchase,
  monthlyIncome = 4000,
  hourlyRate = 30,
  currentMonthlyBurn = 3500,
  liquidBalance = 0,
  today = new Date(),
): PurchaseCommitmentCalculation {
  const price = safeAmount(purchase.price);
  const downPayment = safeAmount(purchase.downPayment);
  const months = Math.max(1, Math.round(safeAmount(purchase.installmentMonths) || 1));
  const monthlyPayment = safeAmount(purchase.monthlyPayment);
  const principalFinanced = Math.max(0, price - downPayment);
  const totalMonthlyPayments = monthlyPayment * months;
  const totalScheduledCommitment = downPayment + totalMonthlyPayments;
  const financingFeeOrInterest = Math.max(0, totalScheduledCommitment - price);

  const safeIncome = Math.max(1, safeAmount(monthlyIncome));
  const incomeBurdenPercent = (monthlyPayment / safeIncome) * 100;
  const burdenLevel: CommitmentBurdenLevel = incomeBurdenPercent < 10
    ? 'safe'
    : incomeBurdenPercent <= 20
      ? 'moderate'
      : 'heavy';

  const safeHourlyRate = Math.max(1, safeAmount(hourlyRate));
  const workHoursPerMonth = monthlyPayment / safeHourlyRate;

  const safeBurn = safeAmount(currentMonthlyBurn);
  const burnWithCommitment = safeBurn + (purchase.paymentMode === 'installment' ? monthlyPayment : 0);
  const safeLiquid = safeAmount(liquidBalance);
  const runwayBeforeMonths = safeBurn > 0 ? safeLiquid / safeBurn : 999;
  const upfront = purchase.paymentMode === 'cash' ? price : downPayment;
  const runwayDuringMonths = burnWithCommitment > 0 ? Math.max(0, safeLiquid - upfront) / burnWithCommitment : 999;
  const runwayMonthsLost = Math.max(0, runwayBeforeMonths - runwayDuringMonths);
  const monthlyCashBufferRemaining = Math.max(0, safeIncome - safeBurn - (purchase.paymentMode === 'installment' ? monthlyPayment : 0));

  const baseDate = parseIsoDateOrToday(purchase.startDate, new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())));
  const payoffSchedule: CommitmentPayoffPoint[] = [];

  for (let m = 1; m <= months; m += 1) {
    const dueDate = addCalendarMonthsClamped(baseDate, m);
    const remainingBalance = Math.max(0, totalMonthlyPayments - (monthlyPayment * m));
    payoffSchedule.push({
      monthIndex: m,
      dueDate: dueDate.toISOString().slice(0, 10),
      dueLabel: MONTH_YEAR_FORMATTER.format(dueDate),
      payment: monthlyPayment,
      remainingBalance: Math.round(remainingBalance * 100) / 100,
      isPayoff: m === months,
    });
  }

  const finalPoint = payoffSchedule[payoffSchedule.length - 1];
  const payoffDate = finalPoint ? finalPoint.dueDate : baseDate.toISOString().slice(0, 10);
  const payoffLabel = finalPoint ? finalPoint.dueLabel : MONTH_YEAR_FORMATTER.format(baseDate);

  return {
    principalFinanced,
    totalMonthlyPayments,
    totalScheduledCommitment,
    financingFeeOrInterest,
    effectiveMonthlyPayment: monthlyPayment,
    startDate: baseDate.toISOString().slice(0, 10),
    payoffDate,
    payoffLabel,
    incomeBurdenPercent,
    burdenLevel,
    workHoursPerMonth,
    runwayBeforeMonths,
    runwayDuringMonths,
    runwayMonthsLost,
    monthlyCashBufferRemaining,
    payoffSchedule,
  };
}

export function getTrackedCommitment(purchase: Purchase, today = new Date()) {
  if (purchase.paymentMode !== 'installment' || purchase.isActiveCommitment === false) return { monthlyPayment: 0, remainingMonths: 0 };
  const calculation = calculatePurchaseCommitment(purchase, 0, 0, 0, 0, today);
  const todayIso = new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const remainingMonths = calculation.payoffSchedule.filter(point => point.dueDate >= todayIso).length;
  return { monthlyPayment: remainingMonths > 0 ? safeAmount(purchase.monthlyPayment) : 0, remainingMonths };
}
