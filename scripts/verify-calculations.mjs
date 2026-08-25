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
  const formatters = await server.ssrLoadModule('/src/utils/formatters.ts');
  const defaults = await server.ssrLoadModule('/src/state/defaults.ts');
  const backups = await server.ssrLoadModule('/src/utils/backup.ts');

  const closeTo = (actual, expected, tolerance = 1e-9) => {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} was not within ${tolerance} of ${expected}`);
  };

  const highway = { name: 'Highway', distanceKm: 28, travelTimeMinutes: 32, fuelConsumptionLPer100Km: 7.2, tollCost: 4.8, parkingCost: 0 };
  const normal = { name: 'Normal Road', distanceKm: 23, travelTimeMinutes: 51, fuelConsumptionLPer100Km: 8.5, tollCost: 0, parkingCost: 0 };
  const settings = { fuelPricePerLiter: 2.05, officeDaysPerMonth: 22, tripsPerDay: 2 };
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

  const exactRoute = (name, travelTimeMinutes, tollCost) => ({ name, travelTimeMinutes, tollCost, distanceKm: 0, fuelConsumptionLPer100Km: 0, parkingCost: 0 });
  assert.equal(commute.calculateCommuteComparison(exactRoute('A', 40, 4), exactRoute('B', 40, 5), settings).outcome, 'same-time');
  assert.equal(commute.calculateCommuteComparison(exactRoute('A', 30, 4), exactRoute('B', 45, 5), settings).outcome, 'faster-cheaper');
  assert.equal(commute.calculateCommuteComparison(exactRoute('A', 30, 5), exactRoute('B', 45, 5), settings).outcome, 'faster-same-cost');
  assert.equal(commute.calculateRouteCashCost(highway, -2).fuelCost, 0);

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
  assert.equal(finance.isFixedDeposit({ ...epfHolding, fixedDepositTenureMonths: 12 }), false);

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
  assert.equal(restoredFinance.holdings.length, 3);
  assert.equal(restoredFinance.includeEpf, false);
  assert.equal(restoredFinance.holdings[2].isEpf, true);
  assert.ok(restoredFinance.holdings.every((holding) => holding.fixedDepositTenureMonths === null));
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
  assert.equal(lifeCalcBackup.schemaVersion, 3);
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
  assert.throws(() => backups.parseLifeCalcBackup({ ...lifeCalcBackup, schemaVersion: 4 }), /newer version/);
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

  console.log('LifeCalc calculation checks passed.');
} finally {
  await server.close();
}
