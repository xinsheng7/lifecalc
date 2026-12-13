import { Check, CalendarDays, ChevronRight } from 'lucide-react';
import type { FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import type { ListItem } from '@/src/state/lists';
import { upcomingPayments, type UpcomingPayment } from '@/src/utils/upcomingPayments';
import { calculateSubscriptionTotals } from '@/src/utils/subscriptionCalculator';
import { formatCurrency } from '@/src/utils/formatters';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';

const paymentDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
export function UpcomingPaymentsCard({ finance, goals, items, onManage, onEditSubscription }: { finance: FinanceState; goals: GoalsState; items: ListItem[]; onManage: () => void; onEditSubscription: (id: string) => void }) {
  const result = upcomingPayments(finance, goals, items);
  const subscriptions = calculateSubscriptionTotals(finance.subscriptions).monthlyTotal;
  const commitMonthLabel = new Date(`${result.month}-01T12:00:00`).toLocaleDateString('en-MY', { month: 'short' });
  const list = (payments: UpcomingPayment[]) => (
    <ul className="finance-row-list upcoming-payment-list">
      {payments.map(payment => (
        <li key={payment.id}>
          <span className="finance-row-copy">
            <span className="upcoming-payment-name">
              {payment.days >= 0 && payment.days <= 7 && <i className="upcoming-soon-dot" aria-label="Due within 7 days" />}
              {payment.name}
            </span>
            <small>{paymentDate(payment.date)} · {payment.days < 0 ? `${-payment.days} days overdue` : payment.days === 0 ? 'Today' : payment.days === 1 ? 'Tomorrow' : `In ${payment.days} days`} · {payment.source}</small>
          </span>
          <strong className="finance-row-value">{formatCurrency(payment.amount)}</strong>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="finance-panel upcoming-payments" aria-labelledby="upcoming-payments-title">
      <div className="finance-panel-head">
        <div>
          <h2 id="upcoming-payments-title">Upcoming payments</h2>
          <p>Scheduled subscriptions &amp; installments</p>
        </div>
      </div>

      <div className="finance-panel-metrics upcoming-metrics">
        <div>
          <span>Next 30 days</span>
          <strong>{formatCurrency(result.total)}</strong>
        </div>
        <div>
          <span>Subscriptions{!finance.runway.includeSubscriptions ? ' (excl.)' : ''}</span>
          <strong>{formatCurrency(subscriptions)}<small>/mo</small></strong>
        </div>
        {result.commitments > 0 && (
          <div>
            <span className="upcoming-metric-label">
              {commitMonthLabel} commitments
              <InfoTooltip
                label="How payment dates and monthly budgets differ"
                explanation={<>The 30-day total includes only dated, unpaid scheduled payments; overdue and month-only records are separate. Subscription budgets use monthly equivalents, including annual bills divided by 12. Forecast commitments match Monthly breakdown: Lists + Goals + Purchase planner. Overview cash flow and emergency runway currently include the legacy Purchase planner installment only. These reminders do not post transactions or infer that a payment has been made.</>}
              />
            </span>
            <strong>{formatCurrency(result.commitments)}</strong>
          </div>
        )}
      </div>

      {result.upcoming.length > 0 ? (
        <>
          {list(result.upcoming.slice(0, 3))}
          {result.upcoming.length > 3 && (
            <details className="upcoming-disclosure upcoming-more">
              <summary>
                <span>{result.upcoming.length - 3} more scheduled payments</span>
                <ChevronRight size={15} className="upcoming-disclosure-chevron" aria-hidden="true" />
              </summary>
              {list(result.upcoming.slice(3))}
            </details>
          )}
        </>
      ) : (
        <div className="upcoming-empty">
          <span className="upcoming-empty-icon" aria-hidden="true">
            {result.undated.length || result.overdue.length ? <CalendarDays size={16} /> : <Check size={16} />}
          </span>
          <div>
            <strong>{result.undated.length ? 'No dated payments in the next 30 days' : result.overdue.length ? 'No future payments dated within 30 days' : 'No payments due in the next 30 days'}</strong>
            {result.next
              ? <p>Next: {result.next.name} · {paymentDate(result.next.date)} · {formatCurrency(result.next.amount)}</p>
              : <p>{result.overdue.length ? 'Check overdue payments below.' : result.undated.length ? 'Add dates below to see what is coming up.' : 'No later dated payment is recorded.'}</p>}
          </div>
        </div>
      )}

      {result.overdue.length > 0 && (
        <details className="upcoming-disclosure upcoming-overdue">
          <summary>
            <span>{result.overdue.length} overdue {result.overdue.length === 1 ? 'payment' : 'payments'} · needs attention</span>
            <ChevronRight size={15} className="upcoming-disclosure-chevron" aria-hidden="true" />
          </summary>
          {list(result.overdue)}
        </details>
      )}

      {result.undated.length > 0 && (
        <details className="upcoming-disclosure upcoming-missing">
          <summary>
            <span>{result.undated.length} {result.undated.length === 1 ? 'schedule needs' : 'schedules need'} a payment date</span>
            <ChevronRight size={15} className="upcoming-disclosure-chevron" aria-hidden="true" />
          </summary>
          <ul>
            {result.undated.map(item => (
              <li key={`${item.source}:${item.id}`}>
                <span>{item.name}<small>{item.source}{item.month ? ` · ${new Date(`${item.month}-01T12:00:00`).toLocaleDateString('en-MY', { month: 'short', year: 'numeric' })} · day not set` : ' · renewal date not set'}</small></span>
                {item.source === 'Subscription' && <button type="button" className="finance-link-button" onClick={() => onEditSubscription(item.id)}>Add date →</button>}
              </li>
            ))}
          </ul>
        </details>
      )}

      <button type="button" className="finance-link-button" onClick={onManage}>Manage payments →</button>
    </section>
  );
}
