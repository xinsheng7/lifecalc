import { useMemo, useState } from 'react';
import { NumberInput } from '@/src/components/common/NumberInput';
import { PageHeader } from '@/src/components/common/PageHeader';
import { TextInput } from '@/src/components/common/TextInput';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_GOALS_STATE,
  DEFAULT_TRAVEL_STATE,
  normalizeCommuteState,
  normalizeFinanceState,
  normalizeGoalsState,
  normalizeTravelState,
} from '@/src/state/defaults';
import {
  createCommuteScenarioCollection,
  createTravelScenarioCollection,
  normalizeCommuteScenarioCollection,
  normalizeTravelScenarioCollection,
} from '@/src/state/scenarios';
import type { GoalType, GoalsState } from '@/src/types/goals';
import { calculateRouteCashCost } from '@/src/utils/commuteCalculator';
import { calculateGoalPlan } from '@/src/utils/goalCalculator';
import { formatCurrency } from '@/src/utils/formatters';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import { calculatePortfolioBalance, getLiquidHoldings } from '@/src/utils/yieldCalculator';

const GOAL_TYPES: Array<{ id: GoalType; label: string; hint: string }> = [
  { id: 'travel', label: 'Vacation', hint: 'Use your active Travel budget' },
  { id: 'purchase', label: 'Purchase', hint: 'Use your Finance purchase' },
  { id: 'emergency', label: 'Emergency fund', hint: 'Use your runway target' },
  { id: 'custom', label: 'Custom', hint: 'Plan any target amount' },
];

const DATE_FORMATTER = new Intl.DateTimeFormat('en-MY', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatDate(value: string | null): string {
  if (!value) return 'Beyond the current plan';
  return DATE_FORMATTER.format(new Date(`${value}T00:00:00.000Z`));
}

function dateAfterMonths(months: number): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() + Math.max(1, months), now.getDate());
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
}

export function GoalsPage() {
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [goals, setGoals] = useLocalStorage<GoalsState>(
    'lifecalc.goals',
    DEFAULT_GOALS_STATE,
    normalizeGoalsState,
  );
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const [legacyCommute] = useLocalStorage('lifecalc.commute', DEFAULT_COMMUTE_STATE, normalizeCommuteState);
  const [legacyTravel] = useLocalStorage('lifecalc.travel', DEFAULT_TRAVEL_STATE, normalizeTravelState);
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
    ?? legacyCommute;
  const travel = travelScenarios.items.find((item) => item.id === travelScenarios.activeId)?.state
    ?? legacyTravel;

  const subscriptions = calculateSubscriptionTotals(finance.subscriptions);
  const liquidCash = calculatePortfolioBalance(getLiquidHoldings(finance.holdings));
  const runway = calculateEmergencyRunway(liquidCash, finance.runway, subscriptions.monthlyTotal);
  const trip = calculateTripBudget(travel.budget);
  const tripsPerMonth = commute.settings.officeDaysPerMonth * commute.settings.tripsPerDay;
  const routeAMonthlyCost = calculateRouteCashCost(commute.routeA, commute.settings.fuelPricePerLiter).totalCashCost * tripsPerMonth;
  const routeBMonthlyCost = calculateRouteCashCost(commute.routeB, commute.settings.fuelPricePerLiter).totalCashCost * tripsPerMonth;
  const purchaseInstallment = finance.purchase.paymentMode === 'installment' ? finance.purchase.monthlyPayment : 0;
  const purchaseInstallmentMonths = finance.purchase.paymentMode === 'installment' ? finance.purchase.installmentMonths : 0;
  const costs = {
    monthlySubscriptions: subscriptions.monthlyTotal,
    routeAMonthlyCost,
    routeBMonthlyCost,
    monthlyInstallment: purchaseInstallment,
    installmentMonths: purchaseInstallmentMonths,
  };
  const plan = calculateGoalPlan(goals, costs);
  const hoveredPoint = hoveredMonth ? plan.timeline.find((item) => item.month === hoveredMonth) : null;
  const alternativeChoice = goals.commuteChoice === 'routeA' ? 'routeB' : 'routeA';
  const alternativePlan = calculateGoalPlan(goals, costs, new Date(), alternativeChoice);
  const withoutSubscriptions = calculateGoalPlan({ ...goals, includeSubscriptions: false }, costs);
  const withoutInstallments = calculateGoalPlan({ ...goals, includeInstallments: false }, costs);
  const currentRouteName = goals.commuteChoice === 'routeA' ? commute.routeA.name : commute.routeB.name;
  const alternativeRouteName = alternativeChoice === 'routeA' ? commute.routeA.name : commute.routeB.name;
  const routeMonthlyDifference = plan.monthlyCommute - alternativePlan.monthlyCommute;
  const goalName = goals.goalType === 'travel'
    ? travel.budget.destinationName || 'Vacation'
    : goals.goalType === 'purchase'
      ? finance.purchase.name || 'Purchase'
      : goals.goalType === 'emergency'
        ? 'Emergency fund'
        : goals.customName.trim() || 'Custom goal';
  const maximumTimelineBalance = Math.max(goals.targetAmount, ...plan.timeline.map((item) => item.balance), 1);

  const updateGoals = (update: Partial<GoalsState>) => setGoals((current) => ({ ...current, ...update }));

  const selectGoalType = (goalType: GoalType) => {
    if (goalType === 'travel') {
      updateGoals({
        goalType,
        customName: travel.budget.destinationName || 'Vacation',
        targetAmount: trip.totalTripCostMyr,
        targetDate: dateAfterMonths(travel.budget.monthsUntilTrip),
      });
    } else if (goalType === 'purchase') {
      updateGoals({
        goalType,
        customName: finance.purchase.name || 'Purchase',
        targetAmount: finance.purchase.price,
      });
    } else if (goalType === 'emergency') {
      updateGoals({ goalType, customName: 'Emergency fund', targetAmount: runway.targetAmount });
    } else {
      updateGoals({ goalType });
    }
  };

  const warningMessages: string[] = [];
  if (plan.safeContributionThisMonth + 0.005 < goals.plannedMonthlyContribution) {
    warningMessages.push(
      `Your current commitments leave ${formatCurrency(Math.max(0, plan.availableThisMonth))} available this month, below your ${formatCurrency(goals.plannedMonthlyContribution)} savings plan.`,
    );
  }
  if (!plan.isOnTrack && goals.includeSubscriptions && withoutSubscriptions.isOnTrack) {
    warningMessages.push(`Active subscriptions are the difference between reaching and missing this target by its date.`);
  }
  if (!plan.isOnTrack && goals.includeInstallments && plan.monthlyInstallment > 0 && withoutInstallments.isOnTrack) {
    warningMessages.push(`The ${formatCurrency(plan.monthlyInstallment)}/month installment makes this target late until the payment plan ends.`);
  }
  if (goals.targetAmount <= goals.startingAmount) {
    warningMessages.push('This goal is already fully funded. You can raise the target or move the extra cash elsewhere.');
  }

  return (
    <div className="page-shell goals-page">
      <PageHeader
        eyebrow="Goal planner"
        title="Turn the next big thing into a monthly plan."
        description="Connect take-home income, essentials, subscriptions, installments, and your commute to see what you can safely save—and when your target becomes real."
        accent="green"
        control={(
          <div className={`goal-status-pill ${plan.isOnTrack ? 'goal-status-on-track' : 'goal-status-short'}`}>
            <span>{plan.isOnTrack ? 'On track' : 'Needs attention'}</span>
            <strong>
              {plan.isOnTrack ? (
                `+${formatCurrency(plan.surplusOrShortfall)}`
              ) : (
                <>
                  <span className="goal-status-prefix">Short</span>
                  <span className="goal-status-num">{formatCurrency(Math.abs(plan.surplusOrShortfall))}</span>
                </>
              )}
            </strong>
            <small>by {formatDate(goals.targetDate)}</small>
          </div>
        )}
      />

      <section className="goal-outcome-card" aria-labelledby="goal-outcome-title">
        <div className="goal-outcome-main">
          <p className="eyebrow">{goalName}</p>
          <h2 id="goal-outcome-title">
            {goals.startingAmount >= goals.targetAmount && goals.targetAmount > 0
              ? 'Fully funded today!'
              : plan.completionDate
                ? `Funded by ${formatDate(plan.completionDate)}`
                : 'This plan needs more monthly room'}
          </h2>
          <p>
            {goals.startingAmount >= goals.targetAmount && goals.targetAmount > 0 ? (
              <>
                You already have <strong>{formatCurrency(goals.startingAmount)}</strong> saved, which completely covers the <strong>{formatCurrency(goals.targetAmount)}</strong> target.
              </>
            ) : (
              <>
                Save <strong>{formatCurrency(plan.safeContributionThisMonth)}/month</strong> safely right now.
                To hit the selected date, the average required amount is <strong>{formatCurrency(plan.requiredMonthlyContribution)}/month</strong>.
              </>
            )}
          </p>
        </div>
        <dl className="goal-outcome-metrics">
          <div><dt>Target</dt><dd>{formatCurrency(goals.targetAmount)}</dd></div>
          <div><dt>Already saved</dt><dd>{formatCurrency(goals.startingAmount)}</dd></div>
          <div><dt>Projected at date</dt><dd>{formatCurrency(plan.projectedAtTarget)}</dd></div>
        </dl>
      </section>

      <div className="goals-layout">
        <section className="goal-form-card" aria-labelledby="goal-form-title">
          <div className="goal-card-heading">
            <div><p className="eyebrow">Your target</p><h2 id="goal-form-title">Build the plan</h2></div>
            <button type="button" onClick={() => setGoals(DEFAULT_GOALS_STATE)}>Reset</button>
          </div>

          <div className="goal-type-grid" role="group" aria-label="Goal type">
            {GOAL_TYPES.map((type) => (
              <button
                key={type.id}
                type="button"
                aria-pressed={goals.goalType === type.id}
                className={goals.goalType === type.id ? 'goal-type-button goal-type-active' : 'goal-type-button'}
                onClick={() => selectGoalType(type.id)}
              >
                <strong>{type.label}</strong><small>{type.hint}</small>
              </button>
            ))}
          </div>

          <div className="goal-fields-grid">
            {goals.goalType === 'custom' ? (
              <TextInput id="goal-name" label="Goal name" value={goals.customName} onChange={(customName) => updateGoals({ customName })} className="goal-field-wide" />
            ) : null}
            <NumberInput id="goal-target" label="Target amount" value={goals.targetAmount} onChange={(targetAmount) => updateGoals({ targetAmount })} prefix="RM" step={100} />
            <label className="input-group" htmlFor="goal-target-date">
              <span className="input-label">Target date</span>
              <span className="input-control"><input id="goal-target-date" type="date" value={goals.targetDate} onChange={(event) => updateGoals({ targetDate: event.currentTarget.value })} /></span>
            </label>
            <NumberInput id="goal-starting" label="Already saved" value={goals.startingAmount} onChange={(startingAmount) => updateGoals({ startingAmount })} prefix="RM" step={100} action={<button className="goal-inline-action" type="button" onClick={() => updateGoals({ startingAmount: liquidCash })}>Use liquid cash</button>} />
            <NumberInput id="goal-income" label="Monthly take-home income" value={goals.monthlyIncome} onChange={(monthlyIncome) => updateGoals({ monthlyIncome })} prefix="RM" step={100} />
            <NumberInput id="goal-essentials" label="Essential monthly expenses" value={goals.essentialExpenses} onChange={(essentialExpenses) => updateGoals({ essentialExpenses })} prefix="RM" step={100} action={<button className="goal-inline-action" type="button" onClick={() => updateGoals({ essentialExpenses: finance.runway.monthlyBaseExpenses })}>Use runway</button>} />
            <NumberInput id="goal-contribution" label="Expected monthly savings" value={goals.plannedMonthlyContribution} onChange={(plannedMonthlyContribution) => updateGoals({ plannedMonthlyContribution })} prefix="RM" step={100} />
          </div>

          <div className="goal-commitment-toggles">
            <label>
              <input type="checkbox" checked={goals.includeSubscriptions} onChange={(event) => updateGoals({ includeSubscriptions: event.currentTarget.checked })} />
              <span><strong>Include subscriptions</strong><small>{formatCurrency(subscriptions.monthlyTotal)}/month</small></span>
            </label>
            <label>
              <input type="checkbox" checked={goals.includeInstallments} onChange={(event) => updateGoals({ includeInstallments: event.currentTarget.checked })} />
              <span><strong>Include installments</strong><small>{purchaseInstallment > 0 ? `${formatCurrency(purchaseInstallment)}/month for ${purchaseInstallmentMonths} months` : 'No active installment plan'}</small></span>
            </label>
          </div>
        </section>

        <section className="goal-forecast-card" aria-labelledby="goal-forecast-title">
          <div className="goal-card-heading">
            <div><p className="eyebrow">12-month forecast</p><h2 id="goal-forecast-title">How the balance grows</h2></div>
            <span>{Math.min(100, goals.targetAmount > 0 ? (plan.projectedAtTarget / goals.targetAmount) * 100 : 0).toFixed(0)}% by target</span>
          </div>

          <div className="goal-timeline-milestones" aria-live="polite">
            {hoveredPoint ? (
              <div className="goal-milestones-row goal-milestones-hovered">
                <div className="goal-milestone-item">
                  <span>Selected ({hoveredPoint.label})</span>
                  <strong>Month {hoveredPoint.month} of 12</strong>
                </div>
                <div className="goal-milestone-divider" aria-hidden="true">→</div>
                <div className="goal-milestone-item">
                  <span>Monthly savings</span>
                  <strong className="goal-milestone-growth">+{formatCurrency(hoveredPoint.contribution)}</strong>
                </div>
                <div className="goal-milestone-divider" aria-hidden="true">→</div>
                <div className="goal-milestone-item goal-milestone-highlight">
                  <span>Balance ({hoveredPoint.progressPercent.toFixed(0)}% of target)</span>
                  <strong>{formatCurrency(hoveredPoint.balance)}</strong>
                </div>
              </div>
            ) : (
              <div className="goal-milestones-row">
                <div className="goal-milestone-item">
                  <span>Start ({plan.timeline[0]?.label ?? 'M1'})</span>
                  <strong>{formatCurrency(plan.timeline[0]?.balance ?? 0)}</strong>
                </div>
                <div className="goal-milestone-divider" aria-hidden="true">→</div>
                <div className="goal-milestone-item">
                  <span>6 Months ({plan.timeline[5]?.label ?? 'M6'})</span>
                  <strong>{formatCurrency(plan.timeline[5]?.balance ?? 0)}</strong>
                </div>
                <div className="goal-milestone-divider" aria-hidden="true">→</div>
                <div className="goal-milestone-item goal-milestone-highlight">
                  <span>12 Months ({plan.timeline[11]?.label ?? 'M12'})</span>
                  <strong>{formatCurrency(plan.timeline[11]?.balance ?? 0)}</strong>
                </div>
              </div>
            )}
          </div>

          <div className="goal-timeline" role="img" aria-label={`Twelve month savings forecast for ${goalName}`}>
            {plan.timeline.map((point) => {
              const isHovered = hoveredMonth === point.month;
              const isMilestone = point.month === 1 || point.month === 6 || point.month === 12;
              return (
                <div
                  className={`goal-timeline-column ${isHovered ? 'goal-timeline-active' : ''} ${isMilestone ? 'goal-timeline-milestone' : ''}`}
                  key={point.month}
                  onMouseEnter={() => setHoveredMonth(point.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  onFocus={() => setHoveredMonth(point.month)}
                  onBlur={() => setHoveredMonth(null)}
                  tabIndex={0}
                  role="button"
                  aria-label={`${point.label}: ${formatCurrency(point.balance)}`}
                  title={`${point.label}: ${formatCurrency(point.balance)} (+${formatCurrency(point.contribution)}/mo)`}
                >
                  <span className="goal-timeline-track">
                    <span style={{ height: `${Math.max(4, (point.balance / maximumTimelineBalance) * 100)}%` }} />
                  </span>
                  <small className="goal-timeline-month">{point.label.split(' ')[0]}</small>
                </div>
              );
            })}
          </div>

          <dl className="goal-cashflow-breakdown">
            <div><dt>Income</dt><dd>+{formatCurrency(goals.monthlyIncome)}</dd></div>
            <div><dt>Essentials</dt><dd>−{formatCurrency(goals.essentialExpenses)}</dd></div>
            <div><dt>Subscriptions</dt><dd>−{formatCurrency(plan.monthlySubscriptions)}</dd></div>
            <div><dt>Commute</dt><dd>−{formatCurrency(plan.monthlyCommute)}</dd></div>
            <div><dt>Installment now</dt><dd>−{formatCurrency(plan.monthlyInstallment)}</dd></div>
            <div className="goal-cashflow-total"><dt>Safe to save now</dt><dd>{formatCurrency(plan.safeContributionThisMonth)}</dd></div>
          </dl>

          {warningMessages.length > 0 ? (
            <div className="goal-warning-list" role="status">
              <strong>Plan check</strong>
              <ul>{warningMessages.map((message) => <li key={message}>{message}</li>)}</ul>
            </div>
          ) : (
            <div className="goal-plan-clear" role="status"><strong>Comfortable plan</strong><span>Your expected savings fit inside the available monthly cash flow.</span></div>
          )}
        </section>
      </div>

      <section className="goal-route-card" aria-labelledby="goal-route-title">
        <div className="goal-card-heading">
          <div><p className="eyebrow">Commute scenario</p><h2 id="goal-route-title">What changes if you switch routes?</h2></div>
          <span>{routeMonthlyDifference > 0 ? `${formatCurrency(routeMonthlyDifference)} potential monthly saving` : routeMonthlyDifference < 0 ? `${formatCurrency(Math.abs(routeMonthlyDifference))} more per month` : 'Same monthly cost'}</span>
        </div>
        <div className="goal-route-options">
          <button type="button" className={goals.commuteChoice === 'routeA' ? 'goal-route-option goal-route-current' : 'goal-route-option'} onClick={() => updateGoals({ commuteChoice: 'routeA' })}>
            <span>{goals.commuteChoice === 'routeA' ? 'Current plan' : 'Use this route'}</span>
            <strong>{commute.routeA.name || 'Route A'}</strong>
            <small>{formatCurrency(routeAMonthlyCost)}/month</small>
          </button>
          <span className="goal-route-vs" aria-hidden="true">vs</span>
          <button type="button" className={goals.commuteChoice === 'routeB' ? 'goal-route-option goal-route-current' : 'goal-route-option'} onClick={() => updateGoals({ commuteChoice: 'routeB' })}>
            <span>{goals.commuteChoice === 'routeB' ? 'Current plan' : 'Use this route'}</span>
            <strong>{commute.routeB.name || 'Route B'}</strong>
            <small>{formatCurrency(routeBMonthlyCost)}/month</small>
          </button>
        </div>
        <p className="goal-route-summary">
          Switching from <strong>{currentRouteName || 'your current route'}</strong> to <strong>{alternativeRouteName || 'the other route'}</strong> would
          {alternativePlan.completionDate && plan.completionDate
            ? ` move the projected finish from ${formatDate(plan.completionDate)} to ${formatDate(alternativePlan.completionDate)}.`
            : ` leave ${formatCurrency(alternativePlan.safeContributionThisMonth)} available for the goal each month.`}
        </p>
      </section>
    </div>
  );
}
