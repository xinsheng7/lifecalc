'use client';

import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';

import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Download, MoreHorizontal, Trash2, Upload } from 'lucide-react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { LoadingLabel } from '@/src/components/common/LoadingIndicator';
import { GameUpdatesSection } from '@/src/components/dashboard/GameUpdatesSection';
import { NextGamesDashboardCard } from '@/src/components/dashboard/NextGamesDashboardCard';
import { WorkDashboardCard } from '@/src/components/dashboard/WorkDashboardCard';
import { F1DashboardCard } from '@/src/components/f1/F1DashboardCard';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { saveStorageBatch, usesLocalSqlite } from '@/src/state/storageClient';
import { DEFAULT_PARKING_STATE, normalizeParkingState, PARKING_STORAGE_KEY } from '@/src/state/parking';
import { DEFAULT_FAVORITE_TEAMS, DEFAULT_FAVORITE_COMPETITIONS, FOOTBALL_TEAMS_KEY, FOOTBALL_COMPETITIONS_KEY, normalizeFavoriteTeams, normalizeFavoriteCompetitions } from '@/src/state/footballFavorites';
import { DEFAULT_FOOTBALL_PLAYERS, FOOTBALL_PLAYERS_KEY, normalizeFootballPlayers } from '@/src/state/footballPlayers';
import { DEFAULT_POKEMON_GO_BAG, normalizePokemonGoBag, POKEMON_GO_BAG_KEY } from '@/src/state/pokemonGoBag';
import { EMPTY_STOCKS, normalizeStocks } from '@/src/state/stocks';
import { EMPTY_PORTFOLIO, normalizeStockPortfolio } from '@/src/state/stockPortfolio';
import { DEFAULT_SALARY_STATE, normalizeSalaryState, SALARY_STORAGE_KEY } from '@/src/state/salary';
import { DEFAULT_TAX_TRACKER_STATE, normalizeTaxTrackerState, TAX_TRACKER_KEY } from '@/src/state/taxTracker';
import { DEFAULT_GAMING_HUB_STATE, GAMING_HUB_KEY, normalizeGamingHubState } from '@/src/state/gamingHub';
import { BUCKET_LIST_KEY, DEFAULT_BUCKET_LIST_STATE, normalizeBucketListState } from '@/src/utils/bucketList';
import {
  BILLING_CYCLES_KEY,
  DEFAULT_BILLING_CYCLE_SETTINGS,
  EMPTY_PAYMENT_CHECKER_ENTRIES,
  normalizeBillingCycleSettings,
  normalizePaymentCheckerEntries,
  PAYMENT_CHECKER_KEY,
} from '@/src/utils/purchasePaymentTimeline';
import { NBA_TEAMS_KEY, normalizeNbaTeams } from '@/src/hooks/useNbaTeams';
import { NBA_TEAMS } from '@/src/data/nbaTeams';
import type { NbaPlayerIdentity } from '@/src/types/nbaPlayers';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_GOALS_STATE,
  DEFAULT_TRAVEL_STATE,
  DEFAULT_WORK_LOG_STATE,
  normalizeFinanceState,
  normalizeGoalsState,
  normalizeTravelState,
  normalizeWorkLogState,
} from '@/src/state/defaults';
import {
  createTravelScenarioCollection,
  normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import {
  createBackupFilename,
  createLifeCalcBackup,
  NBA_PLAYERS_KEY,
  parseLifeCalcBackupText,
  STOCK_PORTFOLIO_KEY,
  STOCKS_STORAGE_KEY,
} from '@/src/utils/backup';
import { formatCurrency } from '@/src/utils/formatters';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import {
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioFutureValue,
  calculateWeightedAnnualRate,
  getLiquidHoldings,
  getTrackedCommitment,
} from '@/src/utils/yieldCalculator';

interface DashboardPageProps {
  onNavigate: (page: 'finance' | 'travel' | 'goals' | 'work' | 'f1' | 'nba' | 'football' | 'gaming', section?: string) => void;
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
      <span className="mini-sparkline-scale">
        <span><small>Today</small><strong>{formatCurrency(values[0])}</strong></span>
        <span><small>In 6 months</small><strong>{formatCurrency(values[values.length - 1])}</strong></span>
      </span>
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

const DEFAULT_NBA_TEAM_IDS = NBA_TEAMS.map(t => t.id);
const DEFAULT_NBA_PLAYERS: NbaPlayerIdentity[] = [];
const normalizeBackupNbaPlayers = (value: unknown): NbaPlayerIdentity[] =>
  Array.isArray(value)
    ? value.filter(
        (p): p is NbaPlayerIdentity =>
          Boolean(p) && typeof p === 'object' && typeof (p as NbaPlayerIdentity).id === 'string' && typeof (p as NbaPlayerIdentity).name === 'string',
      )
    : DEFAULT_NBA_PLAYERS;

export function DashboardPage({ onNavigate }: DashboardPageProps) {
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
  const initialTravelScenarios = useMemo(() => createTravelScenarioCollection(legacyTravel), [legacyTravel]);
  const [travelScenarios] = useLocalStorage(
    'lifecalc.travelScenarios',
    initialTravelScenarios,
    normalizeTravelScenarioCollection,
  );
  const travel = travelScenarios.items.find((item) => item.id === travelScenarios.activeId)?.state
    ?? travelScenarios.items[0]?.state
    ?? legacyTravel;

  const [parking] = useLocalStorage(PARKING_STORAGE_KEY, DEFAULT_PARKING_STATE, normalizeParkingState);
  const [footballTeams] = useLocalStorage(FOOTBALL_TEAMS_KEY, DEFAULT_FAVORITE_TEAMS, normalizeFavoriteTeams);
  const [footballCompetitions] = useLocalStorage(FOOTBALL_COMPETITIONS_KEY, DEFAULT_FAVORITE_COMPETITIONS, normalizeFavoriteCompetitions);
  const [footballPlayers] = useLocalStorage(FOOTBALL_PLAYERS_KEY, DEFAULT_FOOTBALL_PLAYERS, normalizeFootballPlayers);
  const [lists] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [pokemonGoBag] = useLocalStorage(POKEMON_GO_BAG_KEY, DEFAULT_POKEMON_GO_BAG, normalizePokemonGoBag);
  const [stocks] = useLocalStorage(STOCKS_STORAGE_KEY, EMPTY_STOCKS, normalizeStocks);
  const [stockPortfolio] = useLocalStorage(STOCK_PORTFOLIO_KEY, EMPTY_PORTFOLIO, normalizeStockPortfolio);
  const [salaryRecords] = useLocalStorage(SALARY_STORAGE_KEY, DEFAULT_SALARY_STATE, normalizeSalaryState);
  const [taxTracker] = useLocalStorage(TAX_TRACKER_KEY, DEFAULT_TAX_TRACKER_STATE, normalizeTaxTrackerState);
  const [gamingHub] = useLocalStorage(GAMING_HUB_KEY, DEFAULT_GAMING_HUB_STATE, normalizeGamingHubState);
  const [bucketList] = useLocalStorage(BUCKET_LIST_KEY, DEFAULT_BUCKET_LIST_STATE, normalizeBucketListState);
  const [billingCycles] = useLocalStorage(BILLING_CYCLES_KEY, DEFAULT_BILLING_CYCLE_SETTINGS, normalizeBillingCycleSettings);
  const [paymentChecker] = useLocalStorage(PAYMENT_CHECKER_KEY, EMPTY_PAYMENT_CHECKER_ENTRIES, normalizePaymentCheckerEntries);
  const [nbaFavoriteTeams] = useLocalStorage(NBA_TEAMS_KEY, DEFAULT_NBA_TEAM_IDS, normalizeNbaTeams);
  const [nbaFavoritePlayers] = useLocalStorage(NBA_PLAYERS_KEY, DEFAULT_NBA_PLAYERS, normalizeBackupNbaPlayers);

  const [isExporting, setIsExporting] = useState(false);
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

  const subCalculation = calculateSubscriptionTotals(
    finance.subscriptions,
    weightedYield,
    DEFAULT_COMMUTE_STATE.settings.hourlyTimeValue ?? 30,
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

  const localFolderBackupEnabled = usesLocalSqlite();

  const prepareBackupExport = () => {
    const now = new Date();
    const backup = createLifeCalcBackup(
      DEFAULT_COMMUTE_STATE,
      finance,
      workLog,
      travel,
      now,
      undefined,
      travelScenarios,
      goals,
      parking,
      footballTeams,
      footballCompetitions,
      footballPlayers,
      pokemonGoBag,
      lists,
      {
        stocks,
        stockPortfolio,
        salaryRecords,
        taxTracker,
        gamingHub,
        bucketList,
        billingCycles,
        paymentChecker,
        nbaFavoriteTeams,
        nbaFavoritePlayers,
      },
    );
    const filename = createBackupFilename(now);
    const jsonText = JSON.stringify(backup, null, 2);
    if (new Blob([jsonText], { type: 'application/json' }).size > MAX_BACKUP_BYTES) {
      setBackupStatus({ tone: 'error', message: 'Your data is larger than the 5 MB backup limit.' });
      return null;
    }
    return { filename, jsonText, now };
  };

  const downloadBackupFile = (filename: string, jsonText: string) => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement('a');
    downloadLink.href = objectUrl;
    downloadLink.download = filename;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  };

  const recordExportSuccess = (now: Date, message: string) => {
    const iso = now.toISOString();
    setLastExportString(iso);
    setLastExported(iso);
    setBackupStatus({ tone: 'success', message });
  };

  const handleExport = async () => {
    setIsExporting(true);
    try {
      const prepared = prepareBackupExport();
      if (!prepared) return;

      if (localFolderBackupEnabled) {
        try {
          const response = await fetch('/api/storage/backups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              filename: prepared.filename,
              content: prepared.jsonText,
            }),
          });
          if (response.ok) {
            recordExportSuccess(
              prepared.now,
              `Saved ${prepared.filename} to data/backups/json/`,
            );
            return;
          }
        } catch {
          // Fall back to standard browser download when local backup route is unavailable.
        }
      }

      downloadBackupFile(prepared.filename, prepared.jsonText);
      recordExportSuccess(prepared.now, `Exported ${prepared.filename}`);
    } catch {
      setBackupStatus({ tone: 'error', message: 'LifeCalc could not create the backup file.' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadCopy = () => {
    try {
      const prepared = prepareBackupExport();
      if (!prepared) return;
      downloadBackupFile(prepared.filename, prepared.jsonText);
      recordExportSuccess(prepared.now, `Exported ${prepared.filename}`);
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
        'Import this backup? Your saved finance (transactions, salary, tax receipts, bucket list), stocks, travel, goals, work log, gaming hub, parking records, sports favorites, and Pokémon GO bag will be updated.'
        + (finance.ledger && !parsed.finance.ledger ? ' This backup predates transaction tracking. It will replace the current ledger with the older finance state.' : ''),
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
        ...(parsed.stocks !== null ? { [STOCKS_STORAGE_KEY]: parsed.stocks } : {}),
        ...(parsed.stockPortfolio !== null ? { [STOCK_PORTFOLIO_KEY]: parsed.stockPortfolio } : {}),
        ...(parsed.salaryRecords !== null ? { [SALARY_STORAGE_KEY]: parsed.salaryRecords } : {}),
        ...(parsed.taxTracker !== null ? { [TAX_TRACKER_KEY]: parsed.taxTracker } : {}),
        ...(parsed.gamingHub !== null ? { [GAMING_HUB_KEY]: parsed.gamingHub } : {}),
        ...(parsed.bucketList !== null ? { [BUCKET_LIST_KEY]: parsed.bucketList } : {}),
        ...(parsed.billingCycles !== null ? { [BILLING_CYCLES_KEY]: parsed.billingCycles } : {}),
        ...(parsed.paymentChecker !== null ? { [PAYMENT_CHECKER_KEY]: parsed.paymentChecker } : {}),
        ...(parsed.nbaFavoriteTeams !== null ? { [NBA_TEAMS_KEY]: parsed.nbaFavoriteTeams } : {}),
        ...(parsed.nbaFavoritePlayers !== null ? { [NBA_PLAYERS_KEY]: parsed.nbaFavoritePlayers } : {}),
      });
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
        [FOOTBALL_PLAYERS_KEY]: null,
        [POKEMON_GO_BAG_KEY]: null,
        [LISTS_KEY]: null,
        [STOCKS_STORAGE_KEY]: null,
        [STOCK_PORTFOLIO_KEY]: null,
        [SALARY_STORAGE_KEY]: null,
        [TAX_TRACKER_KEY]: null,
        [GAMING_HUB_KEY]: null,
        [BUCKET_LIST_KEY]: null,
        [BILLING_CYCLES_KEY]: null,
        [PAYMENT_CHECKER_KEY]: null,
        [NBA_TEAMS_KEY]: null,
        [NBA_PLAYERS_KEY]: null,
      });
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
      />

      <dl className="dashboard-kpis" aria-label="Key numbers">
        <div><dt>Total liquid cash</dt><dd>{formatCurrency(liquidCash)}</dd><small>Excludes FDs, stocks & EPF</small></div>
        <div><dt>Daily cash yield</dt><dd className="positive-value">+{formatCurrency(dailyEarnings)}</dd><small>At your current account rates</small></div>
        <div><dt>Current trip budget</dt><dd>{formatCurrency(travelCalculation.totalTripCostMyr)}</dd><small>{travel.budget.destinationName || 'Your active trip'} · estimated total</small></div>
      </dl>

      {dueSoonRenewals.length > 0 ? (
        <section className="dashboard-renewal-strip" aria-labelledby="dashboard-renewals-title">
          <div>

            <h2 id="dashboard-renewals-title">{dueSoonRenewals.length} {dueSoonRenewals.length === 1 ? 'commitment' : 'commitments'} due or overdue</h2>
            <p>Next 30 days · {dueSoonRenewals.slice(0, 3).map(({ item, daysUntil }) => `${item.name} (${daysUntil < 0 ? `${Math.abs(daysUntil)}d overdue` : `${daysUntil}d`})`).join(' · ')}</p>
          </div>
          <button type="button" onClick={() => onNavigate('finance', 'subscriptions')}>Review renewals</button>
        </section>
      ) : null}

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
              <dt><span>Yield to fund trip</span><small>{dailyEarnings > 0 ? `At +${formatCurrency(dailyEarnings)}/day cash yield` : 'Add yield in Finance to estimate'}</small></dt>
              <dd className="stat-value">{dailyEarnings > 0 ? `${travelYieldDays.toLocaleString()} days` : '—'}</dd>
            </div>
          </dl>
          <details className="dashboard-assumptions"><summary>About yield funding</summary><p>Estimated trip budget ÷ current daily liquid cash yield, rounded up. Assumes a constant yield with no compounding or withdrawals.{dailyEarnings <= 0 ? ' Add a yield-bearing cash account in Finance to estimate funding time.' : ''}</p></details>
        </section>

        <NextGamesDashboardCard
          onOpenNba={() => onNavigate('nba')}
          onOpenFootball={() => onNavigate('football')}
        />
        <F1DashboardCard onOpen={(tab) => onNavigate('f1', tab)} />
      </div>

      <WorkDashboardCard workLog={workLog} onOpen={() => onNavigate('work')} />

      <GameUpdatesSection onOpenGamingHub={() => onNavigate('gaming')} />

      <section className="dashboard-backup-card" aria-labelledby="backup-title">
        <div className="dashboard-backup-header">
          <div className="dashboard-backup-heading">
            <p className="dashboard-backup-eyebrow">Local data</p>
            <h2 id="backup-title">Backup &amp; restore</h2>
          </div>

          <div className="backup-actions">
            <button
              className="backup-button backup-button-primary"
              type="button"
              disabled={isExporting || isImporting}
              aria-busy={isExporting}
              onClick={() => void handleExport()}
            >
              <Download size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>Export data</span>
            </button>
            <details className="backup-more">
              <summary aria-label="More backup actions">
                <MoreHorizontal size={16} strokeWidth={2.2} aria-hidden="true" />
              </summary>
              <div className="backup-more-menu">
                <button
                  className="backup-button"
                  type="button"
                  disabled={isExporting || isImporting}
                  onClick={handleDownloadCopy}
                >
                  <Download size={14} strokeWidth={2.1} aria-hidden="true" />
                  <span>Download JSON copy</span>
                </button>
                <button
                  className="backup-button"
                  type="button"
                  disabled={isExporting || isImporting}
                  aria-busy={isImporting}
                  onClick={() => importInputRef.current?.click()}
                >
                  <Upload size={14} strokeWidth={2.1} aria-hidden="true" />
                  <span>{isImporting ? <LoadingLabel>Working…</LoadingLabel> : 'Import data'}</span>
                </button>
                <button
                  className="backup-button backup-button-danger"
                  type="button"
                  disabled={isExporting || isImporting}
                  onClick={handleReset}
                >
                  <Trash2 size={14} strokeWidth={2.1} aria-hidden="true" />
                  <span>Reset all data</span>
                </button>
              </div>
            </details>
            <input ref={importInputRef} type="file" accept=".json,application/json" hidden onChange={handleImport} />
          </div>
        </div>

        <p className="dashboard-backup-description">
          {localFolderBackupEnabled
            ? 'Export all saved LifeCalc records into data/backups/json/ as a JSON file. Importing or resetting always asks before replacing anything.'
            : 'Export all saved LifeCalc records into one JSON file. Importing or resetting always asks before replacing anything.'}
        </p>

        <div className="dashboard-backup-footer">
          <p className={`backup-status backup-status-${backupStatus.tone}`} aria-live="polite">
            {backupStatus.message}
          </p>
          {lastExported ? (
            <span className="last-backup-badge">
              Last exported: {new Date(lastExported).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          ) : null}
        </div>
      </section>
    </div>
  );
}
