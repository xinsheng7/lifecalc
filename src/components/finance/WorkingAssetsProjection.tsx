import { useMemo, useState } from 'react';
import type { CashHolding, FinanceState, ProjectionPeriod } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import type { ListItem } from '@/src/state/lists';
import { formatCurrency } from '@/src/utils/formatters';
import { getProjectionPeriod } from '@/src/utils/yieldCalculator';
import { savedWorkScenario } from '@/src/utils/workScenario';
import type { WorkScenarioSettings } from '@/src/utils/workScenario';
import { monthKey } from '@/src/utils/plannedPurchaseForecast';
import { WorkScenarioDialog } from './WorkScenarioDialog';
import { ProjectionChart } from './ProjectionChart';
import { projectWorkingAssets } from '@/src/utils/workingAssetsProjection';
import { ProjectionPeriodLabel, projectionAgeLabel } from './ProjectionPeriodLabel';
import './working-assets.css';

export const WORKING_HORIZONS = [10, 20, 30, 40, 50] as const;

interface Props {
  finance: FinanceState;
  goals: GoalsState;
  items: ListItem[];
  selectedHoldings: CashHolding[];
  period: ProjectionPeriod;
  onPeriodChange: (period: ProjectionPeriod) => void;
  onEditBudget?: () => void;
  settings: WorkScenarioSettings | null;
  onSettingsChange: (settings: WorkScenarioSettings | null) => void;
}

const monthLabel = (month: string) => new Intl.DateTimeFormat('en-MY', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));

export function WorkingAssetsProjection({ finance, goals, items, selectedHoldings, period, onPeriodChange, onEditBudget, settings, onSettingsChange }: Props) {
  const [allAssets, setAllAssets] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const holdings = allAssets ? finance.holdings : selectedHoldings;
  const result = useMemo(() => projectWorkingAssets(finance, goals, items, holdings, 600, new Date(), settings), [finance, goals, items, holdings, settings]);
  const requested = getProjectionPeriod(period).months;
  const months = WORKING_HORIZONS.some(years => years * 12 === requested) ? requested : 120;
  const selected = result.points[months];
  const first = result.firstMonth!;
  const firstSpending = first.expenses + first.commitments + first.purchases;
  const chartPoints = result.points.slice(0, months + 1);
  const firstIncome = result.incomeSchedule[0];
  const salaryZero = firstIncome.salary <= 0;
  const effective = result.settings;


  return <div className="working-assets-projection">
    <label className="working-assets-toggle"><input type="checkbox" checked={allAssets} onChange={event => setAllAssets(event.currentTarget.checked)} /><span><strong>Include all assets</strong><small>{allAssets ? 'Starts with all Finance accounts, including FDs, stocks and EPF.' : 'Starts with the account selection used by your current projection.'}</small></span></label>
    <div className="working-budget-context">
      <dl aria-label="Current work and budget assumptions">
        <div><dt>Take-home salary / month</dt><dd>{formatCurrency(firstIncome.salary)}</dd></div>
        <div><dt>Spending · {monthLabel(first.month)}</dt><dd>{formatCurrency(firstSpending)}</dd></div>
        <div><dt>Monthly investment transfer</dt><dd>{formatCurrency(effective.monthlyInvestment)}</dd></div>
      </dl>
      <button type="button" className="ui-button ui-secondary" onClick={() => setSettingsOpen(true)}>Scenario settings</button>
    </div>
    <p className="working-assumption-note"><strong>{settings ? "Custom scenario" : "Saved assumptions"}</strong> · {effective.employment === "employed" ? "Employed" : "Not working"} · {effective.annualRaisePercent}% annual salary adjustment · {effective.bonusMonths} bonus months in {new Date(Date.UTC(2000, effective.bonusMonth - 1, 1)).toLocaleDateString("en-MY", {month:"long",timeZone:"UTC"})}{effective.changes.length ? ` · ${effective.changes.length} scheduled changes` : ""}. Starts next month; saved payments and asset-transfer rules remain included.</p>
    {salaryZero && <p className="working-projection-warning" role="status">The scenario starts with no salary income. Spending continues; any scheduled return to work or salary change is applied in its selected month.</p>}
    <div className="period-selector working-horizons" role="group" aria-label="Working projection horizon">
      {WORKING_HORIZONS.map(years => <button key={years} type="button" className={`period-button${months === years * 12 ? ' period-button-active' : ''}`} aria-label={`${years} years · ${projectionAgeLabel(years * 12)}`} aria-pressed={months === years * 12} onClick={() => onPeriodChange(`${years}years` as ProjectionPeriod)}><ProjectionPeriodLabel shortLabel={`${years}Y`} months={years * 12} /></button>)}
    </div>
    <div className="projection-result working-result" aria-live="polite">
      <div><span>Starting assets</span><strong>{formatCurrency(result.startingAssets)}</strong></div>
      <div className="projection-arrow" aria-hidden="true">→</div>
      <div><span>After {months / 12} years · {monthLabel(selected.month)}</span><strong>{formatCurrency(selected.total)}</strong></div>
    </div>
    <dl className="working-total-breakdown" aria-label="How the projected total is built">
      <div><dt>Net income saved</dt><dd>{formatCurrency(selected.netSalarySaved)}<small>Includes {formatCurrency(selected.bonusIncome)} in bonuses received</small></dd></div>
      <div><dt>Asset growth</dt><dd>{formatCurrency(selected.growth)}</dd></div>
      <div><dt>Projected liquid cash</dt><dd>{formatCurrency(selected.cash)}</dd></div>
    </dl>
    {selected.cash < 0 && <p className="working-projection-warning" role="status">The cash forecast has a {formatCurrency(Math.abs(selected.cash))} funding gap. Other assets are not automatically sold to cover it; the gap is deducted from the projected total.</p>}
    <ProjectionChart values={chartPoints.map(point => point.total)} title={`Assets with work scenario over ${months / 12} years`} description={`Starts at ${formatCurrency(result.startingAssets)}. Ends at ${formatCurrency(selected.total)}, including ${formatCurrency(selected.netSalarySaved)} net income saved and ${formatCurrency(selected.growth)} asset growth.`} middleLabel={`${months / 24} years`} endLabel={`${months / 12} years`} caption="Nominal MYR · scenario assumptions and saved asset rates · not adjusted for inflation" />
    <section className="working-milestones" aria-labelledby="working-milestones-title">
      <h3 id="working-milestones-title">Your long-term milestones</h3>
      <dl>{WORKING_HORIZONS.map(years => {
        const point = result.points[years * 12];
        return <div key={years} className={years * 12 === months ? 'is-selected' : undefined}><dt>{years} years <small>{monthLabel(point.month)}</small></dt><dd>{formatCurrency(point.total)}<small>{formatCurrency(point.netSalarySaved)} saved from income · {formatCurrency(point.growth)} growth</small></dd></div>;
      })}</dl>
    </section>
    <details className="finance-assumptions"><summary>Working projection assumptions</summary>
      <p>The default scenario follows the saved monthly take-home income shared by Finance and Goals. Custom settings override it only for this simulation. The first projected month is {monthLabel(first.month)}; this month’s salary is not added again. Living expenses, household contributions and investment amounts follow the saved budget unless overridden in Scenario settings. Included subscriptions, unpaid installments and dated purchases use the existing schedules.</p>
      <p>Only the pay and employment changes in this scenario are applied; saved Timeline salary, bonus and expense rules are not added again. Annual adjustments apply after 12 employed months at a salary; new salaries and returns to work restart that clock. Bonuses equal the salary in the selected payout month × bonus months and are not paid while not working. There is no inflation or extra payroll tax calculation.</p>
      <p>Liquid cash uses the current weighted cash rate ({result.annualCashRate.toFixed(2)}% p.a.) with monthly forecast compounding. Cash deficits earn no interest. Fixed deposits earn only until maturity without automatic renewal. Existing EPF uses its saved dividend assumption; future employee or employer EPF contributions are not inferred from take-home salary. Stocks stay at their entered market value.</p>
      <p>Monthly investment transfers reduce projected cash and add the same principal to projected assets once, with no assumed investment return. Already recorded investment capital is not added again. Net income saved is salary plus bonuses minus spending, before those transfers. This view reads Finance account balances; it does not add the separate Stocks portfolio a second time or change any actual balances.</p>
    </details>
    {settingsOpen && <WorkScenarioDialog initial={effective} defaults={savedWorkScenario(finance, goals)} followsSaved={settings === null} firstMonth={first.month} lastMonth={monthKey(new Date(), 600)} onApply={onSettingsChange} onClose={() => setSettingsOpen(false)} onEditBudget={onEditBudget} />}
  </div>;
}
