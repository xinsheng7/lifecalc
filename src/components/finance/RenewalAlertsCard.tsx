import { useState } from 'react';
import type { SubscriptionCalculation } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import { advanceAnnualRenewal, downloadRenewalCalendar } from '@/src/utils/calendar';
import { addWorkflowMonths } from '@/src/utils/financeWorkflows';

interface RenewalAlertsCardProps {
  calculation: SubscriptionCalculation;
  onRenew: (id: string, nextDate: string) => void;
  compact?: boolean;
}

export function RenewalAlertsCard({ calculation, onRenew, compact = false }: RenewalAlertsCardProps) {
  const { upcomingRenewals } = calculation;
  const notificationsSupported = typeof Notification !== 'undefined';
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(
    notificationsSupported ? Notification.permission : 'unsupported',
  );
  const [notificationPending, setNotificationPending] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);

  const enableNotifications = async () => {
    if (!notificationsSupported || notificationPending) return;
    setNotificationPending(true);
    setNotificationError(null);

    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission !== 'granted') {
        setNotificationError('Browser alerts are blocked. Allow notifications in your browser settings to enable them.');
        return;
      }

      const urgent = upcomingRenewals.filter(({ daysUntil }) => daysUntil <= 30);
      const options: NotificationOptions = {
        body: urgent.length > 0
          ? `${urgent.length} renewal${urgent.length === 1 ? '' : 's'} need attention within 30 days.`
          : 'No renewals need attention within 30 days.',
        icon: '/lifecalc-logo.svg',
      };
      const registration = 'serviceWorker' in navigator
        ? await navigator.serviceWorker.getRegistration()
        : undefined;

      if (registration) {
        await registration.showNotification('LifeCalc renewal alerts enabled', options);
      } else {
        new Notification('LifeCalc renewal alerts enabled', options);
      }
    } catch {
      setNotificationError('LifeCalc could not start browser alerts. Check your browser settings and try again.');
    } finally {
      setNotificationPending(false);
    }
  };

  return (
    <section className={`card renewal-alerts-card${compact ? ' renewal-alerts-compact' : ''}`} aria-labelledby="renewals-title">
      <div className="card-header">
        <div>
          {!compact && <p className="eyebrow">Upcoming commitments</p>}
          <h2 id="renewals-title">{compact ? 'Renewal reminders' : 'Annual renewal reminders'}</h2>
        </div>
        <span className="renewal-count-badge">
          {upcomingRenewals.length} {upcomingRenewals.length === 1 ? 'Renewal scheduled' : 'Renewals scheduled'}
        </span>
        {upcomingRenewals.length > 0 ? (
          <button
            type="button"
            className="renewal-calendar-button"
            onClick={() => downloadRenewalCalendar(upcomingRenewals.map(({ item }) => item))}
          >
            Add all to calendar
          </button>
        ) : null}
        {notificationPermission === 'default' || (notificationPermission === 'granted' && notificationError) ? (
          <button
            type="button"
            className="renewal-calendar-button"
            disabled={notificationPending}
            onClick={enableNotifications}
          >
            {notificationPending ? 'Enabling alerts…' : notificationError ? 'Retry browser alerts' : 'Enable browser alerts'}
          </button>
        ) : notificationPermission === 'granted' && !notificationError ? (
          <span className="renewal-notification-enabled">Browser alerts enabled</span>
        ) : null}
        {notificationError ? <span className="renewal-notification-error" role="status">{notificationError}</span> : null}
      </div>

      {upcomingRenewals.length > 0 ? (
        <div className="renewals-grid">
          {upcomingRenewals.map(({ item, daysUntil, formattedDate }) => {
            const isUrgent = daysUntil <= 30 && daysUntil >= 0;
            const isPastDue = daysUntil < 0;

            let badgeClass = 'renewal-badge-normal';
            let badgeText = `In ${daysUntil} days`;

            if (isPastDue) {
              badgeClass = 'renewal-badge-urgent';
              badgeText = `Past due (${Math.abs(daysUntil)} days ago)`;
            } else if (daysUntil === 0) {
              badgeClass = 'renewal-badge-urgent';
              badgeText = 'Due today!';
            } else if (isUrgent) {
              badgeClass = 'renewal-badge-urgent';
              badgeText = `Due in ${daysUntil} days`;
            }

            return (
              <article key={item.id} className={`renewal-item-card ${isUrgent || isPastDue ? 'is-urgent' : ''}`}>
                <div className="renewal-header">
                  <div>
                    <h3>{item.name}</h3>
                    <small>{formattedDate}</small>
                  </div>
                  <span className={`renewal-badge ${badgeClass}`}>{badgeText}</span>
                </div>
                <div className="renewal-amount-row">
                  <span>Amount to pay</span>
                  <strong>{formatCurrency(item.amount)}</strong>
                </div>
                {item.notes ? <p className="renewal-notes">{item.notes}</p> : null}
                <div className="renewal-actions">
                  <button type="button" onClick={() => downloadRenewalCalendar([item], `${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-renewal.ics`)}>Add to calendar</button>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.renewalDate && window.confirm(`Mark ${item.name} renewed and move it forward one ${item.billingCycle === 'annual' ? 'year' : 'month'}?`)) {
                        onRenew(item.id, item.billingCycle === 'annual' ? advanceAnnualRenewal(item.renewalDate) : addWorkflowMonths(item.renewalDate, 1, item.billingAnchorDay));
                      }
                    }}
                  >
                    Mark renewed
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="renewal-empty-state">
          {!compact && <div className="empty-icon" aria-hidden="true">🛡️</div>}
          <p>{compact ? 'No renewals scheduled. Add a next billing date when editing a subscription.' : <>No annual commitments or renewals scheduled. Set a <strong>Next Renewal Date</strong> on your annual subscriptions to track them here.</>}</p>
        </div>
      )}
    </section>
  );
}
