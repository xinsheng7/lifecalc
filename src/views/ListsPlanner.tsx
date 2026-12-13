import { goalInstallmentAt } from '@/src/utils/goalInstallments';
import { InstallmentManager } from '@/src/components/finance/InstallmentManager';
import { unpaidTrackedPayment } from '@/src/utils/financeWorkflows';
import { useState } from 'react';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE, normalizeFinanceState, normalizeGoalsState } from '@/src/state/defaults';
import { paymentAt } from '@/src/state/lists';
import type { ListItem } from '@/src/state/lists';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { calculatePurchaseCommitment } from '@/src/utils/yieldCalculator';
import { getMonthlyLivingExpenses, getMonthlyInvestment } from '@/src/utils/runwayCalculator';

const money = (n: number) => `RM${n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ListsPlanner({ items, update, view }: { items: ListItem[]; update: (fn: (items: ListItem[]) => ListItem[], message: string) => Promise<boolean>; view: 'commitments' | 'scenario' }) {
  const [finance] = useLocalStorage('lifecalc.finance', DEFAULT_FINANCE_STATE, normalizeFinanceState);
  const [goals, setGoals] = useLocalStorage('lifecalc.goals', DEFAULT_GOALS_STATE, normalizeGoalsState);
  const [selected, setSelected] = useState<string[]>([]);
  const [duration, setDuration] = useState('12');
  const commitments = items.filter(item => item.kind === 'commitment');
  const purchases = items.filter(item => item.kind === 'purchase' && !item.done);
  const chosen = purchases.filter(item => selected.includes(item.id) && item.price !== null);
  const total = chosen.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const term = Number(duration);
  const validTerm = Number.isInteger(term) && term >= 1 && term <= 600;
  const monthly = validTerm ? total / term : 0;
  const subscriptions = calculateSubscriptionTotals(finance.subscriptions, 0, 30).monthlyTotal;
  const base = getMonthlyLivingExpenses(finance.runway) + getMonthlyInvestment(finance.runway) + (finance.runway.includeSubscriptions ? subscriptions : 0);
  const planner = finance.purchase.paymentMode === 'installment' && finance.purchase.isActiveCommitment !== false ? calculatePurchaseCommitment(finance.purchase, 0, 0, 0, 0).payoffSchedule : [];
  const today = new Date();
  const commitmentHorizon = commitments.reduce((max, item) => {
    if (item.done || !item.startMonth || !item.months) return max;
    const [year, month] = item.startMonth.split('-').map(Number);
    return Math.max(max, (year - today.getFullYear()) * 12 + month - 1 - today.getMonth() + item.months + 1);
  }, 0);
  const scheduledHorizon = (goals.installmentItems ?? []).reduce((max, item) => { const [year, month] = item.endMonth.split('-').map(Number); return Math.max(max, (year - today.getFullYear()) * 12 + month - today.getMonth() + 1); }, 0);
  const outlookMonths = Math.min(Math.max(term + 1, commitmentHorizon, scheduledHorizon, 12), 600);
  const current = (offset: number) => { const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() + offset); const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; return commitments.reduce((sum, item) => sum + paymentAt(item, offset), 0) + (goals.installmentItems ?? []).reduce((sum, item) => sum + goalInstallmentAt(item,month), 0); };
  const plannerAt = (offset: number) => { const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() + offset); const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; return planner.filter(p => p.dueDate.slice(0, 7) === key).reduce((sum, p) => sum + unpaidTrackedPayment(finance,p.dueDate,p.payment), 0); };
  return <>
    {view === 'commitments' && <InstallmentManager items={items} finance={finance} goals={goals} update={update} onGoals={installmentItems => void setGoals(current => ({ ...current, installmentItems }))} />}
    {view === 'scenario' && <section className="work-log-history-card lists-planner" aria-labelledby="scenario-title">
      <h2 id="scenario-title">Purchase scenario</h2><p>Select priced shopping items to estimate your ongoing cash flow.</p>
      {purchases.length ? <div className="lists-selection">{purchases.map(item => { const isSelected = selected.includes(item.id) && item.price !== null; return <label key={item.id} data-selected={isSelected || undefined}><input type="checkbox" disabled={item.price === null} checked={isSelected} onChange={e => setSelected(old => e.target.checked ? [...old, item.id] : old.filter(id => id !== item.id))} /><span>{item.name}</span><strong>{item.price === null ? 'Add a price first' : money(item.price)}</strong></label>; })}</div> : <p className="lists-empty">Add shopping items to build a scenario.</p>}
      <div className="lists-scenario-controls"><label className="work-log-field"><span>Pay over (months)</span><input type="number" min="1" max="600" step="1" value={duration} onChange={e => setDuration(e.target.value)} /></label><div aria-live="polite"><span>Selected · {chosen.length} {chosen.length === 1 ? 'item' : 'items'}</span><strong>{money(total)}</strong></div><div aria-live="polite"><span>Monthly payment</span><strong>{validTerm ? money(monthly) : 'Enter 1–600 months'}</strong></div></div>
      <p>Scenario assumes equal payments starting this month, with no interest, fees or down payment. Nothing is ordered or saved as a commitment.</p>
      {validTerm && <><div aria-live="polite" className={`lists-scenario-result${goals.monthlyIncome - base - current(0) - plannerAt(0) - monthly < 0 ? ' is-negative' : ''}`}><span>Estimated remaining this month</span><strong>{money(goals.monthlyIncome - base - current(0) - plannerAt(0) - monthly)}</strong><small>Income {money(goals.monthlyIncome)} − living costs, planned investments and included subscriptions {money(base)} − current commitments {money(current(0))} − Finance planner {money(plannerAt(0))} − scenario {money(monthly)}.</small></div><details className="lists-outlook-details"><summary>Show monthly outlook</summary><p>Income and base expenses stay constant. Avoid entering the same payment twice or including it in base expenses.</p><div className="lists-outlook">{Array.from({ length: outlookMonths }, (_, offset) => { const date = new Date(); date.setDate(1); date.setMonth(date.getMonth() + offset); const payments = current(offset) + plannerAt(offset) + (offset < term ? monthly : 0); return <div key={offset}><span>{date.toLocaleDateString('en-MY', { month: 'short', year: 'numeric' })}</span><span>Payments {money(payments)}</span><strong>Remaining {money(goals.monthlyIncome - base - payments)}</strong></div>; })}</div></details></>}
      <p>Goals can include or exclude individual commitments. Finance runway does not include these list commitments. Close a commitment to exclude it from this scenario.</p>
    </section>}
  </>;
}


