import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  root: process.cwd(),
  appType: 'custom',
  server: { middlewareMode: true },
  resolve: { alias: { '@': process.cwd() } },
  optimizeDeps: { noDiscovery: true },
});

try {
  const commute = await server.ssrLoadModule('/src/utils/commuteCalculator.ts');
  const finance = await server.ssrLoadModule('/src/utils/yieldCalculator.ts');
  const travel = await server.ssrLoadModule('/src/utils/travelCalculator.ts');
  const subscriptions = await server.ssrLoadModule('/src/utils/subscriptionCalculator.ts');
  const runway = await server.ssrLoadModule('/src/utils/runwayCalculator.ts');
  const formatters = await server.ssrLoadModule('/src/utils/formatters.ts');
  const defaults = await server.ssrLoadModule('/src/state/defaults.ts');
  const backups = await server.ssrLoadModule('/src/utils/backup.ts');

  const closeTo = (actual, expected, tolerance = 1e-9) => {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
  };

  const highway = { name: 'Highway', distanceKm: 28, travelTimeMinutes: 32, fuelConsumptionLPer100Km: 7.2, tollCost: 4.8, parkingCost: 0 };
  const normal = { name: 'Normal Road', distanceKm: 23, travelTimeMinutes: 51, fuelConsumptionLPer100Km: 8.5, tollCost: 0, parkingCost: 0 };
  const settings = { fuelPricePerLiter: 2.05, officeDaysPerMonth: 22, tripsPerDay: 2, hourlyTimeValue: 30 };
  const highwayResult = commute.calculateRouteCashCost(highway, settings.fuelPricePerLiter);
  const normalResult = commute.calculateRouteCashCost(normal, settings.fuelPricePerLiter);
  const comparison = commute.calculateCommuteComparison(highway, normal, settings);
  const monthly = commute.calculateMonthlyImpact(comparison, settings);

  closeTo(highwayResult.fuelUsedLiters, 2.016);
  closeTo(highwayResult.totalCashCost, 8.9328);
  closeTo(normalResult.totalCashCost, 4.00775);
  assert.equal(comparison.outcome, 'trade-off');
  assert.equal(comparison.fasterRoute.name, 'Highway');
  assert.equal(comparison.timeSavedMinutes, 19);
  closeTo(comparison.extraCost, 4.92505);
  closeTo(comparison.costPerHourSaved, 15.5527894736842);
  assert.equal(monthly.tripsPerMonth, 44);
  closeTo(monthly.costDifference, 216.7022);
  assert.equal(monthly.timeSavedMinutes, 836);
  assert.equal(formatters.formatHoursAndMinutes(836), '13h 56m');

  const annual = commute.calculateAnnualImpact(comparison, settings);
  assert.equal(annual.tripsPerYear, 528);
  closeTo(annual.costDifference, 2600.4264);
  assert.equal(annual.timeSavedMinutes, 10032);
  assert.equal(formatters.formatHoursAndMinutes(annual.timeSavedMinutes), '167h 12m');

  const verdictWorth = commute.evaluateCommuteVerdict(comparison, 30);
  assert.equal(verdictWorth.status, 'worth-it');
  assert.equal(verdictWorth.label, 'Worth taking');

  const verdictExpensive = commute.evaluateCommuteVerdict(comparison, 10);
  assert.equal(verdictExpensive.status, 'not-worth-it');
  assert.equal(verdictExpensive.label, 'Expensive time');

  const verdictNoBenchmark = commute.evaluateCommuteVerdict(comparison, 0);
  assert.equal(verdictNoBenchmark.status, 'no-benchmark');

  const exactRoute = (name, travelTimeMinutes, tollCost) => ({ name, travelTimeMinutes, tollCost, distanceKm: 0, fuelConsumptionLPer100Km: 0, parkingCost: 0 });
  assert.equal(commute.calculateCommuteComparison(exactRoute('A', 40, 4), exactRoute('B', 40, 5), settings).outcome, 'same-time');
  assert.equal(commute.calculateCommuteComparison(exactRoute('A', 30, 4), exactRoute('B', 45, 5), settings).outcome, 'faster-cheaper');
  assert.equal(commute.calculateCommuteComparison(exactRoute('A', 30, 5), exactRoute('B', 45, 5), settings).outcome, 'faster-same-cost');
  assert.equal(commute.calculateRouteCashCost(highway, -2).fuelCost, 0);

  assert.equal(commute.evaluateCommuteVerdict(commute.calculateCommuteComparison(exactRoute('A', 40, 4), exactRoute('B', 40, 5), settings)).status, 'same-time');
  assert.equal(commute.evaluateCommuteVerdict(commute.calculateCommuteComparison(exactRoute('A', 30, 4), exactRoute('B', 45, 5), settings)).status, 'clear-win');

  closeTo(finance.calculateDailyInterest(45000, 4), 4.93150684931507);
  assert.equal(finance.calculateMonthlyInterest(45000, 4), 150);
  assert.equal(finance.calculateAnnualInterest(45000, 4), 1800);
  closeTo(finance.calculateFutureValue(45000, 4, 365), 46836.382190958735, 1e-6);
  closeTo(finance.calculateInterestEarned(45000, 4, 365), 1836.382190958735, 1e-6);
  closeTo(finance.calculatePurchaseOpportunityCost(4699, 4, 365).lostInterest, 191.759109229225, 1e-6);
  closeTo(finance.calculatePurchaseOpportunityCost(4699, 4, 1095).lostInterest, 599.072871357927, 1e-6);
  closeTo(finance.calculatePurchaseOpportunityCost(4699, 4, 1825).lostInterest, 1040.308668310704, 1e-6);
  assert.equal(finance.calculateInterestEarned(45000, 0, 1825), 0);

  const holdings = [
    { id: 'a', name: 'A', balance: 30000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null },
    { id: 'b', name: 'B', balance: 20000, annualRatePercent: 5, isEpf: false, fixedDepositTenureMonths: null },
  ];
  assert.equal(finance.calculatePortfolioBalance(holdings), 50000);
  closeTo(finance.calculateWeightedAnnualRate(holdings), 3.8);
  closeTo(finance.calculatePortfolioDailyInterest(holdings), 5.205479452054795);
  closeTo(finance.calculatePortfolioMonthlyInterest(holdings), 158.33333333333334);
  assert.equal(finance.calculatePortfolioAnnualInterest(holdings), 1900);
  closeTo(finance.calculatePortfolioFutureValue(holdings, 365), 51938.947837365478, 1e-6);
  closeTo(finance.calculatePortfolioInterestEarned(holdings, 365), 1938.947837365478, 1e-6);
  const portfolioPurchase = finance.calculatePortfolioPurchaseOpportunityCost(holdings, 10000, 365);
  closeTo(portfolioPurchase.lostInterest, 387.789567473095, 1e-6);
  closeTo(portfolioPurchase.opportunityAdjustedCost, 10387.789567473095, 1e-6);
  const installmentPurchase = {
    name: 'Laptop',
    price: 10000,
    paymentMode: 'installment',
    downPayment: 1000,
    monthlyPayment: 400,
    installmentMonths: 24,
  };
  assert.equal(finance.calculatePurchaseScheduledTotal(installmentPurchase), 10600);
  const installmentYear1 = finance.calculateScheduledPurchaseOpportunityCost(holdings, installmentPurchase, 365);
  assert.equal(installmentYear1.paymentsMade, 5800);
  assert.equal(installmentYear1.paymentsRemaining, 4800);
  closeTo(installmentYear1.lostInterest, 124.917428768639, 1e-6);
  const installmentYear3 = finance.calculateScheduledPurchaseOpportunityCost(holdings, installmentPurchase, 1095);
  assert.equal(installmentYear3.paymentsMade, 10600);
  assert.equal(installmentYear3.paymentsRemaining, 0);
  closeTo(installmentYear3.lostInterest, 874.683015375243, 1e-6);
  const installmentYear5 = finance.calculateScheduledPurchaseOpportunityCost(holdings, installmentPurchase, 1825);
  closeTo(installmentYear5.lostInterest, 1790.284096982035, 1e-6);
  const installmentDay29 = finance.calculateScheduledPurchaseOpportunityCost(holdings, installmentPurchase, 29);
  assert.equal(installmentDay29.paymentsMade, 1000);
  closeTo(installmentDay29.lostInterest, 3.023876173829, 1e-6);
  const installmentDay30 = finance.calculateScheduledPurchaseOpportunityCost(holdings, installmentPurchase, 30);
  assert.equal(installmentDay30.paymentsMade, 1400);
  closeTo(installmentDay30.lostInterest, 3.128321538574, 1e-6);
  const cashPurchase = { ...installmentPurchase, paymentMode: 'cash' };
  closeTo(
    finance.calculateScheduledPurchaseOpportunityCost(holdings, cashPurchase, 365).lostInterest,
    portfolioPurchase.lostInterest,
    1e-6,
  );
  closeTo(
    finance.calculatePortfolioFutureValue([...holdings].reverse(), 365),
    finance.calculatePortfolioFutureValue(holdings, 365),
    1e-6,
  );
  assert.equal(finance.calculateWeightedAnnualRate([]), 0);
  assert.equal(finance.calculatePortfolioFutureValue([], 365), 0);

  const fixedDeposits = [3, 6, 9, 10, 12].map((months) => ({
    id: `fd-${months}`,
    name: `${months}-month FD`,
    balance: 12000,
    annualRatePercent: 6,
    isEpf: false,
    fixedDepositTenureMonths: months,
  }));
  for (const fixedDeposit of fixedDeposits) {
    const tenureMonths = fixedDeposit.fixedDepositTenureMonths;
    const maturityDays = tenureMonths * 365 / 12;
    const expectedInterest = 12000 * 0.06 * (tenureMonths / 12);
    const expectedMaturityValue = 12000 + expectedInterest;

    assert.equal(finance.isFixedDeposit(fixedDeposit), true);
    closeTo(finance.calculateFixedDepositMaturityInterest(fixedDeposit), expectedInterest);
    closeTo(finance.calculateFixedDepositMaturityValue(fixedDeposit), expectedMaturityValue);
    assert.ok(finance.calculateHoldingFutureValue(fixedDeposit, maturityDays - 1) < expectedMaturityValue);
    closeTo(finance.calculateHoldingFutureValue(fixedDeposit, maturityDays), expectedMaturityValue);
    closeTo(finance.calculateHoldingFutureValue(fixedDeposit, maturityDays + 365), expectedMaturityValue);
  }
  assert.deepEqual(
    fixedDeposits.map((holding) => finance.calculateFixedDepositMaturityInterest(holding)),
    [180, 360, 540, 600, 720],
  );
  closeTo(finance.calculateHoldingFutureValue(fixedDeposits[0], 45), 12000 + (720 * 45 / 365));
  closeTo(finance.calculateHoldingFutureValue(fixedDeposits[0], 45, 1.5), 12090);
  closeTo(
    finance.calculateHoldingFutureValue(holdings[0], 365),
    finance.calculateFutureValue(holdings[0].balance, holdings[0].annualRatePercent, 365),
  );
  assert.equal(finance.isFixedDeposit(holdings[0]), false);
  assert.equal(finance.calculateFixedDepositMaturityInterest(holdings[0]), 0);
  assert.equal(finance.calculateFixedDepositMaturityValue(holdings[0]), holdings[0].balance);

  const eighteenMonthFd = {
    id: 'fd-18',
    name: '18-month FD',
    balance: 12000,
    annualRatePercent: 6,
    isEpf: false,
    fixedDepositTenureMonths: 18,
  };
  const mixedHoldings = [holdings[0], fixedDeposits[1], eighteenMonthFd];
  closeTo(
    finance.calculatePortfolioFutureValue(mixedHoldings, 365),
    finance.calculateFutureValue(30000, 3, 365) + 12360 + 12720,
    1e-6,
  );
  closeTo(
    finance.calculatePortfolioNextTwelveMonthsInterest(mixedHoldings),
    finance.calculateInterestEarned(30000, 3, 365) + 360 + 720,
  );
  closeTo(finance.calculateWeightedAnnualRate(mixedHoldings), 4.333333333333333);
  closeTo(finance.calculatePortfolioPurchaseOpportunityCost([fixedDeposits[1]], 6000, 365).lostInterest, 180);
  closeTo(
    finance.calculateScheduledPurchaseOpportunityCost(
      [fixedDeposits[1]],
      { name: 'FD-funded purchase', price: 6000, paymentMode: 'cash', downPayment: 0, monthlyPayment: 0, installmentMonths: 1 },
      365,
    ).lostInterest,
    180,
  );

  const epfHolding = { id: 'epf', name: 'EPF', balance: 10000, annualRatePercent: 6, isEpf: true, fixedDepositTenureMonths: null };
  const holdingsWithEpf = [...holdings, epfHolding];
  const withoutEpf = finance.getIncludedHoldings(holdingsWithEpf, false);
  const withEpf = finance.getIncludedHoldings(holdingsWithEpf, true);
  assert.deepEqual(withoutEpf.map((holding) => holding.id), ['a', 'b']);
  assert.equal(withEpf, holdingsWithEpf);
  assert.equal(holdingsWithEpf.length, 3);
  assert.equal(finance.calculatePortfolioBalance(withoutEpf), 50000);
  assert.equal(finance.calculatePortfolioBalance(withEpf), 60000);
  assert.equal(finance.calculatePortfolioAnnualInterest(withoutEpf), 1900);
  assert.equal(finance.calculatePortfolioAnnualInterest(withEpf), 2500);
  closeTo(finance.calculateWeightedAnnualRate(withEpf), 4.166666666666667);
  assert.ok(finance.calculatePortfolioFutureValue(withEpf, 365) > finance.calculatePortfolioFutureValue(withoutEpf, 365));
  assert.ok(
    finance.calculatePortfolioPurchaseOpportunityCost(withEpf, 10000, 365).lostInterest
      > finance.calculatePortfolioPurchaseOpportunityCost(withoutEpf, 10000, 365).lostInterest,
  );
  assert.ok(
    finance.calculateScheduledPurchaseOpportunityCost(withEpf, installmentPurchase, 365).lostInterest
      > finance.calculateScheduledPurchaseOpportunityCost(withoutEpf, installmentPurchase, 365).lostInterest,
  );
  const excludedEpfOnly = finance.getIncludedHoldings([epfHolding], false);
  assert.equal(finance.calculatePortfolioBalance(excludedEpfOnly), 0);
  assert.equal(finance.calculatePortfolioFutureValue(excludedEpfOnly, 365), 0);
  assert.equal(finance.calculateScheduledPurchaseOpportunityCost(excludedEpfOnly, cashPurchase, 365).lostInterest, 0);
  assert.deepEqual(
    finance.getLiquidHoldings([holdings[0], fixedDeposits[0], epfHolding]).map((holding) => holding.id),
    ['a'],
  );
  const allocWithEpf = finance.calculatePortfolioAllocation([holdings[0], fixedDeposits[0], epfHolding], true);
  assert.equal(allocWithEpf.totalBalance, 52000);
  assert.equal(allocWithEpf.flexibleBalance, 30000);
  assert.equal(allocWithEpf.fixedDepositBalance, 12000);
  assert.equal(allocWithEpf.epfBalance, 10000);
  closeTo(allocWithEpf.flexiblePercent, 57.6923076923, 1e-4);

  const allocWithoutEpf = finance.calculatePortfolioAllocation([holdings[0], fixedDeposits[0], epfHolding], false);
  assert.equal(allocWithoutEpf.totalBalance, 42000);
  assert.equal(allocWithoutEpf.epfBalance, 0);
  assert.equal(allocWithoutEpf.epfPercent, 0);

  const discount5Percent = finance.calculateInstallmentVsDiscountOpportunity(
    holdings,
    { ...installmentPurchase, cashDiscountPercent: 5 },
    365,
  );
  assert.equal(discount5Percent.discountPercent, 5);
  assert.equal(discount5Percent.discountAmount, 500);
  assert.equal(discount5Percent.discountedCashPrice, 9500);
  assert.ok(discount5Percent.installmentTotalCost > 0);
  assert.ok(discount5Percent.discountCashTotalCost > 0);

  assert.equal(finance.getProjectionPeriod('9months').days, 270);
  assert.equal(finance.getProjectionPeriod('10months').days, 300);
  assert.equal(finance.getProjectionPeriod('6months').days, 182);
  assert.equal(finance.getProjectionPeriod('6months').months, 6);
  closeTo(
    finance.calculatePortfolioFutureValue([eighteenMonthFd], 365, finance.getProjectionPeriod('1year').months),
    12720,
  );
  assert.equal(finance.getProjectionPeriod('not-a-period').value, '1year');

  const restoredCommute = defaults.normalizeCommuteState({ routeA: { travelTimeMinutes: 30.6 }, settings: { tripsPerDay: 1.5 } });
  assert.equal(restoredCommute.routeA.travelTimeMinutes, 31);
  assert.equal(restoredCommute.settings.tripsPerDay, 2);
  assert.equal(restoredCommute.routeB.name, 'Normal Road');
  const restoredFinance = defaults.normalizeFinanceState({ holdings: null, settings: null, purchase: { price: -100 }, projectionPeriod: 'invalid' });
  assert.equal(restoredFinance.holdings.length, 4);
  assert.equal(restoredFinance.includeEpf, false);
  assert.equal(restoredFinance.holdings[3].isEpf, true);
  assert.equal(restoredFinance.holdings[2].fixedDepositTenureMonths, 6);
  assert.equal(restoredFinance.purchase.price, 0);
  assert.equal(restoredFinance.projectionPeriod, '1year');
  const migratedFinance = defaults.normalizeFinanceState({ settings: { balance: 12345, annualRatePercent: 2.75 } });
  assert.equal(migratedFinance.holdings.length, 2);
  assert.equal(migratedFinance.holdings[0].name, 'Main savings');
  assert.equal(migratedFinance.holdings[0].balance, 12345);
  assert.equal(migratedFinance.holdings[0].annualRatePercent, 2.75);
  assert.equal(migratedFinance.holdings[0].isEpf, false);
  assert.equal(migratedFinance.holdings[0].fixedDepositTenureMonths, null);
  assert.equal(migratedFinance.holdings[1].isEpf, true);
  assert.equal(migratedFinance.holdings[1].fixedDepositTenureMonths, null);
  assert.equal(migratedFinance.includeEpf, false);
  assert.equal(migratedFinance.purchase.paymentMode, 'cash');
  assert.equal(migratedFinance.purchase.installmentMonths, 12);
  const currentFinance = defaults.normalizeFinanceState({
    holdings: holdingsWithEpf,
    includeEpf: true,
    purchase: cashPurchase,
    projectionPeriod: '3years',
  });
  assert.equal(currentFinance.holdings.length, 3);
  assert.equal(currentFinance.holdings[2].isEpf, true);
  assert.equal(currentFinance.includeEpf, true);
  const financeAfterEpfRemoval = defaults.normalizeFinanceState({
    holdings,
    includeEpf: false,
    purchase: cashPurchase,
    projectionPeriod: '1year',
  });
  assert.equal(financeAfterEpfRemoval.holdings.length, 2);
  assert.equal(financeAfterEpfRemoval.holdings.some((holding) => holding.isEpf), false);
  const normalizedFixedDeposits = defaults.normalizeFinanceState({
    holdings: [
      { ...holdings[0], fixedDepositTenureMonths: 10 },
      { ...holdings[1], fixedDepositTenureMonths: 3.5 },
      { ...epfHolding, fixedDepositTenureMonths: 12 },
    ],
    includeEpf: true,
    purchase: cashPurchase,
    projectionPeriod: '10months',
  });
  assert.equal(normalizedFixedDeposits.holdings[0].fixedDepositTenureMonths, 10);
  assert.equal(normalizedFixedDeposits.holdings[1].fixedDepositTenureMonths, null);
  assert.equal(normalizedFixedDeposits.holdings[2].fixedDepositTenureMonths, null);
  assert.equal(normalizedFixedDeposits.projectionPeriod, '10months');

  const restoredWorkLog = defaults.normalizeWorkLogState({
    entries: [
      { id: ' release-1 ', version: 'v1.0', releaseDate: '2026-08-24', notes: 'First release' },
      { id: 'release-1', version: 2, releaseDate: '2026-02-30', notes: null },
      null,
    ],
  });
  assert.deepEqual(restoredWorkLog, {
    entries: [
      { id: 'release-1', version: 'v1.0', releaseDate: '2026-08-24', notes: 'First release' },
    ],
  });
  assert.deepEqual(defaults.normalizeWorkLogState({ entries: null }), { entries: [] });
  assert.equal(defaults.isValidWorkLogDate('9999-12-31'), true);
  assert.equal(defaults.isValidWorkLogDate('12345-01-01'), false);

  const backupDate = new Date(2026, 7, 24, 12, 0, 0);
  const exportedAt = new Date('2026-08-24T08:15:00.000Z');
  const commuteState = { routeA: highway, routeB: normal, settings };
  const workLogState = {
    entries: [
      { id: 'version-1', version: 'v1.0.0', releaseDate: '2026-08-24', notes: 'Initial release' },
      { id: 'version-2', version: 'v1.1.0', releaseDate: '2026-09-10', notes: 'Added reports' },
    ],
  };
  const lifeCalcBackup = backups.createLifeCalcBackup(commuteState, currentFinance, workLogState, exportedAt);
  assert.equal(backups.createBackupFilename(backupDate), 'lifecalc-backup-2026-08-24.json');
  assert.equal(lifeCalcBackup.format, 'lifecalc-backup');
  assert.equal(lifeCalcBackup.schemaVersion, 7);
  assert.equal(lifeCalcBackup.exportedAt, '2026-08-24T08:15:00.000Z');
  assert.ok(lifeCalcBackup['lifecalc.commute']);
  assert.ok(lifeCalcBackup['lifecalc.finance']);
  assert.deepEqual(lifeCalcBackup['lifecalc.workLog'], workLogState);

  const legacySignatureBackup = backups.createLifeCalcBackup(commuteState, currentFinance, exportedAt);
  assert.equal(legacySignatureBackup.exportedAt, '2026-08-24T08:15:00.000Z');
  assert.deepEqual(legacySignatureBackup['lifecalc.workLog'], { entries: [] });

  const roundTripBackup = backups.parseLifeCalcBackupText(JSON.stringify(lifeCalcBackup));
  assert.deepEqual(roundTripBackup.commute, commuteState);
  assert.deepEqual(roundTripBackup.finance, currentFinance);
  assert.deepEqual(roundTripBackup.workLog, workLogState);
  assert.deepEqual(
    backups.parseLifeCalcBackupText(`\uFEFF${JSON.stringify(lifeCalcBackup)}`),
    roundTripBackup,
  );
  assert.throws(() => backups.parseLifeCalcBackupText('{broken'), /valid JSON/);
  assert.throws(() => backups.parseLifeCalcBackup({ ...lifeCalcBackup, format: 'other' }), /not a LifeCalc backup/);
  assert.throws(() => backups.parseLifeCalcBackup({ ...lifeCalcBackup, schemaVersion: 8 }), /newer version/);
  assert.throws(() => backups.parseLifeCalcBackup({ ...lifeCalcBackup, schemaVersion: 0 }), /not supported/);
  assert.throws(
    () => backups.parseLifeCalcBackup({ ...lifeCalcBackup, 'lifecalc.finance': undefined }),
    /both commute and finance/,
  );
  assert.throws(
    () => backups.parseLifeCalcBackup({ ...lifeCalcBackup, 'lifecalc.commute': {} }),
    /commute data/,
  );
  assert.throws(
    () => backups.parseLifeCalcBackup({ ...lifeCalcBackup, 'lifecalc.finance': {} }),
    /finance data/,
  );
  const invalidVersionThreeTenures = [undefined, 0, -3, 1.5, '6'];
  for (const invalidTenure of invalidVersionThreeTenures) {
    assert.throws(
      () => backups.parseLifeCalcBackup({
        ...lifeCalcBackup,
        'lifecalc.finance': {
          ...currentFinance,
          holdings: [
            { ...currentFinance.holdings[0], fixedDepositTenureMonths: invalidTenure },
            ...currentFinance.holdings.slice(1),
          ],
        },
      }),
      /finance data/,
    );
  }
  assert.throws(
    () => backups.parseLifeCalcBackup({
      ...lifeCalcBackup,
      'lifecalc.finance': {
        ...currentFinance,
        holdings: currentFinance.holdings.map((holding) => holding.isEpf
          ? { ...holding, fixedDepositTenureMonths: 6 }
          : holding),
      },
    }),
    /finance data/,
  );
  assert.throws(
    () => backups.parseLifeCalcBackup({ ...lifeCalcBackup, 'lifecalc.workLog': undefined }),
    /must contain work log data/,
  );
  assert.throws(
    () => backups.parseLifeCalcBackup({
      ...lifeCalcBackup,
      'lifecalc.workLog': {
        entries: [{ id: 'bad-date', version: 'v2', releaseDate: '2026-02-30', notes: '' }],
      },
    }),
    /work log data/,
  );
  assert.throws(
    () => backups.parseLifeCalcBackup({
      ...lifeCalcBackup,
      'lifecalc.workLog': {
        entries: [workLogState.entries[0], { ...workLogState.entries[1], id: workLogState.entries[0].id }],
      },
    }),
    /work log data/,
  );
  assert.throws(
    () => backups.parseLifeCalcBackup({
      ...lifeCalcBackup,
      'lifecalc.commute': { ...commuteState, settings: { ...settings, tripsPerDay: 1.5 } },
    }),
    /commute data/,
  );
  assert.throws(
    () => backups.parseLifeCalcBackup({
      ...lifeCalcBackup,
      'lifecalc.finance': {
        ...currentFinance,
        holdings: [currentFinance.holdings[0], { ...currentFinance.holdings[1], id: currentFinance.holdings[0].id }],
      },
    }),
    /finance data/,
  );
  const backupWithExtras = {
    ...lifeCalcBackup,
    ignored: true,
    'lifecalc.finance': { ...currentFinance, ignored: true },
  };
  const parsedWithoutExtras = backups.parseLifeCalcBackup(backupWithExtras);
  assert.equal('ignored' in parsedWithoutExtras.finance, false);

  const financeWithFd = defaults.normalizeFinanceState({
    ...currentFinance,
    holdings: [holdings[0], fixedDeposits[1], epfHolding],
    projectionPeriod: '9months',
  });
  const fixedDepositBackup = backups.createLifeCalcBackup(commuteState, financeWithFd, workLogState, exportedAt);
  const restoredFixedDepositBackup = backups.parseLifeCalcBackup(fixedDepositBackup);
  assert.equal(restoredFixedDepositBackup.finance.holdings[1].fixedDepositTenureMonths, 6);
  assert.equal(restoredFixedDepositBackup.finance.projectionPeriod, '9months');

  const legacyFinanceWithoutTenure = {
    ...currentFinance,
    holdings: currentFinance.holdings.map((holding) => ({
      id: holding.id,
      name: holding.name,
      balance: holding.balance,
      annualRatePercent: holding.annualRatePercent,
      isEpf: holding.isEpf,
    })),
  };
  assert.throws(
    () => backups.parseLifeCalcBackup({ ...lifeCalcBackup, 'lifecalc.finance': legacyFinanceWithoutTenure }),
    /finance data/,
  );
  const versionFourBackup = {
    ...lifeCalcBackup,
    schemaVersion: 4,
    'lifecalc.travel': defaults.DEFAULT_TRAVEL_STATE,
  };
  const migratedVersionFour = backups.parseLifeCalcBackup(versionFourBackup);
  assert.deepEqual(migratedVersionFour.commute, commuteState);
  assert.deepEqual(migratedVersionFour.finance, currentFinance);
  assert.deepEqual(migratedVersionFour.workLog, workLogState);
  assert.deepEqual(migratedVersionFour.travel, defaults.DEFAULT_TRAVEL_STATE);

  const versionThreeBackup = {
    ...lifeCalcBackup,
    schemaVersion: 3,
    'lifecalc.travel': undefined,
  };
  const migratedVersionThree = backups.parseLifeCalcBackup(versionThreeBackup);
  assert.deepEqual(migratedVersionThree.commute, commuteState);
  assert.deepEqual(migratedVersionThree.finance, currentFinance);
  assert.deepEqual(migratedVersionThree.workLog, workLogState);
  assert.equal(migratedVersionThree.travel, null);

  const versionTwoBackup = {
    ...lifeCalcBackup,
    schemaVersion: 2,
    'lifecalc.finance': legacyFinanceWithoutTenure,
  };
  const migratedVersionTwo = backups.parseLifeCalcBackup(versionTwoBackup);
  assert.deepEqual(migratedVersionTwo.finance, currentFinance);
  assert.deepEqual(migratedVersionTwo.workLog, workLogState);
  assert.throws(
    () => backups.parseLifeCalcBackup({ ...versionTwoBackup, 'lifecalc.workLog': undefined }),
    /must contain work log data/,
  );

  const versionOneBackup = {
    format: 'lifecalc-backup',
    schemaVersion: 1,
    exportedAt: '2026-07-01T00:00:00.000Z',
    'lifecalc.commute': commuteState,
    'lifecalc.finance': legacyFinanceWithoutTenure,
  };
  const migratedVersionOne = backups.parseLifeCalcBackup(versionOneBackup);
  assert.deepEqual(migratedVersionOne.commute, commuteState);
  assert.deepEqual(migratedVersionOne.finance, currentFinance);
  assert.equal(migratedVersionOne.workLog, null);
  assert.equal(migratedVersionOne.travel, null);

  // Travel calculation verification
  const tokyoBudget = {
    destinationName: 'Tokyo, Japan',
    currencyCode: 'JPY',
    exchangeRateToMyr: 0.031,
    durationDays: 7,
    durationNights: 6,
    paxCount: 2,
    inputMode: 'FOREIGN',
    expenses: {
      flightsAndTransport: 3200,
      hotelPerNight: 16000,
      foodDailyPerPax: 5000,
      activities: 30000,
      shoppingMisc: 40000,
      contingencyPercent: 10,
    },
    monthsUntilTrip: 4,
  };
  const tokyoCalc = travel.calculateTripBudget(tokyoBudget);
  assert.equal(tokyoCalc.transportCostMyr, 3200);
  closeTo(tokyoCalc.accommodationCostMyr, 16000 * 6 * 0.031); // 2976
  closeTo(tokyoCalc.foodCostMyr, 5000 * 7 * 2 * 0.031); // 2170
  closeTo(tokyoCalc.activitiesCostMyr, 30000 * 0.031); // 930
  closeTo(tokyoCalc.shoppingMiscCostMyr, 40000 * 0.031); // 1240
  const expectedSubtotal = 3200 + 2976 + 2170 + 930 + 1240; // 10516
  closeTo(tokyoCalc.subtotalCostMyr, expectedSubtotal);
  closeTo(tokyoCalc.contingencyCostMyr, expectedSubtotal * 0.1); // 1051.6
  closeTo(tokyoCalc.totalTripCostMyr, 11567.6);
  closeTo(tokyoCalc.costPerPersonMyr, 11567.6 / 2); // 5783.8
  closeTo(tokyoCalc.costPerDayMyr, 11567.6 / 7);

  const tokyoInMyr = travel.convertTravelBudgetCurrency(tokyoBudget, 'MYR');
  assert.equal(tokyoInMyr.currencyCode, 'MYR');
  assert.equal(tokyoInMyr.inputMode, 'MYR');
  assert.equal(tokyoInMyr.expenses.flightsAndTransport, 3200);
  assert.equal(tokyoInMyr.expenses.hotelPerNight, 496);
  assert.equal(tokyoInMyr.expenses.foodDailyPerPax, 155);
  assert.equal(tokyoInMyr.expenses.activities, 930);
  assert.equal(tokyoInMyr.expenses.shoppingMisc, 1240);
  closeTo(
    travel.calculateTripBudget(tokyoInMyr).totalTripCostMyr,
    tokyoCalc.totalTripCostMyr,
  );

  const tokyoInSgd = travel.convertTravelBudgetCurrency(tokyoBudget, 'SGD');
  assert.equal(tokyoInSgd.currencyCode, 'SGD');
  assert.equal(tokyoInSgd.inputMode, 'FOREIGN');
  closeTo(
    travel.calculateTripBudget(tokyoInSgd).totalTripCostMyr,
    tokyoCalc.totalTripCostMyr,
    0.25,
  );

  // Regional transport comparison test
  const penangTransport = {
    routeName: 'KL ↔ Penang (Return)',
    paxCount: 2,
    drive: {
      distanceKm: 720,
      travelTimeMinutes: 480,
      fuelConsumptionLPer100Km: 7.5,
      tollCost: 95.0,
      parkingCost: 30.0,
      wearTearPerKm: 0.1,
    },
    fly: {
      flightTicketPerPax: 190,
      baggagePerPax: 60,
      airportTransferCost: 110,
      parkingAtAirport: 0,
      flightMinutes: 120,
      airportWaitMinutes: 240,
    },
    train: {
      ticketPerPax: 160,
      localTransferCost: 60,
      trainMinutes: 500,
      stationWaitMinutes: 60,
    },
  };
  const transportComp = travel.calculateRegionalTransport(penangTransport, 2.05);
  // Drive: Fuel = (720 * 0.075) * 2.05 = 54 * 2.05 = 110.7. Toll = 95, Parking = 30, Wear = 720 * 0.1 = 72. Total = 307.7
  closeTo(transportComp.drive.totalCost, 307.7);
  closeTo(transportComp.drive.costPerPax, 153.85);
  assert.equal(transportComp.drive.totalMinutes, 480);
  // Fly: Tickets = (190 + 60) * 2 = 500. Transfers = 110. Total = 610. Per pax = 305. Minutes = 360
  closeTo(transportComp.fly.totalCost, 610);
  closeTo(transportComp.fly.costPerPax, 305);
  assert.equal(transportComp.fly.totalMinutes, 360);
  // Train: Tickets = 160 * 2 = 320. Transfers = 60. Total = 380. Per pax = 190. Minutes = 560
  closeTo(transportComp.train.totalCost, 380);
  closeTo(transportComp.train.costPerPax, 190);
  assert.equal(transportComp.train.totalMinutes, 560);
  assert.equal(transportComp.cheapestMode, 'drive');
  assert.equal(transportComp.fastestMode, 'fly');

  // Trade-off calculations test
  const travelTradeOffs = travel.calculateTravelTradeOffs(11567.6, 28.5, 30, 4, 3.8);
  closeTo(travelTradeOffs.yieldDaysNeeded, 11567.6 / 28.5);
  closeTo(travelTradeOffs.workHoursNeeded, 11567.6 / 30);
  closeTo(travelTradeOffs.workDaysNeeded, 11567.6 / 240);
  closeTo(travelTradeOffs.monthlySinkingFund, 11567.6 / 4);
  closeTo(travelTradeOffs.installmentBonusYield, (11567.6 * (7 / 24)) * 0.038);

  // Normalization test
  const normalizedTravel = defaults.normalizeTravelState({});
  assert.equal(normalizedTravel.activeTab, 'budget');
  assert.equal(normalizedTravel.budget.destinationName, 'Tokyo, Japan');
  assert.equal(normalizedTravel.transport.paxCount, 2);

  // Subscriptions calculation verification
  const testSubs = [
    { id: 's1', name: 'Broadband', amount: 139, billingCycle: 'monthly', category: 'utilities', isActive: true },
    { id: 's2', name: 'Mobile', amount: 70, billingCycle: 'monthly', category: 'utilities', isActive: true },
    { id: 's3', name: 'Car Insurance', amount: 1200, billingCycle: 'annual', category: 'insurance', renewalDate: '2026-12-01', isActive: true },
    { id: 's4', name: 'Paused Gym', amount: 200, billingCycle: 'monthly', category: 'fitness', isActive: false },
  ];
  const subCalc = subscriptions.calculateSubscriptionTotals(testSubs, 4.0, 30);
  // Monthly total = 139 + 70 + (1200 / 12) = 139 + 70 + 100 = 309
  assert.equal(subCalc.monthlyTotal, 309);
  assert.equal(subCalc.annualTotal, 309 * 12);
  assert.equal(subCalc.activeCount, 3);
  // Capital to fund = (309 * 12) / 0.04 = 3708 / 0.04 = 92700
  closeTo(subCalc.capitalRequiredToFund, 92700);
  // Work hours = 309 / 30 = 10.3
  closeTo(subCalc.workHoursPerMonth, 10.3);
  assert.equal(subCalc.categoryBreakdown.utilities, 209);
  assert.equal(subCalc.categoryBreakdown.insurance, 100);
  assert.equal(subCalc.categoryBreakdown.fitness, 0);
  assert.equal(subCalc.upcomingRenewals.length, 1);
  assert.equal(subCalc.upcomingRenewals[0].item.id, 's3');

  // Emergency Runway verification
  const runwayCalc = runway.calculateEmergencyRunway(45000, { monthlyBaseExpenses: 3000, includeSubscriptions: true, targetRunwayMonths: 6 }, 309);
  // Total burn rate = 3000 + 309 = 3309
  assert.equal(runwayCalc.totalMonthlyBurnRate, 3309);
  // Runway months = 45000 / 3309 = 13.599274705349048
  closeTo(runwayCalc.runwayMonths, 45000 / 3309);
  assert.equal(runwayCalc.status, 'freedom');
  // Target amount = 3309 * 6 = 19854. Surplus = 45000 - 19854 = 25146
  assert.equal(runwayCalc.targetAmount, 19854);
  assert.equal(runwayCalc.surplusOrShortfall, 25146);

  // Status checks for tight runway and cushion
  const tightRunway = runway.calculateEmergencyRunway(5000, { monthlyBaseExpenses: 3000, includeSubscriptions: false, targetRunwayMonths: 6 }, 0);
  assert.equal(tightRunway.status, 'danger'); // 5000 / 3000 = 1.666 < 3
  const cushionRunway = runway.calculateEmergencyRunway(12000, { monthlyBaseExpenses: 3000, includeSubscriptions: false, targetRunwayMonths: 6 }, 0);
  assert.equal(cushionRunway.status, 'cushion'); // 12000 / 3000 = 4 (3 <= x < 6)

  // FD Ladder verification
  const testHoldings = [
    { id: 'h1', name: 'Flexible', balance: 20000, annualRatePercent: 3.0, isEpf: false, fixedDepositTenureMonths: null, goalTag: 'emergency' },
    { id: 'h2', name: 'Maybank FD', balance: 30000, annualRatePercent: 4.0, isEpf: false, fixedDepositTenureMonths: 6, placementDate: '2026-01-01', goalTag: 'sinking_fund' },
    { id: 'h3', name: 'EPF', balance: 50000, annualRatePercent: 5.5, isEpf: true, fixedDepositTenureMonths: null },
  ];
  const ladder = runway.calculateFdLadder(testHoldings);
  assert.equal(ladder.length, 1);
  assert.equal(ladder[0].name, 'Maybank FD');
  assert.equal(ladder[0].tenureMonths, 6);
  // Estimated interest = 30000 * 0.04 * (6/12) = 600
  closeTo(ladder[0].estimatedInterestPayout, 600);
  assert.equal(ladder[0].totalMaturityValue, 30600);
  assert.equal(
    runway.addCalendarMonthsClamped(new Date('2026-01-31T00:00:00.000Z'), 1).toISOString().slice(0, 10),
    '2026-02-28',
  );
  assert.equal(
    runway.addCalendarMonthsClamped(new Date('2028-01-31T00:00:00.000Z'), 1).toISOString().slice(0, 10),
    '2028-02-29',
  );
  assert.equal(
    runway.addCalendarMonthsClamped(new Date('2026-08-31T00:00:00.000Z'), 6).toISOString().slice(0, 10),
    '2027-02-28',
  );

  // Goal Buckets verification
  const goalSummary = runway.calculateGoalBucketAllocation(testHoldings, false);
  assert.equal(goalSummary.emergencyBalance, 20000);
  assert.equal(goalSummary.sinkingFundBalance, 30000);
  assert.equal(goalSummary.generalBalance, 0);
  assert.equal(goalSummary.totalBalance, 50000);
  closeTo(goalSummary.emergencyPercent, 40);
  closeTo(goalSummary.sinkingFundPercent, 60);

  // Backup schema v7 goal/scenario roundtrip and v5 migration tests
  const travelState = defaults.DEFAULT_TRAVEL_STATE;
  const v6Backup = backups.createLifeCalcBackup(commuteState, currentFinance, workLogState, travelState, exportedAt);
  assert.equal(v6Backup.schemaVersion, 7);
  const parsedV6 = backups.parseLifeCalcBackup(v6Backup);
  assert.deepEqual(parsedV6.commute, commuteState);
  assert.deepEqual(parsedV6.finance, currentFinance);
  assert.deepEqual(parsedV6.workLog, workLogState);
  assert.deepEqual(parsedV6.travel, travelState);
  assert.equal(parsedV6.commuteScenarios.items.length, 1);
  assert.equal(parsedV6.travelScenarios.items.length, 1);
  assert.deepEqual(parsedV6.goals, defaults.DEFAULT_GOALS_STATE);

  const legacyV5Backup = {
    ...v6Backup,
    schemaVersion: 5,
    'lifecalc.commuteScenarios': undefined,
    'lifecalc.travelScenarios': undefined,
  };
  const migratedV5 = backups.parseLifeCalcBackup(legacyV5Backup);
  assert.equal(migratedV5.commuteScenarios.items[0].name, 'Current commute');
  assert.equal(migratedV5.travelScenarios.items[0].name, 'Current trip');

  console.log('LifeCalc calculation checks passed.');
} finally {
  await server.close();
}
