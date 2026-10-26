import { useMemo } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { TextInput } from '@/src/components/common/TextInput';
import { GoalForecast, formatGoalDate } from '@/src/components/goals/GoalForecast';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE, DEFAULT_TRAVEL_STATE,
  normalizeCommuteState, normalizeFinanceState, normalizeGoalsState, normalizeTravelState,
} from '@/src/state/defaults';
import {
  createCommuteScenarioCollection, createTravelScenarioCollection,
  normalizeCommuteScenarioCollection, normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import type { GoalType, GoalsState } from '@/src/types/goals';
import { calculateRouteCashCost } from '@/src/utils/commuteCalculator';
import { calculateGoalPlan } from '@/src/utils/goalCalculator';
import { formatCurrency } from '@/src/utils/formatters';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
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
function signedCurrency(value: number): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatCurrency(Math.abs(value))}`;
}

export function GoalsPage() {
  const [goals, setGoals] = useLocalStorage<GoalsState>('lifecalc.goals', DEFAULT_GOALS_STATE, normalizeGoalsState);
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const [legacyCommute] = useLocalStorage('lifecalc.commute', DEFAULT_COMMUTE_STATE, normalizeCommuteState);
  const [legacyTravel] = useLocalStorage('lifecalc.travel', DEFAULT_TRAVEL_STATE, normalizeTravelState);
  const initialCommuteScenarios = useMemo(() => createCommuteScenarioCollection(legacyCommute), [legacyCommute]);
  const [commuteScenarios] = useLocalStorage('lifecalc.commuteScenarios', initialCommuteScenarios, normalizeCommuteScenarioCollection);
  const initialTravelScenarios = useMemo(() => createTravelScenarioCollection(legacyTravel), [legacyTravel]);
  const [travelScenarios] = useLocalStorage('lifecalc.travelScenarios', initialTravelScenarios, normalizeTravelScenarioCollection);
  const commute = commuteScenarios.items.find(item => item.id === commuteScenarios.activeId)?.state ?? legacyCommute;
  const travel = travelScenarios.items.find(item => item.id === travelScenarios.activeId)?.state ?? legacyTravel;

  // One local calendar date for the planner and Finance's scheduled commitments.
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const today = new Date(`${todayIso}T00:00:00Z`);
  const subscriptions = calculateSubscriptionTotals(finance.subscriptions);
  const liquidCash = calculatePortfolioBalance(getLiquidHoldings(finance.holdings));
  const trackedCommitment = getTrackedCommitment(finance.purchase, now);
  const runway = calculateEmergencyRunway(liquidCash, finance.runway, subscriptions.monthlyTotal, trackedCommitment.monthlyPayment);
  const trip = calculateTripBudget(travel.budget);
  const tripsPerMonth = commute.settings.officeDaysPerMonth * commute.settings.tripsPerDay;
  const routeAMonthlyCost = calculateRouteCashCost(commute.routeA, commute.settings.fuelPricePerLiter).totalCashCost * tripsPerMonth;
  const routeBMonthlyCost = calculateRouteCashCost(commute.routeB, commute.settings.fuelPricePerLiter).totalCashCost * tripsPerMonth;
  const costs = {
    monthlySubscriptions: subscriptions.monthlyTotal, routeAMonthlyCost, routeBMonthlyCost,
    monthlyInstallment: trackedCommitment.monthlyPayment, installmentMonths: trackedCommitment.remainingMonths,
    installmentDueDates: trackedCommitment.remainingMonths > 0
      ? calculatePurchaseCommitment(finance.purchase, 0, 0, 0, 0, now).payoffSchedule.filter(point => point.dueDate >= todayIso).map(point => point.dueDate)
      : [],
  };
  const plan = calculateGoalPlan(goals, costs, today);
  const alternativeChoice = goals.commuteChoice === 'routeA' ? 'routeB' : 'routeA';
  const alternativePlan = calculateGoalPlan(goals, costs, today, alternativeChoice);
  const withoutSubscriptions = calculateGoalPlan({ ...goals, includeSubscriptions: false }, costs, today);
  const withoutInstallments = calculateGoalPlan({ ...goals, includeInstallments: false }, costs, today);
  const currentRouteName = (goals.commuteChoice === 'routeA' ? commute.routeA.name : commute.routeB.name) || 'Current route';
  const alternativeRouteName = (alternativeChoice === 'routeA' ? commute.routeA.name : commute.routeB.name) || 'Alternative route';
  const routeMonthlyDifference = plan.monthlyCommute - alternativePlan.monthlyCommute;
  const goalName = goals.goalType === 'travel' ? travel.budget.destinationName || 'Vacation'
    : goals.goalType === 'purchase' ? finance.purchase.name || 'Purchase'
      : goals.goalType === 'emergency' ? 'Emergency fund' : goals.customName.trim() || 'Custom goal';
  const linkedTarget = goals.goalType === 'travel' ? trip.totalTripCostMyr
    : goals.goalType === 'purchase' ? finance.purchase.price
      : goals.goalType === 'emergency' ? runway.targetAmount : null;
  const linkedModule = goals.goalType === 'travel' ? 'Travel budget' : goals.goalType === 'purchase' ? 'Finance purchase' : 'Finance runway';
  const fullyFunded = goals.targetAmount > 0 && goals.startingAmount >= goals.targetAmount;
  const remaining = Math.max(0, goals.targetAmount - goals.startingAmount);
  const excess = Math.max(0, goals.startingAmount - goals.targetAmount);
  const progress = goals.targetAmount > 0 ? Math.min(100, goals.startingAmount / goals.targetAmount * 100) : 0;
  const datePassed = goals.targetDate < todayIso;
  const exceedsCapacity = goals.plannedMonthlyContribution > plan.affordableContributionThisMonth + 0.005;
  const cashDeficit = plan.availableThisMonth < -0.005;
  const status = goals.targetAmount <= 0 ? 'Set a target' : fullyFunded ? 'Fully funded' : plan.isOnTrack ? 'On track' : datePassed ? 'Target date passed' : 'Below target at date';
  const updateGoals = (update: Partial<GoalsState>) => setGoals(current => ({ ...current, ...update }));
  const selectGoalType = (goalType: GoalType) => {
    if (goalType === 'travel') updateGoals({ goalType, customName: travel.budget.destinationName || 'Vacation', targetAmount: trip.totalTripCostMyr, targetDate: dateAfterMonths(travel.budget.monthsUntilTrip) });
    else if (goalType === 'purchase') updateGoals({ goalType, customName: finance.purchase.name || 'Purchase', targetAmount: finance.purchase.price });
    else if (goalType === 'emergency') updateGoals({ goalType, customName: 'Emergency fund', targetAmount: runway.targetAmount });
    else updateGoals({ goalType });
  };
  const goalExplanation = goals.targetAmount <= 0 ? 'Enter a target amount to begin planning.'
    : fullyFunded ? 'Your allocated savings cover this goal. You can fund it today.'
      : datePassed ? 'The selected date has passed. The forecast below shows a new plan starting today.'
        : plan.isOnTrack ? `Projected to reach your target on ${formatGoalDate(plan.completionDate!)}.`
          : plan.completionDate ? `Projected to reach your target on ${formatGoalDate(plan.completionDate)}, after the selected date.`
            : 'The current savings plan does not reach this target. Review your capacity or planned savings.';
  const goalInsights = [
    !fullyFunded && !plan.isOnTrack && goals.includeSubscriptions && withoutSubscriptions.isOnTrack ? 'Excluding subscriptions would make this target achievable by its date. Only exclude costs you will actually stop paying.' : null,
    !fullyFunded && !plan.isOnTrack && goals.includeInstallments && withoutInstallments.isOnTrack ? 'Installment payments affect this target. The forecast releases capacity after the final scheduled payment.' : null,
  ].filter(Boolean);

  return (
    <div className="page-shell goals-page">
      <PageHeader eyebrow="Goals / Goal planner" title={goalName} description="A clear target. A realistic monthly plan." accent="green"
        control={<div className="goal-header-summary"><span>Target amount</span><strong>{formatCurrency(goals.targetAmount)}</strong><span className={`goal-badge ${fullyFunded || plan.isOnTrack ? 'goal-badge-success' : ''}`}>{status}</span></div>} />

      <section className="goal-outcome-card" aria-labelledby="goal-outcome-title">
        <div className="goal-outcome-top"><div><p className="eyebrow">Goal status</p><h2 id="goal-outcome-title">{fullyFunded ? 'Fully funded today' : status}</h2><p>{goalExplanation}</p></div>
          <div className="goal-progress-summary"><strong>{progress.toFixed(0)}%</strong><span>allocated toward target</span></div></div>
        <div className="goal-funding-progress" role="progressbar" aria-label="Goal funded today" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-valuetext={`${progress.toFixed(0)}% funded${excess > 0 ? `, ${formatCurrency(excess)} excess allocated savings` : ''}`}><span style={{ width: `${progress}%` }} /></div>
        <dl className="goal-outcome-metrics">
          <div><dt>Target</dt><dd>{formatCurrency(goals.targetAmount)}</dd></div>
          <div><dt>Already saved</dt><dd>{formatCurrency(goals.startingAmount)}</dd><small>Allocated to this goal</small></div>
          <div><dt>Remaining to fund</dt><dd>{formatCurrency(remaining)}</dd>{excess > 0 && <small>{formatCurrency(excess)} excess allocated</small>}</div>
          <div><dt>{datePassed ? 'Balance today' : 'Projected at date'}</dt><dd>{formatCurrency(plan.projectedAtTarget)}</dd><small>{datePassed ? 'Future deposits excluded' : formatGoalDate(goals.targetDate)}</small></div>
        </dl>
        <p className="goal-outcome-footnote">{datePassed ? 'The previous target date is excluded from future projections.' : `${plan.surplusOrShortfall >= 0 ? 'Projected surplus above target' : 'Projected shortfall at target'}: ${formatCurrency(Math.abs(plan.surplusOrShortfall))}.`}{fullyFunded ? ' Future savings are additional to your funded goal.' : ''}</p>
      </section>

      <div className="goals-layout">
        <section className="goal-form-card" aria-labelledby="goal-form-title">
          <div className="goal-card-heading"><div><p className="eyebrow">Plan settings</p><h2 id="goal-form-title">Build the plan</h2></div><button type="button" onClick={() => setGoals(DEFAULT_GOALS_STATE)}>Reset plan</button></div>
          <fieldset className="goal-fieldset"><legend><span>01</span> Goal Details</legend>
            <div className="goal-type-grid" role="group" aria-label="Goal type">
              {GOAL_TYPES.map(type => <button key={type.id} type="button" aria-pressed={goals.goalType === type.id} className={goals.goalType === type.id ? 'goal-type-button goal-type-active' : 'goal-type-button'} onClick={() => selectGoalType(type.id)}><strong>{type.label}</strong><small>{type.hint}</small></button>)}
            </div>
            <div className="goal-fields-grid">
              {goals.goalType === 'custom' && <TextInput id="goal-name" label="Goal name" value={goals.customName} onChange={customName => updateGoals({ customName })} className="goal-field-wide" />}
              <NumberInput id="goal-target" label="Target amount" value={goals.targetAmount} onChange={targetAmount => updateGoals({ targetAmount })} prefix="RM" step={100} />
              <label className="input-group" htmlFor="goal-target-date"><span className="input-label" id="goal-date-label">Target date</span><span className="input-control"><input id="goal-target-date" type="date" required value={goals.targetDate} onChange={event => { if (event.currentTarget.value) updateGoals({ targetDate: event.currentTarget.value }); }} aria-labelledby="goal-date-label" aria-describedby="goal-date-hint" /></span><span className="input-hint" id="goal-date-hint">{formatGoalDate(goals.targetDate)}</span></label>
            </div>
            {linkedTarget !== null && <div className="goal-source-note"><p><strong>{Math.abs(goals.targetAmount - linkedTarget) < .005 ? `Matches ${linkedModule}` : 'Manual target override'}</strong> · {linkedModule}: {formatCurrency(linkedTarget)}. Copied values are refreshed manually.</p><button type="button" className="goal-inline-action" onClick={() => updateGoals({ targetAmount: linkedTarget })}>Use {linkedModule} amount</button></div>}
            <NumberInput id="goal-starting" label="Already saved" value={goals.startingAmount} onChange={startingAmount => updateGoals({ startingAmount })} prefix="RM" step={100} hint="Enter only the savings allocated to this goal. Copying liquid cash replaces this amount; it does not reserve funds in Finance." />
            <div className="goal-liquid-reference"><span>Finance liquid cash: <strong>{formatCurrency(liquidCash)}</strong></span><button className="goal-inline-action" type="button" onClick={() => updateGoals({ startingAmount: liquidCash })}>Copy liquid balance</button></div>
          </fieldset>

          <fieldset className="goal-fieldset"><legend><span>02</span> Financial Capacity</legend>
            <div className="goal-fields-grid">
              <NumberInput id="goal-income" label="Monthly take-home income" value={goals.monthlyIncome} onChange={monthlyIncome => updateGoals({ monthlyIncome })} prefix="RM" step={100} />
              <NumberInput id="goal-essentials" label="Essential monthly expenses" value={goals.essentialExpenses} onChange={essentialExpenses => updateGoals({ essentialExpenses })} prefix="RM" step={100} />
            </div>
            <button className="goal-inline-action" type="button" onClick={() => updateGoals({ essentialExpenses: finance.runway.monthlyBaseExpenses })}>Use Finance runway expenses</button>
            <p className="goal-note">Essentials should exclude the subscriptions, installments and commute costs added separately below.</p>
            <div className="goal-commitment-toggles">
              <label><input type="checkbox" checked={goals.includeSubscriptions} onChange={event => updateGoals({ includeSubscriptions: event.currentTarget.checked })} /><span><strong>Include subscriptions</strong><small>{formatCurrency(subscriptions.monthlyTotal)}/month</small></span></label>
              <label><input type="checkbox" checked={goals.includeInstallments} onChange={event => updateGoals({ includeInstallments: event.currentTarget.checked })} /><span><strong>Include installments</strong><small>{trackedCommitment.monthlyPayment > 0 ? `${formatCurrency(trackedCommitment.monthlyPayment)}/payment · ${trackedCommitment.remainingMonths} remaining` : 'No active installment plan'}</small></span></label>
            </div>
            <dl className="goal-cashflow-breakdown">
              <div><dt>Income</dt><dd>+{formatCurrency(goals.monthlyIncome)}</dd></div>
              <div><dt>Essentials</dt><dd>−{formatCurrency(goals.essentialExpenses)}</dd></div>
              <div><dt>Subscriptions</dt><dd>−{formatCurrency(plan.monthlySubscriptions)}</dd></div>
              <div><dt>Commute · {currentRouteName}</dt><dd>−{formatCurrency(plan.monthlyCommute)}</dd></div>
              <div><dt>Installments · first period</dt><dd>−{formatCurrency(plan.monthlyInstallment)}</dd></div>
              <div className={cashDeficit ? 'goal-cashflow-total goal-cashflow-deficit' : 'goal-cashflow-total'}><dt>Net monthly capacity</dt><dd>{formatCurrency(plan.availableThisMonth)}</dd></div>
            </dl>
          </fieldset>

          <fieldset className="goal-fieldset"><legend><span>03</span> Savings Strategy</legend>
            <NumberInput id="goal-contribution" label="Planned monthly savings" value={goals.plannedMonthlyContribution} onChange={plannedMonthlyContribution => updateGoals({ plannedMonthlyContribution })} prefix="RM" step={100} />
            <div className="goal-affordable"><div><span>Affordable this period</span><strong>{formatCurrency(plan.affordableContributionThisMonth)}<small>/month</small></strong></div><button className="goal-secondary-button" type="button" onClick={() => updateGoals({ plannedMonthlyContribution: Math.round(plan.affordableContributionThisMonth * 100) / 100 })}>Use affordable amount</button></div>
            <p className="goal-note">Forecast deposit: <strong>{formatCurrency(plan.safeContributionThisMonth)}</strong>. Your planned savings are capped by available capacity in each period.{!fullyFunded && remaining > 0 && (plan.monthsUntilTarget > 0 ? ` Average needed by target: ${formatCurrency(plan.requiredMonthlyContribution)}/month.` : ' No monthly deposit falls before the selected date; adjust the date or allocate more today.')}</p>
            <div className={exceedsCapacity || cashDeficit ? 'goal-cashflow-message goal-cashflow-warning' : 'goal-cashflow-message'} role="status"><strong>Cash flow status · {cashDeficit ? 'Monthly deficit' : exceedsCapacity ? 'Above estimated capacity' : 'Plan fits capacity'}</strong><p>{cashDeficit ? `Estimated costs exceed income by ${formatCurrency(Math.abs(plan.availableThisMonth))}/month. Forecast deposits are zero until capacity becomes positive.` : exceedsCapacity ? `Your ${formatCurrency(goals.plannedMonthlyContribution)} plan exceeds the ${formatCurrency(plan.affordableContributionThisMonth)} affordable amount. The forecast uses the lower amount.` : 'Your planned savings fit the estimated monthly cash flow.'}{fullyFunded && (exceedsCapacity || cashDeficit) ? ' This affects future saving; your goal remains funded by the allocated amount.' : ''}</p></div>
            {goalInsights.map(message => <p className="goal-note" key={message}>{message}</p>)}
          </fieldset>
        </section>

        <div className="goal-insights-column">
          <GoalForecast plan={plan} startingAmount={goals.startingAmount} targetAmount={goals.targetAmount} targetDate={goals.targetDate} today={todayIso} />
          <section className="goal-route-card" aria-labelledby="goal-route-title">
            <div className="goal-card-heading"><div><p className="eyebrow">Commute scenario</p><h2 id="goal-route-title">Make room for more</h2></div><span className="goal-badge">From Commute</span></div>
            <p className="goal-note">Compare cash costs using your active Commute scenario.</p>
            <div className="goal-route-options" role="group" aria-label="Commute route for this plan">
              {(['routeA', 'routeB'] as const).map(choice => <button key={choice} type="button" aria-pressed={goals.commuteChoice === choice} className={goals.commuteChoice === choice ? 'goal-route-option goal-route-current' : 'goal-route-option'} onClick={() => updateGoals({ commuteChoice: choice })}><span>{goals.commuteChoice === choice ? 'Current plan' : 'Use this route'}</span><strong>{commute[choice].name || (choice === 'routeA' ? 'Route A' : 'Route B')}</strong><small>{formatCurrency(choice === 'routeA' ? routeAMonthlyCost : routeBMonthlyCost)}/month</small></button>)}
            </div>
            <p className="goal-route-summary">Switching from <strong>{currentRouteName}</strong> to <strong>{alternativeRouteName}</strong> {routeMonthlyDifference > .005 ? 'reduces commute spending.' : routeMonthlyDifference < -.005 ? 'increases commute spending.' : 'has no material effect on commute spending.'}</p>
            <dl className="goal-route-metrics">
              <div><dt>Monthly cost saving</dt><dd>{signedCurrency(routeMonthlyDifference)}</dd></div>
              <div><dt>Yearly cost saving</dt><dd>{signedCurrency(routeMonthlyDifference * 12)}</dd></div>
              <div><dt>Monthly capacity change</dt><dd>{signedCurrency(alternativePlan.availableThisMonth - plan.availableThisMonth)}</dd></div>
              <div><dt>12-month goal balance change</dt><dd>{signedCurrency(alternativePlan.timeline[11].balance - plan.timeline[11].balance)}</dd></div>
            </dl>
            <p className="goal-route-summary">{fullyFunded ? 'Your goal is funded today on either route.' : alternativePlan.completionDate !== plan.completionDate ? `Projected completion: ${plan.completionDate ? formatGoalDate(plan.completionDate) : 'not reached'} → ${alternativePlan.completionDate ? formatGoalDate(alternativePlan.completionDate) : 'not reached'}.` : 'The route change does not change the projected completion date.'} {Math.abs(alternativePlan.timeline[11].balance - plan.timeline[11].balance) < .005 ? 'Deposits are unchanged under this plan; commute cost differences are shown separately.' : 'The balance change uses your current savings plan.'}</p>
            <p className="goal-note">Yearly saving assumes the same commute for 12 months.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
