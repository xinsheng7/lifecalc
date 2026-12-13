import { useState } from 'react';
import type { FormEvent } from 'react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import type { LocalStorageUpdate } from '@/src/hooks/useLocalStorage';
import type { RunwayCalculation, RunwaySettings } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import { calculateSurvivalRunway, getMonthlyLivingExpenses, getMonthlyInvestment, getHouseholdExpenses } from '@/src/utils/runwayCalculator';
import {monthKey} from '@/src/utils/plannedPurchaseForecast';

interface EmergencyRunwayCardProps {
  runway: RunwaySettings;
  calculation: RunwayCalculation;
  monthlySubscriptions: number;
  liquidCash: number;
  fixedDepositCash?: number;
  monthlyIncome: number;
  onIncomeChange: (value: number) => void | Promise<unknown>;
  onChange: (update: LocalStorageUpdate<RunwaySettings>) => void | Promise<unknown>;
  recordedInvestmentCapital?: number;
}

function withSurvivalDefaults(runway: RunwaySettings): RunwaySettings {
  return {
    ...runway,
    survivalDailyExpense: runway.survivalDailyExpense ?? Math.round((runway.monthlyBaseExpenses / 30) * 100) / 100,
    survivalIncludeHousehold: runway.survivalIncludeHousehold ?? true,
    survivalIncludeSubscriptions: runway.survivalIncludeSubscriptions ?? runway.includeSubscriptions,
    survivalIncludeFd: runway.survivalIncludeFd ?? false,
    useSurvivalMode: Boolean(runway.useSurvivalMode),
  };
}

export function EmergencyRunwayCard({
  runway,
  calculation,
  monthlySubscriptions,
  liquidCash,
  fixedDepositCash = 0,
  monthlyIncome,
  onIncomeChange,
  onChange,
  recordedInvestmentCapital,
}: EmergencyRunwayCardProps) {
  const display = calculateSurvivalRunway(liquidCash, runway, monthlySubscriptions, calculation.commitmentExpenses, fixedDepositCash);
  const {
    runwayMonths,
    runwayYears,
    runwayDays,
    dailyBurnRate,
    isSurvivalMode,
    includesFixedDeposits,
    status,
    statusLabel,
    statusDescription,
    targetAmount,
    surplusOrShortfall,
  } = display;

  const [editing,setEditing]=useState(false), [draftRunway,setDraftRunway]=useState(runway),[draftIncome,setDraftIncome]=useState(monthlyIncome),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [survivalEditing, setSurvivalEditing] = useState(false);
  const [draftSurvival, setDraftSurvival] = useState<RunwaySettings>(() => withSurvivalDefaults(runway));
  const [survivalBusy, setSurvivalBusy] = useState(false);
  const [survivalError, setSurvivalError] = useState('');
  const survivalPreview = calculateSurvivalRunway(liquidCash, draftSurvival, monthlySubscriptions, calculation.commitmentExpenses, fixedDepositCash);

  function openSurvivalEditor() {
    setDraftSurvival(withSurvivalDefaults(runway));
    setSurvivalError('');
    setSurvivalEditing(true);
  }

  async function saveBudget(event:FormEvent) {
    event.preventDefault();if(busy)return;
    setBusy(true);setError('');
    try {const results=await Promise.all([onIncomeChange(draftIncome),onChange(draftRunway)]);if(results.every(result=>result!==false))setEditing(false);else setError('Saving will retry; check storage status.');}catch(reason){setError(reason instanceof Error?reason.message:'Unable to save budget.');}finally{setBusy(false);}
  }

  async function saveSurvival(event: FormEvent) {
    event.preventDefault();
    if (survivalBusy) return;
    setSurvivalBusy(true);
    setSurvivalError('');
    try {
      const saved = await onChange({
        ...runway,
        targetRunwayMonths: Math.max(1, Math.min(120, Math.round(draftSurvival.targetRunwayMonths))),
        useSurvivalMode: Boolean(draftSurvival.useSurvivalMode),
        survivalDailyExpense: Math.max(0, draftSurvival.survivalDailyExpense ?? 0),
        survivalIncludeHousehold: draftSurvival.survivalIncludeHousehold !== false,
        survivalIncludeSubscriptions: draftSurvival.survivalIncludeSubscriptions !== false,
        survivalIncludeFd: Boolean(draftSurvival.survivalIncludeFd),
      });
      if (saved !== false) setSurvivalEditing(false);
      else setSurvivalError('Saving will retry; check storage status.');
    } catch (reason) {
      setSurvivalError(reason instanceof Error ? reason.message : 'Unable to save survival estimate.');
    } finally {
      setSurvivalBusy(false);
    }
  }

  return (
    <section className="card emergency-runway-card" aria-labelledby="runway-title">
      <div className="card-header">
        <div>
          <p className="eyebrow">Financial resilience</p>
          <h2 id="runway-title">Emergency runway & burn rate</h2>
        </div>
        <div className="runway-header-badge">
          <span>{includesFixedDeposits ? 'Available cushion (cash + FD)' : 'Liquid cash cushion'}</span>
          <strong>{formatCurrency(display.liquidCash)}</strong>
        </div>
      </div>

      {/* Main Gauge / Runway Banner — click to adjust custom buffer & job-loss daily expense */}
      <button
        type="button"
        className={`runway-hero-banner status-${status}`}
        aria-haspopup="dialog"
        aria-label="Adjust buffer period and job-loss daily expenses"
        onClick={openSurvivalEditor}
      >
        <div className="runway-hero-content">
          <div className="runway-badge-row">
            <span className={`runway-status-pill pill-${status}`}>{statusLabel}</span>
            {isSurvivalMode ? (
              <span className="runway-mode-pill">Job-loss survival · {formatCurrency(dailyBurnRate)}/day</span>
            ) : display.totalMonthlyBurnRate > 0 ? (
              <span className="runway-years-pill">~{formatCurrency(dailyBurnRate)}/day</span>
            ) : null}
            {runwayMonths < 900 ? (
              <span className="runway-years-pill">≈ {runwayDays.toLocaleString()} days ({runwayYears.toFixed(1)} {runwayYears === 1 ? 'year' : 'years'})</span>
            ) : null}
          </div>
          <div className="runway-big-number">
            <strong>{runwayMonths >= 999 ? '∞' : runwayMonths.toFixed(1)}</strong>
            <span>Months of Freedom</span>
          </div>
          <p className="runway-hero-description">
            {isSurvivalMode
              ? `Survival estimate: ${formatCurrency(dailyBurnRate)}/day (${formatCurrency(display.totalMonthlyBurnRate)}/mo) across ${includesFixedDeposits ? 'liquid cash + FDs' : 'liquid cash'}.`
              : statusDescription}
          </p>
          <span className="runway-hero-action-hint">
            {isSurvivalMode ? 'Edit job-loss daily spend & custom buffer →' : 'Estimate job-loss daily spend & custom buffer →'}
          </span>
        </div>

        <div className="runway-target-comparison">
          <div className="target-cell">
            <span>Target ({runway.targetRunwayMonths} {runway.targetRunwayMonths === 1 ? 'month' : 'months'})</span>
            <strong>{formatCurrency(targetAmount)}</strong>
          </div>
          <div className="target-cell">
            <span>{surplusOrShortfall >= 0 ? 'Buffer Surplus' : 'Funding Shortfall'}</span>
            <strong className={surplusOrShortfall >= 0 ? 'positive-value' : 'warning-value'}>
              {surplusOrShortfall >= 0 ? `+${formatCurrency(surplusOrShortfall)}` : formatCurrency(surplusOrShortfall)}
            </strong>
          </div>
        </div>
      </button>

      <section className="runway-budget" aria-labelledby="runway-budget-title">
      <div className="ui-section-header"><div><h3 id="runway-budget-title">Monthly budget</h3><p className="ui-description">Planning assumptions shared with your forecasts.</p></div><button type="button" className="ui-button ui-secondary" data-finance-add="budget" onClick={()=>{setDraftRunway({...runway});setDraftIncome(monthlyIncome);setError('');setEditing(true);}}>Edit budget</button></div>
      <dl className="finance-budget-summary"><div><dt>Take-home income</dt><dd>{formatCurrency(monthlyIncome)} / month</dd></div><div><dt>Base living expenses</dt><dd>{formatCurrency(runway.monthlyBaseExpenses)} / month</dd></div><div><dt>Household contribution (家用)</dt><dd>{formatCurrency(runway.monthlyHouseholdContribution ?? 0)} / month</dd></div><div><dt>Monthly investment (定投)</dt><dd>{formatCurrency(getMonthlyInvestment(runway))} / month</dd></div><div><dt>Subscriptions</dt><dd>{runway.includeSubscriptions?'Included':'Excluded'} · {formatCurrency(monthlySubscriptions)} / month</dd></div><div><dt>Total monthly spending</dt><dd>{formatCurrency(calculation.totalMonthlyBurnRate)} / month</dd></div><div><dt>Planned monthly cash outflow</dt><dd>{formatCurrency(calculation.totalMonthlyBurnRate+getMonthlyInvestment(runway))} / month</dd></div><div><dt>Emergency buffer target</dt><dd>{runway.targetRunwayMonths} months</dd></div></dl>
      </section>
      <AppDrawer open={editing} title="Edit budget" onClose={()=>setEditing(false)} onSubmit={saveBudget} busy={busy} className="finance-page" footer={<DrawerActions onCancel={()=>setEditing(false)} busy={busy} label="Save budget"/>}>

      <div className="runway-inputs-grid">
        <NumberInput id="finance-monthly-income" label="Monthly take-home income" value={draftIncome} onChange={setDraftIncome} prefix="RM" step={0.01} hint="Shared with Goals, the purchase planner and Lists. Enter your income after deductions." />
        <NumberInput
          id="runway-base-expenses"
          label="Base Monthly Living Expenses"
          value={draftRunway.monthlyBaseExpenses}
          onChange={(monthlyBaseExpenses) => setDraftRunway((current) => ({ ...current, monthlyBaseExpenses }))}
          prefix="RM"
          step={0.01}
          hint="Your living costs, excluding the separate household contribution and subscriptions below."
        />
        <NumberInput id="runway-household-contribution" label="Monthly household contribution (家用)" value={draftRunway.monthlyHouseholdContribution ?? 0} onChange={monthlyHouseholdContribution=>setDraftRunway(current=>({...current,monthlyHouseholdContribution}))} prefix="RM" step={0.01} hint="Added to base expenses each month. Enter RM0 if already included above." />
        <NumberInput id="runway-monthly-investment" label="Monthly investment (定投)" value={getMonthlyInvestment(draftRunway)} onChange={monthlyInvestment=>setDraftRunway(current=>({...current,monthlyInvestment}))} prefix="RM" step={0.01} hint="Planned monthly investing. Reduces forecast cash; excluded from living expenses and emergency targets. No automatic buy, account deduction or investment returns." />
        {recordedInvestmentCapital!==undefined&&<label className="investment-capital-checkpoint">Capital recorded through<input type="month" required max={monthKey(new Date())} value={draftRunway.investmentCapitalAsOfMonth??monthKey(new Date())} onChange={event=>setDraftRunway(current=>({...current,investmentCapitalAsOfMonth:event.target.value}))}/><span className="input-hint">Tagged stock principal: {formatCurrency(recordedInvestmentCapital)}. Already includes contributions through this month for every tagged stock. Only later months add the single monthly budget amount. Update this checkpoint and the recorded principal together when recording new actual contributions.</span></label>}
        <p className="ui-description">Planned monthly cash outflow: <strong>{formatCurrency(getMonthlyLivingExpenses(draftRunway)+(draftRunway.includeSubscriptions?monthlySubscriptions:0)+calculation.commitmentExpenses+getMonthlyInvestment(draftRunway))} / month</strong></p>

        <div className="runway-subscription-toggle-group">
          <label className="toggle-checkbox-label">
            <input
              type="checkbox"
              checked={draftRunway.includeSubscriptions}
              onChange={(e) => setDraftRunway((current) => ({ ...current, includeSubscriptions: e.target.checked }))}
            />
            <span>Include active subscriptions & bills (+{formatCurrency(monthlySubscriptions)}/mo)</span>
          </label>
          <p className="toggle-hint">
            Total monthly burn rate: <strong>{formatCurrency(getMonthlyLivingExpenses(draftRunway) + (draftRunway.includeSubscriptions ? monthlySubscriptions : 0) + calculation.commitmentExpenses)} / month</strong>
            {calculation.commitmentExpenses > 0 && <><br />Includes {formatCurrency(calculation.commitmentExpenses)}/month from your tracked installment. This is a current burn-rate estimate; the commitment ends on its scheduled payoff date.</>}
          </p>
        </div>

        <div className="input-group">
          <span className="input-label" id="runway-target-label">Target Emergency Buffer</span>
          <div className="preset-selector-row" role="group" aria-labelledby="runway-target-label">
            {[3, 6, 9, 12].map((months) => (
              <button
                key={months}
                type="button"
                aria-pressed={draftRunway.targetRunwayMonths === months}
                className={draftRunway.targetRunwayMonths === months ? 'preset-chip preset-chip-active' : 'preset-chip'}
                onClick={() => setDraftRunway((current) => ({ ...current, targetRunwayMonths: months }))}
              >
                {months} Months
              </button>
            ))}
          </div>
          <span className="input-hint">Standard recommendation is 3 to 6 months of living expenses.</span>
        </div>
      </div>{error&&<p role="alert">{error}</p>}</AppDrawer>
      <AppDrawer
        open={survivalEditing}
        title="Survival & buffer estimator"
        onClose={() => setSurvivalEditing(false)}
        onSubmit={saveSurvival}
        busy={survivalBusy}
        className="finance-page"
        footer={<DrawerActions onCancel={() => setSurvivalEditing(false)} busy={survivalBusy} label="Save estimate" />}
      >
        <div className="runway-inputs-grid">
          <div className={`survival-preview-card status-${survivalPreview.status}`}>
            <div className="survival-preview-top">
              <span className={`runway-status-pill pill-${survivalPreview.status}`}>
                {survivalPreview.isSurvivalMode ? 'Job-loss survival' : 'Normal budget'}
              </span>
              <span className="survival-preview-days">
                {survivalPreview.runwayMonths >= 999 ? 'No burn rate' : `≈ ${survivalPreview.runwayDays.toLocaleString()} days`}
              </span>
            </div>
            <div className="survival-preview-main">
              <strong>{survivalPreview.runwayMonths >= 999 ? '∞' : survivalPreview.runwayMonths.toFixed(1)}</strong>
              <span>months of freedom</span>
            </div>
            <dl className="survival-preview-metrics">
              <div>
                <dt>Estimated burn</dt>
                <dd>{formatCurrency(survivalPreview.dailyBurnRate)}/day · {formatCurrency(survivalPreview.totalMonthlyBurnRate)}/mo</dd>
              </div>
              <div>
                <dt>Target ({draftSurvival.targetRunwayMonths} {draftSurvival.targetRunwayMonths === 1 ? 'month' : 'months'})</dt>
                <dd>{formatCurrency(survivalPreview.targetAmount)}</dd>
              </div>
            </dl>
          </div>

          <div className="input-group">
            <span className="input-label" id="survival-mode-label">Calculation basis</span>
            <div className="timeline-segmented survival-mode-segmented" role="group" aria-labelledby="survival-mode-label">
              <button
                type="button"
                aria-pressed={Boolean(draftSurvival.useSurvivalMode)}
                onClick={() => setDraftSurvival(current => ({ ...current, useSurvivalMode: true }))}
              >
                Job-loss survival
              </button>
              <button
                type="button"
                aria-pressed={!draftSurvival.useSurvivalMode}
                onClick={() => setDraftSurvival(current => ({ ...current, useSurvivalMode: false }))}
              >
                Normal budget
              </button>
            </div>
          </div>

          <div className="input-group">
            <span className="input-label" id="survival-buffer-label">Emergency buffer target</span>
            <div className="preset-selector-row survival-preset-row" role="group" aria-labelledby="survival-buffer-label">
              {[3, 6, 9, 12, 18, 24].map((months) => (
                <button
                  key={months}
                  type="button"
                  aria-pressed={draftSurvival.targetRunwayMonths === months}
                  className={draftSurvival.targetRunwayMonths === months ? 'preset-chip preset-chip-active' : 'preset-chip'}
                  onClick={() => setDraftSurvival(current => ({ ...current, targetRunwayMonths: months }))}
                >
                  {months} mo
                </button>
              ))}
            </div>
            <NumberInput
              id="runway-custom-buffer-months"
              label="Custom buffer period"
              value={draftSurvival.targetRunwayMonths}
              onChange={(targetRunwayMonths) => setDraftSurvival(current => ({
                ...current,
                targetRunwayMonths: Math.max(1, Math.min(120, Math.round(targetRunwayMonths))),
              }))}
              suffix="months"
              step={1}
              min={1}
              integer
              hint="Any custom duration from 1 to 120 months."
            />
          </div>

          <NumberInput
            id="runway-survival-daily"
            label="Job-loss daily living expense"
            value={draftSurvival.survivalDailyExpense ?? 0}
            onChange={(survivalDailyExpense) => setDraftSurvival(current => ({
              ...current,
              survivalDailyExpense,
              useSurvivalMode: true,
            }))}
            prefix="RM"
            suffix="/ day"
            step={0.01}
            min={0}
            hint={`≈ ${formatCurrency((draftSurvival.survivalDailyExpense ?? 0) * 30)} / month (30-day basis), before fixed obligations below.`}
          />

          <div className="runway-subscription-toggle-group">
            {getHouseholdExpenses(runway) > 0 && (
              <label className="toggle-checkbox-label">
                <input
                  type="checkbox"
                  checked={draftSurvival.survivalIncludeHousehold !== false}
                  onChange={(e) => setDraftSurvival(current => ({
                    ...current,
                    survivalIncludeHousehold: e.target.checked,
                    useSurvivalMode: true,
                  }))}
                />
                <span>Include household contribution (+{formatCurrency(getHouseholdExpenses(runway))}/mo)</span>
              </label>
            )}
            <label className="toggle-checkbox-label">
              <input
                type="checkbox"
                checked={draftSurvival.survivalIncludeSubscriptions !== false}
                onChange={(e) => setDraftSurvival(current => ({
                  ...current,
                  survivalIncludeSubscriptions: e.target.checked,
                  useSurvivalMode: true,
                }))}
              />
              <span>Include active subscriptions &amp; bills (+{formatCurrency(monthlySubscriptions)}/mo)</span>
            </label>
            {fixedDepositCash > 0 && (
              <label className="toggle-checkbox-label">
                <input
                  type="checkbox"
                  checked={Boolean(draftSurvival.survivalIncludeFd)}
                  onChange={(e) => setDraftSurvival(current => ({
                    ...current,
                    survivalIncludeFd: e.target.checked,
                    useSurvivalMode: true,
                  }))}
                />
                <span>Include Fixed Deposits in cash pool (+{formatCurrency(fixedDepositCash)})</span>
              </label>
            )}
            {calculation.commitmentExpenses > 0 && (
              <p className="toggle-hint">Includes {formatCurrency(calculation.commitmentExpenses)}/month from your tracked installment.</p>
            )}
          </div>
        </div>
        {survivalError && <p role="alert">{survivalError}</p>}
      </AppDrawer>
    </section>
  );
}
