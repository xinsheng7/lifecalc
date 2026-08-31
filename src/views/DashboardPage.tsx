'use client';

import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_GOALS_STATE,
  DEFAULT_TRAVEL_STATE,
  DEFAULT_WORK_LOG_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
  normalizeGoalsState,
  normalizeTravelState,
  normalizeWorkLogState,
} from '@/src/state/defaults';
import {
  createCommuteScenarioCollection,
  createTravelScenarioCollection,
  normalizeCommuteScenarioCollection,
  normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import {
  createBackupFilename,
  createLifeCalcBackup,
  parseLifeCalcBackupText,
} from '@/src/utils/backup';
import {
  calculateCommuteComparison,
  calculateRouteCashCost,
} from '@/src/utils/commuteCalculator';
import { formatCurrency, formatHoursAndMinutes } from '@/src/utils/formatters';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import {
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioPurchaseOpportunityCost,
  calculateWeightedAnnualRate,
  getLiquidHoldings,
} from '@/src/utils/yieldCalculator';

interface DashboardPageProps {
  onNavigate: (page: 'commute' | 'finance' | 'travel' | 'goals', section?: string) => void;
}

type BackupStatus = {
  tone: 'success' | 'error' | 'neutral';
  message: string;
};

const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

const LAST_EXPORT_KEY = 'lifecalc.lastExported';

function getLastExportString(): string | null {
  try {
    return window.localStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
}

function setLastExportString(dateIso: string) {
  try {
    window.localStorage.setItem(LAST_EXPORT_KEY, dateIso);
  } catch {
    // Session fallback
  }
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [legacyCommute, , resetCommute] = useLocalStorage(
    'lifecalc.commute',
    DEFAULT_COMMUTE_STATE,
    normalizeCommuteState,
  );
  const [finance, setFinance, resetFinance] = useLocalStorage(
    'lifecalc.finance',
    DEFAULT_FINANCE_STATE,
    normalizeFinanceState,
  );
  const [workLog, setWorkLog, resetWorkLog] = useLocalStorage(
    'lifecalc.workLog',
    DEFAULT_WORK_LOG_STATE,
    normalizeWorkLogState,
  );
  const [goals, setGoals, resetGoals] = useLocalStorage(
    'lifecalc.goals',
    DEFAULT_GOALS_STATE,
    normalizeGoalsState,
  );
  const [legacyTravel, , resetTravel] = useLocalStorage(
    'lifecalc.travel',
    DEFAULT_TRAVEL_STATE,
    normalizeTravelState,
  );
  const initialCommuteScenarios = useMemo(() => createCommuteScenarioCollection(legacyCommute), [legacyCommute]);
  const [commuteScenarios, setCommuteScenarios, resetCommuteScenarios] = useLocalStorage(
    'lifecalc.commuteScenarios',
    initialCommuteScenarios,
    normalizeCommuteScenarioCollection,
  );
  const initialTravelScenarios = useMemo(() => createTravelScenarioCollection(legacyTravel), [legacyTravel]);
  const [travelScenarios, setTravelScenarios, resetTravelScenarios] = useLocalStorage(
    'lifecalc.travelScenarios',
    initialTravelScenarios,
    normalizeTravelScenarioCollection,
  );
  const commute = commuteScenarios.items.find((item) => item.id === commuteScenarios.activeId)?.state
    ?? commuteScenarios.items[0]?.state
    ?? legacyCommute;
  const travel = travelScenarios.items.find((item) => item.id === travelScenarios.activeId)?.state
    ?? travelScenarios.items[0]?.state
    ?? legacyTravel;

  const [purchaseAmount, setPurchaseAmount] = useState(0);
  const [fuelPrice, setFuelPrice] = useState(commute.settings.fuelPricePerLiter);
  const [isImporting, setIsImporting] = useState(false);
  const [lastExported, setLastExported] = useState<string | null>(getLastExportString);
  const [backupStatus, setBackupStatus] = useState<BackupStatus>({
    tone: 'neutral',
    message: 'Exported JSON is not encrypted, so keep the file somewhere private.',
  });
  const importInputRef = useRef<HTMLInputElement>(null);

  const liquidHoldings = getLiquidHoldings(finance.holdings);
  const liquidCash = calculatePortfolioBalance(liquidHoldings);
  const dailyEarnings = calculatePortfolioDailyInterest(liquidHoldings);
  const weightedYield = calculateWeightedAnnualRate(liquidHoldings);

  const routeACalculation = calculateRouteCashCost(commute.routeA, commute.settings.fuelPricePerLiter);
  const routeBCalculation = calculateRouteCashCost(commute.routeB, commute.settings.fuelPricePerLiter);
  const comparison = calculateCommuteComparison(commute.routeA, commute.routeB, commute.settings);
  const tripsPerMonth = commute.settings.officeDaysPerMonth * commute.settings.tripsPerDay;
  const overviewRoute = comparison.fasterRoute
    ?? (routeACalculation.totalCashCost <= routeBCalculation.totalCashCost ? commute.routeA : commute.routeB);
  const overviewCalculation = comparison.fasterCalculation
    ?? (routeACalculation.totalCashCost <= routeBCalculation.totalCashCost ? routeACalculation : routeBCalculation);
  const routeAName = commute.routeA.name.trim() || 'Route A';
  const routeBName = commute.routeB.name.trim() || 'Route B';
  const overviewRouteName = overviewRoute === commute.routeB ? routeBName : routeAName;
  const fasterRouteName = comparison.fasterRoute === commute.routeB ? routeBName : routeAName;
  const monthlyCommuteCost = overviewCalculation.totalCashCost * tripsPerMonth;
  const monthlyCommuteMinutes = overviewRoute.travelTimeMinutes * tripsPerMonth;
  const dailyCommuteCost = overviewCalculation.totalCashCost * commute.settings.tripsPerDay;
  const commuteCoveredPercent = dailyCommuteCost > 0 ? (dailyEarnings / dailyCommuteCost) * 100 : 0;

  const subCalculation = calculateSubscriptionTotals(
    finance.subscriptions,
    weightedYield,
    commute.settings.hourlyTimeValue ?? 30,
  );
  const dueSoonRenewals = subCalculation.upcomingRenewals.filter(({ daysUntil }) => daysUntil <= 30);
  const runwayCalculation = calculateEmergencyRunway(
    liquidCash,
    finance.runway,
    subCalculation.monthlyTotal,
  );

  const travelCalculation = calculateTripBudget(travel.budget);
  const travelYieldDays = dailyEarnings > 0 ? Math.ceil(travelCalculation.totalTripCostMyr / dailyEarnings) : 0;

  const fasterRouteMetric = comparison.outcome === 'same-time'
    ? {
        label: 'Route speed difference',
        value: 'Same travel time',
        note: 'Choose the lower-cost route',
      }
    : comparison.outcome === 'faster-cheaper'
      ? {
          label: 'Faster route value',
          value: 'Cheaper and faster',
          note: `${fasterRouteName} saves ${formatCurrency(Math.abs(comparison.extraCost))} and ${formatHoursAndMinutes(comparison.timeSavedMinutes)} per trip`,
        }
      : comparison.outcome === 'faster-same-cost'
        ? {
            label: 'Faster route value',
            value: 'No extra cost',
            note: `${fasterRouteName} saves ${formatHoursAndMinutes(comparison.timeSavedMinutes)} per trip`,
          }
        : {
            label: 'Faster route costs',
            value: `${formatCurrency(comparison.costPerHourSaved ?? 0)}/hour saved`,
            note: `${fasterRouteName} saves ${formatHoursAndMinutes(comparison.timeSavedMinutes)} per trip`,
          };

  const purchaseOpportunity = calculatePortfolioPurchaseOpportunityCost(liquidHoldings, purchaseAmount, 365);
  const cashAfterPurchase = Math.max(0, liquidCash - purchaseAmount);
  const purchaseExcess = Math.max(0, purchaseAmount - liquidCash);

  const whatIfRouteCalculation = calculateRouteCashCost(overviewRoute, fuelPrice);
  const whatIfMonthlyCost = whatIfRouteCalculation.totalCashCost * tripsPerMonth;
  const fuelMonthlyDifference = whatIfMonthlyCost - monthlyCommuteCost;
  const fuelDifferenceLabel = Math.abs(fuelMonthlyDifference) < 0.005
    ? 'No monthly change'
    : `${formatCurrency(Math.abs(fuelMonthlyDifference))} ${fuelMonthlyDifference > 0 ? 'more' : 'less'} / month`;

  const handleExport = () => {
    try {
      const now = new Date();
      const backup = createLifeCalcBackup(
        commute,
        finance,
        workLog,
        travel,
        now,
        commuteScenarios,
        travelScenarios,
        goals,
      );
      const filename = createBackupFilename(now);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      if (blob.size > MAX_BACKUP_BYTES) {
        setBackupStatus({ tone: 'error', message: 'Your data is larger than the 5 MB backup limit.' });
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement('a');
      downloadLink.href = objectUrl;
      downloadLink.download = filename;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      const iso = now.toISOString();
      setLastExportString(iso);
      setLastExported(iso);
      setBackupStatus({ tone: 'success', message: `Exported ${filename}` });
    } catch {
      setBackupStatus({ tone: 'error', message: 'LifeCalc could not create the backup file.' });
    }
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (file.size > MAX_BACKUP_BYTES) {
      setBackupStatus({ tone: 'error', message: 'That backup is larger than 5 MB and was not imported.' });
      return;
    }

    setIsImporting(true);
    try {
      const parsed = parseLifeCalcBackupText(await file.text());
      const confirmed = window.confirm(
        'Import this backup? Your saved commute, finance, travel, goals, and work log records will be updated.',
      );
      if (!confirmed) return;

      const persistenceTasks = [
        setFinance(parsed.finance),
        setCommuteScenarios(parsed.commuteScenarios),
      ];
      if (parsed.workLog) persistenceTasks.push(setWorkLog(parsed.workLog));
      if (parsed.travelScenarios) persistenceTasks.push(setTravelScenarios(parsed.travelScenarios));
      if (parsed.goals) persistenceTasks.push(setGoals(parsed.goals));
      const persistenceResults = await Promise.all(persistenceTasks);

      const partiallyPersisted = persistenceResults.some(Boolean) && !persistenceResults.every(Boolean);
      if (partiallyPersisted) {
        const rollbackResults = await Promise.all([
          setFinance(finance),
          setCommuteScenarios(commuteScenarios),
          setTravelScenarios(travelScenarios),
          setGoals(goals),
          ...(parsed.workLog ? [setWorkLog(workLog)] : []),
        ]);
        setBackupStatus({
          tone: 'error',
          message: rollbackResults.every(Boolean)
            ? 'Import could not be saved, so your original data was restored.'
            : 'Import failed and your current session was restored. Export your data before reloading this page.',
        });
        return;
      }
      setFuelPrice(parsed.commute.settings.fuelPricePerLiter);
      setPurchaseAmount(0);
      setBackupStatus(persistenceResults.every(Boolean)
        ? { tone: 'success', message: `Imported ${file.name}.` }
        : { tone: 'neutral', message: `Imported ${file.name} for this session, but browser storage is unavailable.` });
    } catch (error) {
      setBackupStatus({
        tone: 'error',
        message: error instanceof Error ? error.message : 'LifeCalc could not read that backup.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleReset = async () => {
    const confirmed = window.confirm('Reset all LifeCalc data? This removes your saved commute, finance, travel, goals and work log records from this browser.');
    if (!confirmed) return;

    const persistenceResults = await Promise.all([
      resetCommute(),
      resetFinance(),
      resetWorkLog(),
      resetTravel(),
      resetCommuteScenarios(),
      resetTravelScenarios(),
      resetGoals(),
    ]);
    if (persistenceResults.some(Boolean) && !persistenceResults.every(Boolean)) {
      const rollbackResults = await Promise.all([
        setFinance(finance),
        setWorkLog(workLog),
        setCommuteScenarios(commuteScenarios),
        setTravelScenarios(travelScenarios),
        setGoals(goals),
      ]);
      setBackupStatus({
        tone: 'error',
        message: rollbackResults.every(Boolean)
          ? 'Reset could not be completed, so your original data was restored.'
          : 'Reset failed and your current session was restored. Export your data before reloading this page.',
      });
      return;
    }
    setFuelPrice(DEFAULT_COMMUTE_STATE.settings.fuelPricePerLiter);
    setPurchaseAmount(0);
    try {
      window.localStorage.removeItem(LAST_EXPORT_KEY);
    } catch {
      // Export metadata is non-essential when storage is unavailable.
    }
    setLastExported(null);
    setBackupStatus(persistenceResults.every(Boolean)
      ? { tone: 'success', message: 'All saved data was reset to the LifeCalc defaults.' }
      : { tone: 'neutral', message: 'Data was reset for this session, but browser storage is unavailable.' });
  };

  return (
    <div className="page-shell dashboard-page">
      <PageHeader
        eyebrow="LifeCalc home"
        title="Your life, in a few useful numbers."
        description="A quiet overview of your liquid cash, monthly commute, and vacation plans—without turning your life into a wall of charts."
        control={(
          <div className="dashboard-local-note">
            <span className="dashboard-local-dot" aria-hidden="true" />
            <span><strong>Saved locally</strong><small>Private to this browser</small></span>
          </div>
        )}
      />

      <div className="dashboard-module-grid">
        <section className="dashboard-module-card dashboard-finance-card" aria-labelledby="dashboard-finance-title">
          <div className="dashboard-module-heading">
            <div className="module-title-wrap">
              <p>Finance</p>
              <h2 id="dashboard-finance-title">Money available now</h2>
            </div>
            <button type="button" onClick={() => onNavigate('finance')}>Open Finance <span aria-hidden="true">→</span></button>
          </div>
          <dl className="dashboard-number-list">
            <div className="dashboard-stat-row">
              <dt><span>Total liquid cash</span><small>FDs and EPF kept separate</small></dt>
              <dd className="stat-value">{formatCurrency(liquidCash)}</dd>
            </div>
            <div className="dashboard-stat-row">
              <dt><span>Emergency runway</span><small>{runwayCalculation.statusLabel}</small></dt>
              <dd className="stat-value">{runwayCalculation.runwayMonths >= 999 ? '∞' : `${runwayCalculation.runwayMonths.toFixed(1)}M`}</dd>
            </div>
            <div className="dashboard-stat-row">
              <dt><span>Daily yield / Subs</span><small>+{formatCurrency(dailyEarnings)}/d · {formatCurrency(subCalculation.monthlyTotal)}/mo subs</small></dt>
              <dd className="stat-value">{liquidCash > 0 ? `${weightedYield.toFixed(2)}%` : '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="dashboard-module-card dashboard-commute-card" aria-labelledby="dashboard-commute-title">
          <div className="dashboard-module-heading">
            <div className="module-title-wrap">
              <p>Commute</p>
              <h2 id="dashboard-commute-title">Your monthly route snapshot</h2>
            </div>
            <button type="button" onClick={() => onNavigate('commute')}>Open Commute <span aria-hidden="true">→</span></button>
          </div>
          <dl className="dashboard-number-list">
            <div className="dashboard-stat-row">
              <dt><span>Monthly commute</span><small>{tripsPerMonth > 0 ? `using ${overviewRouteName}` : 'Set your monthly routine'}</small></dt>
              <dd className="stat-value">{formatCurrency(monthlyCommuteCost)}</dd>
            </div>
            <div className="dashboard-stat-row">
              <dt><span>Commute time</span><small>{tripsPerMonth > 0 ? `${tripsPerMonth} trips per month` : 'Set your monthly routine'}</small></dt>
              <dd className="stat-value">{formatHoursAndMinutes(monthlyCommuteMinutes)}</dd>
            </div>
            <div className="dashboard-stat-row">
              <dt><span>{fasterRouteMetric.label}</span><small>{fasterRouteMetric.note}</small></dt>
              <dd className={`stat-value ${typeof fasterRouteMetric.value === 'string' && !fasterRouteMetric.value.includes('RM') && !fasterRouteMetric.value.includes('%') ? 'stat-value-text' : ''}`}>
                {fasterRouteMetric.value}
              </dd>
            </div>
          </dl>
        </section>

        <section className="dashboard-module-card dashboard-travel-card" aria-labelledby="dashboard-travel-title">
          <div className="dashboard-module-heading">
            <div className="module-title-wrap">
              <p>Travel</p>
              <h2 id="dashboard-travel-title">Next trip target</h2>
            </div>
            <button type="button" onClick={() => onNavigate('travel')}>Open Travel <span aria-hidden="true">→</span></button>
          </div>
          <dl className="dashboard-number-list">
            <div className="dashboard-stat-row">
              <dt><span>{travel.budget.destinationName || 'Vacation target'}</span><small>{travel.budget.durationDays}D{travel.budget.durationNights}N · {travel.budget.paxCount} pax</small></dt>
              <dd className="stat-value">{formatCurrency(travelCalculation.totalTripCostMyr)}</dd>
            </div>
            <div className="dashboard-stat-row">
              <dt><span>Cost per person</span><small>all expenses</small></dt>
              <dd className="stat-value">{formatCurrency(travelCalculation.costPerPersonMyr)}</dd>
            </div>
            <div className="dashboard-stat-row">
              <dt><span>Yield funding</span><small>from liquid cash</small></dt>
              <dd className="stat-value">{dailyEarnings > 0 ? `${travelYieldDays.toLocaleString()} days` : '—'}</dd>
            </div>
          </dl>
        </section>
      </div>

      {dueSoonRenewals.length > 0 ? (
        <section className="dashboard-renewal-strip" aria-labelledby="dashboard-renewals-title">
          <div>
            <p className="eyebrow">Renewals needing attention</p>
            <h2 id="dashboard-renewals-title">
              {dueSoonRenewals.length} {dueSoonRenewals.length === 1 ? 'commitment is' : 'commitments are'} due or overdue within 30 days.
            </h2>
            <p>{dueSoonRenewals.slice(0, 3).map(({ item, daysUntil }) => `${item.name} (${daysUntil < 0 ? `${Math.abs(daysUntil)}d overdue` : `${daysUntil}d`})`).join(' · ')}</p>
          </div>
          <button type="button" onClick={() => onNavigate('finance', 'subscriptions')}>Review renewals</button>
        </section>
      ) : null}

      <section className="dashboard-synergy-card" aria-labelledby="dashboard-synergy-title">
        <div className="synergy-main">
          <p className="eyebrow" id="dashboard-synergy-title">Lifestyle trade-offs</p>
          <h3>
            {dailyCommuteCost > 0
              ? dailyEarnings >= dailyCommuteCost
                ? `Your cash yield completely covers your daily commute (+${formatCurrency(dailyEarnings - dailyCommuteCost)}/day remaining).`
                : `Your cash yield covers ${commuteCoveredPercent.toFixed(0)}% of your daily commute cost (${formatCurrency(dailyEarnings)} of ${formatCurrency(dailyCommuteCost)}/day).`
              : `Your liquid cash generates ${formatCurrency(dailyEarnings)} in earnings every day.`}
          </h3>
          <p className="synergy-note">
            {dailyEarnings > 0 && travelCalculation.totalTripCostMyr > 0
              ? `Your current ${formatCurrency(dailyEarnings)}/day cash yield also funds ${travel.budget.destinationName || 'your vacation'} in ${travelYieldDays} days of compounding.`
              : 'Comparing your daily flexible cash earnings against your typical routine and vacation goals.'}
          </p>
        </div>
        <dl className="synergy-stats">
          <div><dt>Daily yield</dt><dd className="positive-value">+{formatCurrency(dailyEarnings)}</dd></div>
          <div><dt>Daily commute</dt><dd>{formatCurrency(dailyCommuteCost)}</dd></div>
          <div><dt>Trip target</dt><dd>{formatCurrency(travelCalculation.totalTripCostMyr)}</dd></div>
        </dl>
      </section>

      <section className="dashboard-what-if-card" aria-labelledby="quick-what-if-title">
        <div className="dashboard-card-heading">
          <div><p className="eyebrow">Quick what-if</p><h2 id="quick-what-if-title">Change one number. See the effect.</h2></div>
          <p>Temporary inputs only—your detailed calculators stay unchanged.</p>
        </div>

        <div className="quick-what-if-grid">
          <article className="what-if-panel">
            <NumberInput
              id="dashboard-purchase-amount"
              label="Purchase amount"
              value={purchaseAmount}
              onChange={setPurchaseAmount}
              prefix="RM"
              step={100}
            />
            <dl className="what-if-results">
              <div><dt>{purchaseExcess > 0 ? 'Above liquid cash' : 'Cash left'}</dt><dd className={purchaseExcess > 0 ? 'what-if-warning-value' : ''}>{formatCurrency(purchaseExcess > 0 ? purchaseExcess : cashAfterPurchase)}</dd></div>
              <div><dt>1-year interest forgone</dt><dd>{purchaseExcess > 0 || liquidCash === 0 ? '—' : formatCurrency(purchaseOpportunity.lostInterest)}</dd></div>
            </dl>
          </article>

          <article className="what-if-panel">
            <NumberInput
              id="dashboard-fuel-price"
              label="Fuel price"
              value={fuelPrice}
              onChange={setFuelPrice}
              prefix="RM"
              suffix="/ L"
              step={0.01}
            />
            <dl className="what-if-results">
              <div><dt>Change from today</dt><dd>{tripsPerMonth > 0 ? fuelDifferenceLabel : `${formatCurrency(whatIfRouteCalculation.totalCashCost)} / trip`}</dd></div>
              <div><dt>{overviewRouteName} monthly cost</dt><dd>{formatCurrency(whatIfMonthlyCost)}</dd></div>
            </dl>
          </article>
        </div>
      </section>

      <section className="dashboard-backup-card" aria-labelledby="backup-title">
        <div className="dashboard-backup-copy">
          <p className="eyebrow">Your data</p>
          <h2 id="backup-title">Backup & restore</h2>
          <p>Export your calculators, goal plan, travel budget, and work log into one JSON file. Importing or resetting always asks before replacing anything.</p>
          {lastExported ? (
            <small className="last-backup-badge">Last exported: {new Date(lastExported).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
          ) : null}
        </div>
        <div className="backup-actions">
          <button className="backup-button backup-button-primary" type="button" onClick={handleExport}>Export data</button>
          <button className="backup-button" type="button" disabled={isImporting} onClick={() => importInputRef.current?.click()}>{isImporting ? 'Reading…' : 'Import data'}</button>
          <button className="backup-button backup-button-danger" type="button" disabled={isImporting} onClick={handleReset}>Reset all data</button>
          <input ref={importInputRef} type="file" accept=".json,application/json" hidden onChange={handleImport} />
        </div>
        <p className={`backup-status backup-status-${backupStatus.tone}`} aria-live="polite">{backupStatus.message}</p>
      </section>
    </div>
  );
}
