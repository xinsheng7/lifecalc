'use client';

import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_WORK_LOG_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
  normalizeWorkLogState,
} from '@/src/state/defaults';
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
import {
  calculatePortfolioBalance,
  calculatePortfolioDailyInterest,
  calculatePortfolioPurchaseOpportunityCost,
  calculateWeightedAnnualRate,
  getIncludedHoldings,
} from '@/src/utils/yieldCalculator';

interface DashboardPageProps {
  onNavigate: (page: 'commute' | 'finance') => void;
}

type BackupStatus = {
  tone: 'success' | 'error' | 'neutral';
  message: string;
};

const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [commute, setCommute, resetCommute] = useLocalStorage(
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
  const [purchaseAmount, setPurchaseAmount] = useState(0);
  const [fuelPrice, setFuelPrice] = useState(commute.settings.fuelPricePerLiter);
  const [isImporting, setIsImporting] = useState(false);
  const [backupStatus, setBackupStatus] = useState<BackupStatus>({
    tone: 'neutral',
    message: 'Exported JSON is not encrypted, so keep the file somewhere private.',
  });
  const importInputRef = useRef<HTMLInputElement>(null);

  const liquidHoldings = getIncludedHoldings(finance.holdings, false);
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
      const backup = createLifeCalcBackup(commute, finance, workLog);
      const filename = createBackupFilename();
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
      const confirmed = window.confirm(parsed.workLog
        ? 'Import this backup? Your current commute, finance and work log data will be replaced.'
        : 'Import this older backup? Your current commute and finance data will be replaced. Your work log will be kept.');
      if (!confirmed) return;

      const commutePersisted = setCommute(parsed.commute);
      const financePersisted = setFinance(parsed.finance);
      const persistenceResults = [commutePersisted, financePersisted];
      if (parsed.workLog) persistenceResults.push(setWorkLog(parsed.workLog));
      const partiallyPersisted = persistenceResults.some(Boolean) && !persistenceResults.every(Boolean);
      if (partiallyPersisted) {
        const rollbackResults = [setCommute(commute), setFinance(finance)];
        if (parsed.workLog) rollbackResults.push(setWorkLog(workLog));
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
      const olderBackupNote = parsed.workLog ? '' : ' Your existing work log was kept.';
      setBackupStatus(persistenceResults.every(Boolean)
        ? { tone: 'success', message: `Imported ${file.name}.${olderBackupNote}` }
        : { tone: 'neutral', message: `Imported ${file.name} for this session, but browser storage is unavailable.${olderBackupNote}` });
    } catch (error) {
      setBackupStatus({
        tone: 'error',
        message: error instanceof Error ? error.message : 'LifeCalc could not read that backup.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleReset = () => {
    const confirmed = window.confirm('Reset all LifeCalc data? This removes your saved commute, finance and work log records from this browser.');
    if (!confirmed) return;

    const commutePersisted = resetCommute();
    const financePersisted = resetFinance();
    const workLogPersisted = resetWorkLog();
    const persistenceResults = [commutePersisted, financePersisted, workLogPersisted];
    if (persistenceResults.some(Boolean) && !persistenceResults.every(Boolean)) {
      const rollbackResults = [setCommute(commute), setFinance(finance), setWorkLog(workLog)];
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
    setBackupStatus(persistenceResults.every(Boolean)
      ? { tone: 'success', message: 'All saved data was reset to the LifeCalc defaults.' }
      : { tone: 'neutral', message: 'Data was reset for this session, but browser storage is unavailable.' });
  };

  return (
    <div className="page-shell dashboard-page">
      <PageHeader
        eyebrow="LifeCalc home"
        title="Your life, in a few useful numbers."
        description="A quiet overview of your liquid cash and monthly commute—without turning your life into a wall of charts."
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
            <div><p>Finance</p><h2 id="dashboard-finance-title">Money available now</h2></div>
            <button type="button" onClick={() => onNavigate('finance')}>Open Finance <span aria-hidden="true">→</span></button>
          </div>
          <dl className="dashboard-number-list">
            <div>
              <dt><span>Total liquid cash</span><small>EPF kept separate</small></dt>
              <dd>{formatCurrency(liquidCash)}</dd>
            </div>
            <div>
              <dt><span>Daily earnings</span><small>simple estimate</small></dt>
              <dd>{formatCurrency(dailyEarnings)}</dd>
            </div>
            <div>
              <dt><span>Weighted yield</span><small>across liquid holdings</small></dt>
              <dd>{liquidCash > 0 ? `${weightedYield.toFixed(2)}%` : '—'}</dd>
            </div>
          </dl>
        </section>

        <section className="dashboard-module-card dashboard-commute-card" aria-labelledby="dashboard-commute-title">
          <div className="dashboard-module-heading">
            <div><p>Commute</p><h2 id="dashboard-commute-title">Your monthly route snapshot</h2></div>
            <button type="button" onClick={() => onNavigate('commute')}>Open Commute <span aria-hidden="true">→</span></button>
          </div>
          <dl className="dashboard-number-list">
            <div>
              <dt><span>Monthly commute</span><small>{tripsPerMonth > 0 ? `using ${overviewRouteName}` : 'Set your monthly routine'}</small></dt>
              <dd>{formatCurrency(monthlyCommuteCost)}</dd>
            </div>
            <div>
              <dt><span>Commute time</span><small>{tripsPerMonth > 0 ? `${tripsPerMonth} trips per month` : 'Set your monthly routine'}</small></dt>
              <dd>{formatHoursAndMinutes(monthlyCommuteMinutes)}</dd>
            </div>
            <div>
              <dt><span>{fasterRouteMetric.label}</span><small>{fasterRouteMetric.note}</small></dt>
              <dd>{fasterRouteMetric.value}</dd>
            </div>
          </dl>
        </section>
      </div>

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
          <p>Export your calculators and work log into one JSON file. Importing or resetting always asks before replacing anything.</p>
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
