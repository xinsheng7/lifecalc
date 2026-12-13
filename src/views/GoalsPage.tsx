import { getMonthlyLivingExpenses } from '@/src/utils/runwayCalculator';
import { listCommitmentGoalPayments } from '@/src/utils/goalInstallments';
import { unpaidTrackedPayment } from '@/src/utils/financeWorkflows';
import { useMemo } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { TextInput } from '@/src/components/common/TextInput';
import { GoalForecast, formatGoalDate } from '@/src/components/goals/GoalForecast';
import { EMPTY_LISTS, LISTS_KEY, normalizeLists } from '@/src/state/lists';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE, DEFAULT_TRAVEL_STATE,
  normalizeFinanceState, normalizeGoalsState, normalizeTravelState,
} from '@/src/state/defaults';
import {
  createTravelScenarioCollection,
  normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import type { GoalType, GoalsState } from '@/src/types/goals';
import { calculateGoalPlan } from '@/src/utils/goalCalculator';
import { formatCurrency } from '@/src/utils/formatters';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals, startedActiveSubscriptions } from '@/src/utils/subscriptionCalculator';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import { calculatePortfolioBalance, calculatePurchaseCommitment, getLiquidHoldings, getTrackedCommitment } from '@/src/utils/yieldCalculator';

const GOAL_TYPES: Array<{ id: GoalType; label: string; hint: string }> = [
  { id: 'travel', label: 'Vacation', hint: 'Use your active Travel budget' },
  { id: 'purchase', label: 'Purchase', hint: 'Use your Finance purchase' },
  { id: 'emergency', label: 'Emergency fund', hint: 'Use your runway target' },
  { id: 'custom', label: 'Custom', hint: 'Plan any target amount' },
];

function dateAfterMonths(months: number): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() + Math.max(1, months), 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(now.getDate(), lastDay));
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
}

export function GoalsPage() {
  const [goals, setGoals] = useLocalStorage<GoalsState>('lifecalc.goals', DEFAULT_GOALS_STATE, normalizeGoalsState);
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const [listItems] = useLocalStorage(LISTS_KEY, EMPTY_LISTS, normalizeLists);
  const [legacyTravel] = useLocalStorage('lifecalc.travel', DEFAULT_TRAVEL_STATE, normalizeTravelState);
  const initialTravelScenarios = useMemo(() => createTravelScenarioCollection(legacyTravel), [legacyTravel]);
  const [travelScenarios] = useLocalStorage('lifecalc.travelScenarios', initialTravelScenarios, normalizeTravelScenarioCollection);
  const travel = travelScenarios.items.find(item => item.id === travelScenarios.activeId)?.state ?? legacyTravel;

  // One local calendar date for the planner and Finance's scheduled commitments.
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const today = new Date(`${todayIso}T00:00:00Z`);
  const subscriptions = calculateSubscriptionTotals(finance.subscriptions);
  const activeSubscriptionItems = startedActiveSubscriptions(finance.subscriptions);
  const excludedSubscriptions = goals.excludedSubscriptionIds ?? [];
  const excludedCommitments = goals.excludedCommitmentIds ?? [];
  const selectedSubscriptions = calculateSubscriptionTotals(finance.subscriptions.filter(item => !excludedSubscriptions.includes(item.id)));
  const liquidCash = calculatePortfolioBalance(getLiquidHoldings(finance.holdings));
  const trackedCommitment = getTrackedCommitment(finance.purchase, now);
  const runway = calculateEmergencyRunway(liquidCash, finance.runway, subscriptions.monthlyTotal, trackedCommitment.monthlyPayment);
  const trip = calculateTripBudget(travel.budget);
  const overrides = goals.cashflowOverrides ?? {};
  const listCommitments = listItems.filter(item => item.kind === 'commitment' && !item.done && item.startMonth && item.months).map(item => {
    const [year, month] = item.startMonth!.split('-').map(Number);
    const end = new Date(Date.UTC(year, month - 1 + item.months! - 1, 1));
    return { id: item.id, name: item.name, monthlyPayment: item.price ?? 0, startMonth: item.startMonth!, endMonth: `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}` };
  });
  const selectedItems = [...listItems.filter(item => !excludedCommitments.includes(`list:${item.id}`)).flatMap(listCommitmentGoalPayments), ...(goals.installmentItems ?? []).filter(item => !excludedCommitments.includes(`scheduled:${item.id}`))];
  const baseKey = overrides.installment === undefined ? 'finance' : 'manual';
  const includeBase = !excludedCommitments.includes(baseKey);
  const installmentDueAmounts = Object.fromEntries(calculatePurchaseCommitment(finance.purchase,0,0,0,0,now).payoffSchedule.map(point=>[point.dueDate,includeBase ? unpaidTrackedPayment(finance,point.dueDate,point.payment) : 0]));
  const costs = {
    monthlySubscriptions: overrides.subscriptions ?? selectedSubscriptions.monthlyTotal, routeAMonthlyCost: 0, routeBMonthlyCost: 0,
    monthlyInstallment: includeBase ? (overrides.installment ?? trackedCommitment.monthlyPayment) : 0, installmentMonths: overrides.installment === undefined ? trackedCommitment.remainingMonths : (overrides.installmentMonths ?? 12),
    installmentDueAmounts: overrides.installment === undefined ? installmentDueAmounts : undefined,
    installmentDueDates: overrides.installment !== undefined ? undefined : trackedCommitment.remainingMonths > 0
      ? calculatePurchaseCommitment(finance.purchase, 0, 0, 0, 0, now).payoffSchedule.filter(point => point.dueDate >= todayIso).map(point => point.dueDate)
      : [],
  };
  const effectiveGoals = { ...goals, installmentItems: selectedItems, startingAmount: goals.syncFinanceSavings ? liquidCash : goals.startingAmount, essentialExpenses: goals.syncFinanceExpenses ? getMonthlyLivingExpenses(finance.runway) : goals.essentialExpenses };
  const plan = calculateGoalPlan(effectiveGoals, costs, today);
  const withoutSubscriptions = calculateGoalPlan({ ...effectiveGoals, includeSubscriptions: false }, costs, today);
  const withoutInstallments = calculateGoalPlan({ ...effectiveGoals, includeInstallments: false }, costs, today);
  const goalName = goals.goalType === 'travel' ? travel.budget.destinationName || 'Vacation'
    : goals.goalType === 'purchase' ? finance.purchase.name || 'Purchase'
      : goals.goalType === 'emergency' ? 'Emergency fund' : goals.customName.trim() || 'Custom goal';
  const linkedTarget = goals.goalType === 'travel' ? trip.totalTripCostMyr
    : goals.goalType === 'purchase' ? finance.purchase.price
      : goals.goalType === 'emergency' ? runway.targetAmount : null;
  const linkedModule = goals.goalType === 'travel' ? 'Travel budget' : goals.goalType === 'purchase' ? 'Finance purchase' : 'Finance runway';
  const fullyFunded = goals.targetAmount > 0 && effectiveGoals.startingAmount >= goals.targetAmount;
  const remaining = Math.max(0, goals.targetAmount - effectiveGoals.startingAmount);
  const excess = Math.max(0, effectiveGoals.startingAmount - goals.targetAmount);
  const progress = goals.targetAmount > 0 ? Math.min(100, effectiveGoals.startingAmount / goals.targetAmount * 100) : 0;
  const hasTargetDate = goals.targetDate !== '';
  const datePassed = hasTargetDate && goals.targetDate < todayIso;
  const exceedsCapacity = goals.plannedMonthlyContribution > plan.affordableContributionThisMonth + 0.005;
  const cashDeficit = plan.availableThisMonth < -0.005;
  const status = goals.targetAmount <= 0 ? 'Set a target' : fullyFunded ? (goals.syncFinanceSavings ? 'Cash covers target' : 'Fully funded') : !hasTargetDate ? 'No target date' : plan.isOnTrack ? 'On track' : datePassed ? 'Target date passed' : 'Below target at date';
  const updateGoals = (update: Partial<GoalsState>) => setGoals(current => ({ ...current, ...update }));
  const setOverride = (key: 'subscriptions' | 'installment' | 'installmentMonths', value: number) => setGoals(current => ({ ...current, ...(key === 'subscriptions' ? { includeSubscriptions: true } : key === 'installment' ? { includeInstallments: true } : {}), cashflowOverrides: { ...current.cashflowOverrides, [key]: value } }));
  const clearOverride = (key: 'subscriptions' | 'installment') => setGoals(current => { const next = { ...current.cashflowOverrides }; delete next[key]; if (key === 'installment') delete next.installmentMonths; return { ...current, cashflowOverrides: next }; });
  const selectCost = (field: 'excludedSubscriptionIds' | 'excludedCommitmentIds', id: string, selected: boolean) => setGoals(current => ({ ...current, [field]: selected ? (current[field] ?? []).filter(item => item !== id) : [...new Set([...(current[field] ?? []), id])] }));
  const selectGoalType = (goalType: GoalType) => {
    if (goalType === 'travel') updateGoals({ goalType, customName: travel.budget.destinationName || 'Vacation', targetAmount: trip.totalTripCostMyr, ...(hasTargetDate ? { targetDate: dateAfterMonths(travel.budget.monthsUntilTrip) } : {}) });
    else if (goalType === 'purchase') updateGoals({ goalType, customName: finance.purchase.name || 'Purchase', targetAmount: finance.purchase.price });
    else if (goalType === 'emergency') updateGoals({ goalType, customName: 'Emergency fund', targetAmount: runway.targetAmount });
    else updateGoals({ goalType });
  };
  const goalExplanation = goals.targetAmount <= 0 ? 'Enter a target amount to begin planning.'
    : fullyFunded ? (goals.syncFinanceSavings ? 'Your Finance liquid cash covers this goal, if you choose to use it.' : 'Your allocated savings cover this goal. You can fund it today.')
      : !hasTargetDate ? (plan.completionDate ? `At your current savings pace, projected to reach your target on ${formatGoalDate(plan.completionDate)}.` : 'No target date set. Review your savings plan to estimate when you can reach this goal.')
      : datePassed ? 'The selected date has passed. The forecast below shows a new plan starting today.'
        : plan.isOnTrack ? `Projected to reach your target on ${formatGoalDate(plan.completionDate!)}.`
          : plan.completionDate ? `Projected to reach your target on ${formatGoalDate(plan.completionDate)}, after the selected date.`
            : 'The current savings plan does not reach this target. Review your capacity or planned savings.';
  const goalInsights = [
    hasTargetDate && !fullyFunded && !plan.isOnTrack && goals.includeSubscriptions && withoutSubscriptions.isOnTrack ? 'Excluding subscriptions would make this target achievable by its date. Only exclude costs you will actually stop paying.' : null,
    hasTargetDate && !fullyFunded && !plan.isOnTrack && goals.includeInstallments && withoutInstallments.isOnTrack ? 'Installment payments affect this target. The forecast releases capacity after the final scheduled payment.' : null,
  ].filter(Boolean);

  return (
    <div className="page-shell goals-page">
      <PageHeader eyebrow="Goals / Goal planner" title={goalName} description="A clear target. A realistic monthly plan." accent="green" />

      <section className="goal-outcome-card" aria-labelledby="goal-outcome-title">
        <div className="goal-outcome-top"><div><h2 id="goal-outcome-title">{fullyFunded ? (goals.syncFinanceSavings ? 'Cash could cover this goal' : 'Fully funded today') : status}</h2><p>{goalExplanation}</p></div>
          <div className="goal-progress-summary"><strong>{progress.toFixed(0)}%</strong><span>{goals.syncFinanceSavings ? 'covered by liquid cash' : 'allocated toward target'}</span></div></div>
        <div className="goal-funding-progress" role="progressbar" aria-label={goals.syncFinanceSavings ? "Goal covered by available cash" : "Goal funded today"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={`${progress.toFixed(0)}% ${goals.syncFinanceSavings ? 'covered by available cash, not allocated' : 'funded'}${excess > 0 ? `, ${formatCurrency(excess)} excess ${goals.syncFinanceSavings ? 'liquid cash' : 'allocated savings'}` : ''}`}><span style={{ width: `${progress}%` }} /></div>
        <dl className="goal-outcome-metrics">
          <div><dt>Target</dt><dd>{formatCurrency(goals.targetAmount)}</dd></div>
          <div><dt>{goals.syncFinanceSavings ? 'Available liquid cash' : 'Already saved'}</dt><dd>{formatCurrency(effectiveGoals.startingAmount)}</dd><small>{goals.syncFinanceSavings ? 'Finance liquid cash · not reserved' : 'Allocated to this goal'}</small></div>
          <div><dt>{goals.syncFinanceSavings ? 'Additional cash needed' : 'Remaining to fund'}</dt><dd>{formatCurrency(remaining)}</dd>{excess > 0 && <small>{formatCurrency(excess)} excess {goals.syncFinanceSavings ? 'liquid cash' : 'allocated'}</small>}</div>
          {hasTargetDate ? <div><dt>{datePassed ? 'Balance today' : 'Projected at date'}</dt><dd>{formatCurrency(plan.projectedAtTarget)}</dd><small>{datePassed ? 'Future deposits excluded' : formatGoalDate(goals.targetDate)}</small></div> : <div><dt>Estimated completion</dt><dd>{plan.completionDate ? formatGoalDate(plan.completionDate) : 'Not yet projected'}</dd><small>Based on your savings plan</small></div>}
        </dl>
        <p className="goal-outcome-footnote">{!hasTargetDate ? 'No deadline set; completion is an estimate based on your current plan.' : datePassed ? 'The previous target date is excluded from future projections.' : `${plan.surplusOrShortfall >= 0 ? 'Projected surplus above target' : 'Projected shortfall at target'}: ${formatCurrency(Math.abs(plan.surplusOrShortfall))}.`}{fullyFunded ? (goals.syncFinanceSavings ? ' Cash is not allocated to this goal; future deposits are illustrative.' : ' Future savings are additional to your funded goal.') : ''}</p>
      </section>

      <div className="goals-layout">
        <section className="goal-form-card" aria-labelledby="goal-form-title">
          <div className="goal-card-heading"><h2 id="goal-form-title">Your plan</h2><button type="button" onClick={() => { if (window.confirm("Reset this goal’s target, date and savings settings? Monthly income and individual installment records will be kept.")) void setGoals(current => ({ ...DEFAULT_GOALS_STATE, monthlyIncome: current.monthlyIncome, installmentItems: current.installmentItems })); }}>Reset plan</button></div><p className="goal-note">Open a section to adjust your plan. Valid changes save immediately and update the forecast.</p>
          <details className="goal-plan-section"><summary><span><strong>Goal details</strong><small>{formatCurrency(goals.targetAmount)} · {hasTargetDate ? formatGoalDate(goals.targetDate) : "No deadline"}</small></span><span className="goal-edit-label">Edit</span></summary><fieldset className="goal-fieldset"><legend>Goal Details</legend>
            <div className="goal-type-grid" role="group" aria-label="Goal type">
              {GOAL_TYPES.map(type => <button key={type.id} type="button" aria-pressed={goals.goalType === type.id} className={goals.goalType === type.id ? 'goal-type-button goal-type-active' : 'goal-type-button'} onClick={() => selectGoalType(type.id)}><strong>{type.label}</strong><small>{type.hint}</small></button>)}
            </div>
            <div className="goal-fields-grid">
              {goals.goalType === 'custom' && <TextInput id="goal-name" label="Goal name" value={goals.customName} onChange={customName => updateGoals({ customName })} className="goal-field-wide" />}
              <NumberInput id="goal-target" label="Target amount" value={goals.targetAmount} onChange={targetAmount => updateGoals({ targetAmount })} prefix="RM" step={100} />
              <label className="input-group" htmlFor="goal-target-date"><span className="input-label" id="goal-date-label">Target date</span><span className="input-control"><input id="goal-target-date" type="date" value={goals.targetDate} onChange={event => updateGoals({ targetDate: event.currentTarget.value })} aria-labelledby="goal-date-label" aria-describedby="goal-date-hint" /></span><span className="input-hint" id="goal-date-hint">{hasTargetDate ? formatGoalDate(goals.targetDate) : 'No deadline set. Choose a date whenever you know it.'}</span></label>
            </div>
            {hasTargetDate && <button className="goal-inline-action" type="button" onClick={() => updateGoals({ targetDate: '' })}>I don't know the target date</button>}
            {linkedTarget !== null && <div className="goal-source-note"><p><strong>{Math.abs(goals.targetAmount - linkedTarget) < .005 ? `Matches ${linkedModule}` : 'Manual target override'}</strong> · {linkedModule}: {formatCurrency(linkedTarget)}. Copied values are refreshed manually.</p><button type="button" className="goal-inline-action" onClick={() => updateGoals({ targetAmount: linkedTarget })}>Use {linkedModule} amount</button></div>}
            {goals.syncFinanceSavings ? <div className="input-group"><span className="input-label">Available liquid cash</span><strong>{formatCurrency(liquidCash)}</strong><span className="input-hint">Following Finance liquid cash. This money is not reserved for this goal.</span></div> : <NumberInput id="goal-starting" label="Already saved" value={goals.startingAmount} onChange={startingAmount => updateGoals({ startingAmount })} prefix="RM" step={100} hint="Enter only the savings allocated to this goal. Copying liquid cash replaces this amount; it does not reserve funds in Finance." />}
            <div className="goal-commitment-toggles"><label><input type="checkbox" checked={goals.syncFinanceSavings === true} onChange={event => updateGoals({ syncFinanceSavings: event.currentTarget.checked })} /><span><strong>Follow Finance liquid cash</strong><small>Update this goal automatically as liquid balances change. Your separate goal amount is kept if you turn this off.</small></span></label></div>
            {!goals.syncFinanceSavings && <div className="goal-liquid-reference"><span>Finance liquid cash: <strong>{formatCurrency(liquidCash)}</strong></span><button className="goal-inline-action" type="button" onClick={() => updateGoals({ startingAmount: liquidCash })}>Copy liquid balance</button></div>}
          </fieldset></details>

          <details className="goal-plan-section"><summary><span><strong>Financial capacity</strong><small>{formatCurrency(plan.availableThisMonth)}/month available</small></span><span className="goal-edit-label">Edit</span></summary><fieldset className="goal-fieldset"><legend>Financial Capacity</legend>
            <div className="goal-fields-grid">
              <NumberInput id="goal-income" label="Monthly take-home income" value={goals.monthlyIncome} onChange={monthlyIncome => updateGoals({ monthlyIncome })} prefix="RM" step={100} hint="Shared with Finance and Lists." />
              {goals.syncFinanceExpenses ? <div className="input-group"><span className="input-label">Essential monthly expenses</span><strong>{formatCurrency(getMonthlyLivingExpenses(finance.runway))}</strong><span className="input-hint">Following Finance runway expenses.</span></div> : <NumberInput id="goal-essentials" label="Essential monthly expenses" value={goals.essentialExpenses} onChange={essentialExpenses => updateGoals({ essentialExpenses })} prefix="RM" step={100} />}
            </div>
            <div className="goal-commitment-toggles"><label><input type="checkbox" checked={goals.syncFinanceExpenses === true} onChange={event => updateGoals({ syncFinanceExpenses: event.currentTarget.checked })} /><span><strong>Follow Finance runway expenses</strong><small>Automatically use Finance's living costs and household contribution. Your separate Goals amount is kept if you turn this off.</small></span></label></div>
            {!goals.syncFinanceExpenses && <button className="goal-inline-action" type="button" onClick={() => updateGoals({ essentialExpenses: getMonthlyLivingExpenses(finance.runway) })}>Use Finance runway expenses</button>}
            <p className="goal-note">Essentials should exclude the subscriptions and installments added separately below.</p>
            <div className="goal-commitment-toggles">
              <label><input type="checkbox" checked={goals.includeSubscriptions} onChange={event => updateGoals({ includeSubscriptions: event.currentTarget.checked })} /><span><strong>Include subscriptions</strong><small>{formatCurrency(costs.monthlySubscriptions)}/month{overrides.subscriptions !== undefined ? ' · Goals override' : ''}</small></span></label>
              <label><input type="checkbox" checked={goals.includeInstallments} onChange={event => updateGoals({ includeInstallments: event.currentTarget.checked })} /><span><strong>Include installments</strong><small>{formatCurrency(plan.monthlyInstallment)} in the first period · {(goals.installmentItems ?? []).length} individual items</small></span></label>
            </div>
            <details className="goal-cost-selection"><summary>Choose subscriptions and commitments</summary>
              <p className="goal-note">Choose what this goal includes. Manage the underlying records in <a href="/finance/lists">Finance → Lists</a>. Annual subscriptions use their monthly equivalent. Entries are counted separately, so exclude duplicates of the same payment.</p>
              <fieldset><legend>Subscriptions</legend>{overrides.subscriptions !== undefined && <p className="goal-note">A manual subscription total is in use. <button type="button" className="goal-inline-action" onClick={() => void clearOverride('subscriptions')}>Use individual subscriptions</button></p>}
                {activeSubscriptionItems.map(item => <label key={item.id}><input type="checkbox" disabled={overrides.subscriptions !== undefined} checked={!excludedSubscriptions.includes(item.id)} onChange={event => void selectCost('excludedSubscriptionIds', item.id, event.currentTarget.checked)} /><span>{item.name} · {formatCurrency(item.billingCycle === 'annual' ? item.amount / 12 : item.amount)}/month{item.billingCycle === 'annual' ? ' (annual average)' : ''}</span></label>)}
                {!activeSubscriptionItems.length && <p className="goal-note">No active subscriptions.</p>}
              </fieldset>
              <fieldset><legend>Commitments</legend>
                {(trackedCommitment.remainingMonths > 0 || overrides.installment !== undefined) && <label><input type="checkbox" checked={!excludedCommitments.includes(baseKey)} onChange={event => void selectCost('excludedCommitmentIds', baseKey, event.currentTarget.checked)} /><span>{overrides.installment !== undefined ? 'Manual base installment' : `${finance.purchase.name || 'Purchase'} · Finance planner`} · {formatCurrency(costs.monthlyInstallment || (overrides.installment ?? trackedCommitment.monthlyPayment))}/payment</span></label>}
                {listCommitments.map(item => <label key={`list:${item.id}`}><input type="checkbox" checked={!excludedCommitments.includes(`list:${item.id}`)} onChange={event => void selectCost('excludedCommitmentIds', `list:${item.id}`, event.currentTarget.checked)} /><span>{item.name} · {formatCurrency(item.monthlyPayment)}/month · {item.startMonth} – {item.endMonth}</span></label>)}
                {(goals.installmentItems ?? []).map(item => <label key={`scheduled:${item.id}`}><input type="checkbox" checked={!excludedCommitments.includes(`scheduled:${item.id}`)} onChange={event => void selectCost('excludedCommitmentIds', `scheduled:${item.id}`, event.currentTarget.checked)} /><span>{item.name} · {formatCurrency(item.monthlyPayment)}/month · {item.startMonth} – {item.endMonth}</span></label>)}
                {!listCommitments.length && !(goals.installmentItems ?? []).length && trackedCommitment.remainingMonths === 0 && overrides.installment === undefined && <p className="goal-note">No active or scheduled commitments.</p>}
              </fieldset>
            </details>
            <dl className="goal-cashflow-breakdown">
              <div><dt>Income</dt><dd>+{formatCurrency(goals.monthlyIncome)}</dd></div>
              <div><dt>Essentials</dt><dd>−{formatCurrency(effectiveGoals.essentialExpenses)}</dd></div>
              <div><dt>Subscriptions{overrides.subscriptions !== undefined ? ' · Manual' : ''}</dt><dd>−{formatCurrency(plan.monthlySubscriptions)}</dd></div>
              <div><dt>Installments · first period{overrides.installment !== undefined || (goals.installmentItems?.length ?? 0) > 0 ? ' · Includes Goals items' : ''}</dt><dd>−{formatCurrency(plan.monthlyInstallment)}</dd></div>
              <div className={cashDeficit ? 'goal-cashflow-total goal-cashflow-deficit' : 'goal-cashflow-total'}><dt>Net monthly capacity</dt><dd>{formatCurrency(plan.availableThisMonth)}</dd></div>
            </dl>
            <details className="goal-cashflow-editor">
              <summary>Edit cash-flow amounts</summary>
              <p className="goal-note">Changes update this goal immediately. Income is shared with Finance and Lists; other manual amounts apply only to this goal. Net capacity is calculated automatically.</p>
              <div className="goal-fields-grid">
                <NumberInput id="cashflow-income" label="Income per month" value={goals.monthlyIncome} onChange={monthlyIncome => updateGoals({ monthlyIncome })} prefix="RM" step={0.01} />
                <NumberInput id="cashflow-essentials" label="Essentials per month" value={effectiveGoals.essentialExpenses} onChange={essentialExpenses => updateGoals({ essentialExpenses, syncFinanceExpenses: false })} prefix="RM" step={0.01} hint={goals.syncFinanceExpenses ? 'Editing stops following Finance expenses.' : 'Manual Goals amount.'} />
                <NumberInput id="cashflow-subscriptions" label="Subscriptions per month" value={overrides.subscriptions ?? subscriptions.monthlyTotal} onChange={value => void setOverride('subscriptions', value)} prefix="RM" step={0.01} hint={overrides.subscriptions === undefined ? 'From Finance; editing creates a Goals override.' : 'Manual Goals override.'} action={overrides.subscriptions !== undefined ? <button type="button" className="goal-inline-action" onClick={() => void clearOverride('subscriptions')}>Use Finance</button> : undefined} />
                <NumberInput id="cashflow-installment" label="Installments per month" value={overrides.installment ?? trackedCommitment.monthlyPayment} onChange={value => void setOverride('installment', value)} prefix="RM" step={0.01} hint={overrides.installment === undefined ? 'Finance installment, before individual items below; editing creates a Goals override.' : 'Manual base amount starting this period, before individual items below.'} action={overrides.installment !== undefined ? <button type="button" className="goal-inline-action" onClick={() => void clearOverride('installment')}>Use Finance</button> : undefined} />
                {overrides.installment !== undefined && <NumberInput id="cashflow-installment-months" label="Installment periods remaining" value={overrides.installmentMonths ?? 12} onChange={value => void setOverride('installmentMonths', Math.min(600, value))} integer step={1} hint="Number of monthly periods from now, up to 600." />}
              </div>
            </details>
          </fieldset></details>

          <details className="goal-plan-section"><summary><span><strong>Savings strategy</strong><small>{formatCurrency(goals.plannedMonthlyContribution)}/month planned · {formatCurrency(plan.safeContributionThisMonth)} forecast deposit</small></span><span className="goal-edit-label">Edit</span></summary><fieldset className="goal-fieldset"><legend>Savings Strategy</legend>
            <NumberInput id="goal-contribution" label="Planned monthly savings" value={goals.plannedMonthlyContribution} onChange={plannedMonthlyContribution => updateGoals({ plannedMonthlyContribution })} prefix="RM" step={100} />
            <div className="goal-affordable"><div><span>Affordable this period</span><strong>{formatCurrency(plan.affordableContributionThisMonth)}<small>/month</small></strong></div><button className="goal-secondary-button" type="button" onClick={() => updateGoals({ plannedMonthlyContribution: Math.round(plan.affordableContributionThisMonth * 100) / 100 })}>Use affordable amount</button></div>
            <p className="goal-note">Forecast deposit: <strong>{formatCurrency(plan.safeContributionThisMonth)}</strong>. Your planned savings are capped by available capacity in each period.{hasTargetDate && !fullyFunded && remaining > 0 && (plan.monthsUntilTarget > 0 ? ` Average needed by target: ${formatCurrency(plan.requiredMonthlyContribution)}/month.` : ' No monthly deposit falls before the selected date; adjust the date or allocate more today.')}</p>
            <div className={exceedsCapacity || cashDeficit ? 'goal-cashflow-message goal-cashflow-warning' : 'goal-cashflow-message'} role="status"><strong>Cash flow status · {cashDeficit ? 'Monthly deficit' : exceedsCapacity ? 'Above estimated capacity' : 'Plan fits capacity'}</strong><p>{cashDeficit ? `Estimated costs exceed income by ${formatCurrency(Math.abs(plan.availableThisMonth))}/month. Forecast deposits are zero until capacity becomes positive.` : exceedsCapacity ? `Your ${formatCurrency(goals.plannedMonthlyContribution)} plan exceeds the ${formatCurrency(plan.affordableContributionThisMonth)} affordable amount. The forecast uses the lower amount.` : 'Your planned savings fit the estimated monthly cash flow.'}{fullyFunded && (exceedsCapacity || cashDeficit) ? (goals.syncFinanceSavings ? ' This affects future saving; liquid cash currently covers the goal if used for it.' : ' This affects future saving; your goal remains funded by the allocated amount.') : ''}</p></div>
            {goalInsights.map(message => <p className="goal-note" key={message}>{message}</p>)}
          </fieldset></details>
        </section>

        <div className="goal-insights-column">
          <GoalForecast plan={plan} startingAmount={effectiveGoals.startingAmount} targetAmount={goals.targetAmount} targetDate={goals.targetDate} today={todayIso} usesLiquidCash={goals.syncFinanceSavings} />
        </div>
      </div>
    </div>
  );
}
