'use client';

import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';

import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { LoadingLabel } from '@/src/components/common/LoadingIndicator';
import { F1DashboardCard } from '@/src/components/f1/F1DashboardCard';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { saveStorageBatch } from '@/src/state/storageClient';
import { DEFAULT_PARKING_STATE, normalizeParkingState, PARKING_STORAGE_KEY } from '@/src/state/parking';
import { DEFAULT_FAVORITE_TEAMS, DEFAULT_FAVORITE_COMPETITIONS, FOOTBALL_TEAMS_KEY, FOOTBALL_COMPETITIONS_KEY, normalizeFavoriteTeams, normalizeFavoriteCompetitions } from '@/src/state/footballFavorites';
import { DEFAULT_FOOTBALL_PLAYERS, FOOTBALL_PLAYERS_KEY, normalizeFootballPlayers } from '@/src/state/footballPlayers';
import { DEFAULT_POKEMON_GO_BAG, normalizePokemonGoBag, POKEMON_GO_BAG_KEY } from '@/src/state/pokemonGoBag';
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
import { formatCurrency } from '@/src/utils/formatters';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import {
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioFutureValue,
  calculatePortfolioPurchaseOpportunityCost,
  calculateWeightedAnnualRate,
  getLiquidHoldings,
  getTrackedCommitment,
} from '@/src/utils/yieldCalculator';

interface DashboardPageProps {
  onNavigate: (page: 'commute' | 'finance' | 'travel' | 'goals' | 'f1', section?: string) => void;
}

type BackupStatus = {
  tone: 'success' | 'error' | 'neutral';
  message: string;
};

const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

const LAST_EXPORT_KEY = 'lifecalc.lastExported';

function MiniSparkline({ values, label }: { values: number[]; label: string }) {
  const width = 320;
  const height = 48;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 1);
  const points = values.map((value, index) => {
    const x = (index / Math.max(values.length - 1, 1)) * width;
    const y = height - 3 - ((value - min) / range) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <span className="mini-sparkline" role="img" aria-label={label}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <polyline points={points} fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      <small>Today <span>In 6 months</span></small>
    </span>
  );
}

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
  const [legacyCommute] = useLocalStorage(
    'lifecalc.commute',
    DEFAULT_COMMUTE_STATE,
    normalizeCommuteState,
  );
  const [finance] = useLocalStorage(
    'lifecalc.finance',
    DEFAULT_FINANCE_STATE,
    normalizeFinanceState,
  );
  const [workLog] = useLocalStorage(
    'lifecalc.workLog',
    DEFAULT_WORK_LOG_STATE,
    normalizeWorkLogState,
  );
  const [goals] = useLocalStorage(
    'lifecalc.goals',
    DEFAULT_GOALS_STATE,
    normalizeGoalsState,
  );
  const [legacyTravel] = useLocalStorage(
    'lifecalc.travel',
    DEFAULT_TRAVEL_STATE,
    normalizeTravelState,
  );
  const initialCommuteScenarios = useMemo(() => createCommuteScenarioCollection(legacyCommute), [legacyCommute]);
  const [commuteScenarios] = useLocalStorage(
    'lifecalc.commuteScenarios',
    initialCommuteScenarios,
    normalizeCommuteScenarioCollection,
  );
  const initialTravelScenarios = useMemo(() => createTravelScenarioCollection(legacyTravel), [legacyTravel]);
  const [travelScenarios] = useLocalStorage(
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

  const [parking] = useLocalStorage(PARKING_STORAGE_KEY, DEFAULT_PARKING_STATE, normalizeParkingState);
  const [footballTeams] = useLocalStorage(FOOTBALL_TEAMS_KEY, DEFAULT_FAVORITE_TEAMS, normalizeFavoriteTeams);
  const [footballCompetitions] = useLocalStorage(FOOTBALL_COMPETITIONS_KEY, DEFAULT_FAVORITE_COMPETITIONS, normalizeFavoriteCompetitions);
  const [footballPlayers] = useLocalStorage(FOOTBALL_PLAYERS_KEY, DEFAULT_FOOTBALL_PLAYERS, normalizeFootballPlayers);
  const [lists] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [pokemonGoBag] = useLocalStorage(POKEMON_GO_BAG_KEY, DEFAULT_POKEMON_GO_BAG, normalizePokemonGoBag);

  const [purchaseAmount, setPurchaseAmount] = useState(0);
  const [fuelPriceOverride, setFuelPrice] = useState<number | null>(null);
  const fuelPrice = fuelPriceOverride ?? commute.settings.fuelPricePerLiter;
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
  const cashProjection = Array.from({ length: 7 }, (_, month) => (
    calculatePortfolioFutureValue(liquidHoldings, month * 365 / 12, month)
  ));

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
  const monthlyCommuteCost = overviewCalculation.totalCashCost * tripsPerMonth;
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
    getTrackedCommitment(finance.purchase).monthlyPayment,
  );

  const travelCalculation = calculateTripBudget(travel.budget);
  const travelYieldDays = dailyEarnings > 0 ? Math.ceil(travelCalculation.totalTripCostMyr / dailyEarnings) : 0;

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
        parking,
        footballTeams,
        footballCompetitions,
        footballPlayers,
        pokemonGoBag,
        lists,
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
        'Import this backup? Your saved commute, finance, travel, goals, work log, and included parking records, football favorites and Pokémon GO bag will be updated.',
      );
      if (!confirmed) return;

      const persisted = await saveStorageBatch({
        'lifecalc.finance': {
          ...parsed.finance,
          snapshots: parsed.hasFinancialSnapshots ? parsed.finance.snapshots : finance.snapshots ?? [],
        },
        'lifecalc.commute': parsed.commute,
        'lifecalc.commuteScenarios': parsed.commuteScenarios,
        ...(parsed.workLog ? { 'lifecalc.workLog': parsed.workLog } : {}),
        ...(parsed.travel ? { 'lifecalc.travel': parsed.travel } : {}),
        ...(parsed.travelScenarios ? { 'lifecalc.travelScenarios': parsed.travelScenarios } : {}),
        ...(parsed.goals ? { 'lifecalc.goals': parsed.goals } : {}),
        ...(parsed.parkingSaman ? { [PARKING_STORAGE_KEY]: parsed.parkingSaman } : {}),
        ...(parsed.footballTeams !== null ? { [FOOTBALL_TEAMS_KEY]: parsed.footballTeams } : {}),
        ...(parsed.footballCompetitions !== null ? { [FOOTBALL_COMPETITIONS_KEY]: parsed.footballCompetitions } : {}),
        ...(parsed.footballPlayers !== null ? { [FOOTBALL_PLAYERS_KEY]: parsed.footballPlayers } : {}),
        ...(parsed.lists !== null ? { [LISTS_KEY]: parsed.lists } : {}),
        ...(parsed.pokemonGoBag !== null ? { [POKEMON_GO_BAG_KEY]: parsed.pokemonGoBag } : {}),
      });
      setFuelPrice(parsed.commute.settings.fuelPricePerLiter);
      setPurchaseAmount(0);
      setBackupStatus(persisted
        ? { tone: 'success', message: `Imported ${file.name}.` }
        : { tone: 'neutral', message: `Import is not confirmed saved. Check the storage notice; any queued changes will retry automatically.` });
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
    if (!window.confirm('Reset all LifeCalc records, including parking saman? This updates the shared local database when SQLite is enabled.')) return;
    setIsImporting(true);
    try {
      const persisted = await saveStorageBatch({
        'lifecalc.commute': null,
        'lifecalc.finance': null,
        'lifecalc.workLog': null,
        'lifecalc.travel': null,
        'lifecalc.commuteScenarios': null,
        'lifecalc.travelScenarios': null,
        'lifecalc.goals': null,
        [PARKING_STORAGE_KEY]: null,
        [FOOTBALL_TEAMS_KEY]: null,
        [FOOTBALL_COMPETITIONS_KEY]: null,
        [POKEMON_GO_BAG_KEY]: null,
        [LISTS_KEY]: null,
      });
      setFuelPrice(DEFAULT_COMMUTE_STATE.settings.fuelPricePerLiter);
      setPurchaseAmount(0);
      if (persisted) {
        try { window.localStorage.removeItem(LAST_EXPORT_KEY); } catch { /* Non-essential metadata. */ }
        setLastExported(null);
      }
      setBackupStatus(persisted
        ? { tone: 'success', message: 'All saved records, including parking saman, were reset to the LifeCalc defaults.' }
        : { tone: 'error', message: 'Reset is not confirmed saved. Check the storage notice; any queued changes will retry automatically.' });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="page-shell dashboard-page">
      <PageHeader
        eyebrow="LifeCalc home"
        title="Your everyday overview."
        description="A little clarity for whatever comes next."
        control={(
          <a className="dashboard-try-link" href="#quick-what-if-title">Try a quick what-if <span aria-hidden="true">↗</span></a>
        )}
      />

      <dl className="dashboard-kpis" aria-label="Key numbers">
        <div><dt>Total liquid cash</dt><dd>{formatCurrency(liquidCash)}</dd><small>Excludes FDs, stocks & EPF</small></div>
        <div><dt>Daily cash yield</dt><dd className="positive-value">+{formatCurrency(dailyEarnings)}</dd><small>At your current account rates</small></div>
        <div><dt>Current trip budget</dt><dd>{formatCurrency(travelCalculation.totalTripCostMyr)}</dd><small>{travel.budget.destinationName || 'Your active trip'} · estimated total</small></div>
      </dl>

      <section className="dashboard-synergy-card dashboard-synergy-featured" aria-labelledby="dashboard-synergy-title">
        <div className="synergy-main">
          <p className="eyebrow" id="dashboard-synergy-title">Lifestyle trade-offs</p>
          <div className="synergy-coverage"><strong>{dailyCommuteCost > 0 ? `${commuteCoveredPercent.toFixed(0)}%` : '—'}</strong><h2>{dailyCommuteCost > 0 ? 'of your daily commute covered by cash yield' : 'No daily commute cost to cover'}</h2></div>
          {dailyCommuteCost > 0 ? <progress className="synergy-progress" max={100} value={Math.min(100, Math.max(0, commuteCoveredPercent))} aria-label="Daily commute covered by yield" aria-valuetext={`${commuteCoveredPercent.toFixed(1)}% coverage${commuteCoveredPercent > 100 ? ', commute fully covered' : ''}`} /> : null}
          <details className="dashboard-assumptions">
            <summary>How this is calculated</summary>
            <p>Daily liquid cash yield ÷ daily commute cost × 100. Using {overviewRouteName}, {commute.settings.tripsPerDay} {commute.settings.tripsPerDay === 1 ? 'trip' : 'trips'} per office day at {formatCurrency(commute.settings.fuelPricePerLiter)}/L. The bar fills at 100%; the percentage includes any surplus. Yield is an estimate at your current rates.</p>
          </details>
        </div>
        <dl className="synergy-stats">
          <div><dt>Daily yield</dt><dd className="positive-value">+{formatCurrency(dailyEarnings)}</dd></div>
          <div><dt>Daily commute</dt><dd>{formatCurrency(dailyCommuteCost)}</dd></div>
          {dailyCommuteCost > 0 && dailyEarnings >= dailyCommuteCost ? <div><dt>Daily surplus</dt><dd className="positive-value">+{formatCurrency(dailyEarnings - dailyCommuteCost)}</dd></div> : null}
        </dl>
      </section>

      <div className="dashboard-module-grid">
        <section className="dashboard-module-card dashboard-finance-card" aria-labelledby="dashboard-finance-title">
          <div className="dashboard-module-heading">
            <div className="module-title-wrap">
              <p>Finance</p>
              <h2 id="dashboard-finance-title">Your cash cushion</h2>
            </div>
            <button type="button" aria-label="Open Finance details" onClick={() => onNavigate('finance')}>View details <span aria-hidden="true">→</span></button>
          </div>
          <dl className="dashboard-number-list">
            <div className="dashboard-stat-row dashboard-stat-row-primary">
              <dt><span>Emergency runway</span><small>{runwayCalculation.totalMonthlyBurnRate > 0 ? `${formatCurrency(runwayCalculation.totalMonthlyBurnRate)} monthly expenses` : 'Set monthly expenses in Finance'}</small></dt>
              <dd className="stat-value">{runwayCalculation.runwayMonths >= 999 ? 'No burn rate' : `${runwayCalculation.runwayMonths.toFixed(1)} months`}</dd>
            </div>
            <div className="dashboard-stat-row">
              <dt><span>Weighted annual yield</span><small>Across your liquid accounts</small></dt>
              <dd className="stat-value">{liquidCash > 0 ? `${weightedYield.toFixed(2)}%` : '—'}</dd>
            </div>
          </dl>
          <div className="dashboard-projection">
            <div><span>Projected interest · 6 months</span><strong>+{formatCurrency(cashProjection[6] - liquidCash)}</strong></div>
            <MiniSparkline values={cashProjection} label={`Six-month liquid cash projection from ${formatCurrency(cashProjection[0])} to ${formatCurrency(cashProjection[6])}`} />
            <small>Current rates, interest reinvested, no deposits or withdrawals.</small>
          </div>
        </section>

        <F1DashboardCard onOpen={(tab) => onNavigate('f1', tab)} />

        <section className="dashboard-module-card dashboard-travel-card" aria-labelledby="dashboard-travel-title">
          <div className="dashboard-module-heading">
            <div className="module-title-wrap">
              <p>Travel</p>
              <h2 id="dashboard-travel-title">{travel.budget.destinationName || 'Your next trip'}</h2>
            </div>
            <button type="button" aria-label="Open Travel details" onClick={() => onNavigate('travel')}>View details <span aria-hidden="true">→</span></button>
          </div>
          <div className="dashboard-trip-overview"><strong>{travel.budget.durationDays} <span>days</span> <span className="trip-divider">/</span> {travel.budget.durationNights} <span>nights</span></strong><span>{travel.budget.paxCount} {travel.budget.paxCount === 1 ? 'traveler' : 'travelers'}</span></div>
          <dl className="dashboard-number-list">
            {travel.budget.paxCount > 1 ? <div className="dashboard-stat-row">
              <dt><span>Cost per person</span><small>all expenses</small></dt>
              <dd className="stat-value">{formatCurrency(travelCalculation.costPerPersonMyr)}</dd>
            </div> : null}
            <div className="dashboard-stat-row">
              <dt><span>Yield funding</span><small>from liquid cash</small></dt>
              <dd className="stat-value">{dailyEarnings > 0 ? `${travelYieldDays.toLocaleString()} days` : '—'}</dd>
            </div>
          </dl>
          <details className="dashboard-assumptions"><summary>About yield funding</summary><p>Estimated trip budget ÷ current daily liquid cash yield, rounded up. Assumes a constant yield with no compounding or withdrawals; the same yield cannot fund both travel and commuting at once.{dailyEarnings <= 0 ? ' Add a yield-bearing cash account in Finance to estimate funding time.' : ''}</p></details>
        </section>

      <section className="dashboard-what-if-card" aria-labelledby="quick-what-if-title">
        <div className="dashboard-card-heading">
          <div><p className="eyebrow">Quick what-if <span className="what-if-badge">Sandbox</span></p><h2 id="quick-what-if-title" tabIndex={-1}>Try a different number.</h2></div>
        </div>
        <p className="what-if-reassurance">Explore a purchase or fuel price. Your saved plans stay unchanged.</p>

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
      </div>

      {dueSoonRenewals.length > 0 ? (
        <section className="dashboard-renewal-strip" aria-labelledby="dashboard-renewals-title">
          <div>
            <p className="eyebrow">Renewals needing attention</p>
            <h2 id="dashboard-renewals-title">{dueSoonRenewals.length} {dueSoonRenewals.length === 1 ? 'commitment' : 'commitments'} due or overdue</h2>
            <p>Next 30 days · {dueSoonRenewals.slice(0, 3).map(({ item, daysUntil }) => `${item.name} (${daysUntil < 0 ? `${Math.abs(daysUntil)}d overdue` : `${daysUntil}d`})`).join(' · ')}</p>
          </div>
          <button type="button" onClick={() => onNavigate('finance', 'subscriptions')}>Review renewals</button>
        </section>
      ) : null}

      <section className="dashboard-backup-card" aria-labelledby="backup-title">
        <div className="dashboard-backup-copy">
          <p className="eyebrow">Your data</p>
          <h2 id="backup-title">Backup & restore</h2>
          <p>Export your calculators, goal plan, travel budget, work log, and parking records into one JSON file. Importing or resetting always asks before replacing anything.</p>
          {lastExported ? (
            <small className="last-backup-badge">Last exported: {new Date(lastExported).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
          ) : null}
        </div>
        <div className="backup-actions">
          <button className="backup-button backup-button-primary" type="button" onClick={handleExport}>Export data</button>
          <details className="backup-more">
            <summary aria-label="More backup actions">•••</summary>
            <div className="backup-more-menu">
              <button className="backup-button" type="button" disabled={isImporting} aria-busy={isImporting} onClick={() => importInputRef.current?.click()}>{isImporting ? <LoadingLabel>Working…</LoadingLabel> : 'Import data'}</button>
              <button className="backup-button backup-button-danger" type="button" disabled={isImporting} onClick={handleReset}>Reset all data</button>
            </div>
          </details>
          <input ref={importInputRef} type="file" accept=".json,application/json" hidden onChange={handleImport} />
        </div>
        <p className={`backup-status backup-status-${backupStatus.tone}`} aria-live="polite">{backupStatus.message}</p>
      </section>
    </div>
  );
}
