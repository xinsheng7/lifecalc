import { Check, Plane, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { ListItem } from '@/src/state/lists';
import { formatCurrency } from '@/src/utils/formatters';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { ImpactIcon } from './ImpactIcon';
import { PaymentChoices } from './PaymentChoices';
import './savings-impact.css';
import './planned-purchases.css';

type Plan = NonNullable<ListItem['purchasePlan']>;
type Draft = { id?: string; name: string; price: string; originalPrice?: number; priceChanged?: boolean; plan: Plan };
const labelMonth = (month: string) => new Date(`${month}-01T12:00:00`).toLocaleDateString('en-MY', { month: 'short', year: 'numeric' });

/**
 * Planned trips in Balance timeline, sharing `lifecalc.lists` and automatically feeding into monthly breakdown forecasts.
 */
export function PlannedTrips({
  items,
  update,
  firstMonth,
}: {
  items: ListItem[];
  update: (fn: (items: ListItem[]) => ListItem[]) => Promise<boolean>;
  firstMonth: string;
}) {
  const titleId = useId();
  const trips = items.filter((item) => (item.kind === 'trip' || item.kind === 'todo') && !item.done);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDismiss = useDialogBackdropDismiss(() => dialog.current?.close(), busy);

  useEffect(() => {
    if (draft && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [draft]);

  const planFor = (item: ListItem): Plan => ({
    enabled: item.purchasePlan ? item.purchasePlan.enabled : item.price !== null && item.price > 0,
    mode: 'cash',
    months: 12,
    ...item.purchasePlan,
    month: item.purchasePlan?.month && item.purchasePlan.month >= firstMonth ? item.purchasePlan.month : firstMonth,
  });

  async function write(fn: (current: ListItem[]) => ListItem[], message = 'Trip plan saved. Forecast updated.', quiet = false) {
    setBusy(true);
    setError('');
    try {
      const saved = await update(fn);
      setStatus(saved ? (quiet ? '' : message) : 'Changes kept locally; saving will retry.');
      return true;
    } catch {
      setError('Unable to save trip. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    const price = draft.priceChanged || draft.originalPrice === undefined ? Number(draft.price) : draft.originalPrice;
    if (
      !draft.name.trim() ||
      draft.price === '' ||
      !Number.isFinite(price) ||
      price <= 0 ||
      price > 999999999.99 ||
      !Number.isInteger(draft.plan.months) ||
      draft.plan.months < 1 ||
      draft.plan.months > 600 ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.plan.month) ||
      draft.plan.month < firstMonth
    ) {
      setError('Enter a trip name, positive amount, valid month and 1–600 installments.');
      return;
    }
    const patch = { kind: 'trip' as const, name: draft.name.trim(), price, purchasePlan: draft.plan };
    const ok = await write(
      (current) =>
        draft.id
          ? current.map((item) => (item.id === draft.id ? { ...item, ...patch } : item))
          : [...current, { id: crypto.randomUUID(), done: false, ...patch }],
    );
    if (ok) setDraft(null);
  }

  const selected = trips.filter((item) => item.purchasePlan?.enabled && (item.price ?? 0) > 0);
  const selectedTotal = selected.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const pricedTrips = trips.filter((item) => item.price !== null && item.price > 0);
  const plannedTotal = pricedTrips.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const unpricedCount = trips.length - pricedTrips.length;

  return (
    <section className="timeline-trip-section planned-purchases" aria-labelledby={titleId}>
      <header className="timeline-trip-bar">
        <div className="timeline-trip-heading-main">
          <i className="impact-icon-tile planned-trip-icon" aria-hidden="true">
            <Plane size={16} />
          </i>
          <div className="timeline-trip-copy">
            <h4 id={titleId}>Planned Trips</h4>
            <p>
              {trips.length === 0
                ? 'Plan upcoming trips and count them in monthly breakdown'
                : `${selected.length} of ${trips.length} selected · Include in monthly breakdown`}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="timeline-other-purchase-add planned-trip-add"
          data-finance-add="trip"
          disabled={busy}
          onClick={() => {
            setError('');
            setDraft({ name: '', price: '', plan: { enabled: true, mode: 'cash', months: 12, month: firstMonth } });
          }}
        >
          + Add trip
        </button>
      </header>

      {trips.length > 0 && (
        <div className="purchase-summary-strip planned-purchases-kpis">
          <div className="purchase-summary-metric">
            <span>Selected for forecast</span>
            <strong>{formatCurrency(selectedTotal)}</strong>
            <small>
              {selected.length} of {trips.length} {trips.length === 1 ? 'trip' : 'trips'} included
            </small>
          </div>
          <div className="purchase-summary-metric">
            <span>Total planned trips</span>
            <strong>{pricedTrips.length ? formatCurrency(plannedTotal) : 'No amounts yet'}</strong>
            <small>
              {trips.length} {trips.length === 1 ? 'trip' : 'trips'}
              {unpricedCount ? ` · ${unpricedCount} without an amount` : ''}
            </small>
          </div>
        </div>
      )}

      {trips.length > 0 ? (
        <ul className="planned-purchases-list planned-trip-list">
          {trips.map((item) => {
            const plan = planFor(item);
            const hasAmount = item.price !== null && item.price > 0;
            return (
              <li className="impact-purchase planned-trip-item" data-selected={hasAmount && plan.enabled} key={item.id}>
                <div className="impact-purchase-heading">
                  <div className="impact-purchase-main">
                    <label>
                      <input
                        type="checkbox"
                        aria-label={item.name}
                        disabled={busy || !hasAmount}
                        checked={hasAmount && plan.enabled}
                        onChange={(event) => {
                          const enabled = event.target.checked;
                          void write(
                            (current) =>
                              current.map((entry) =>
                                entry.id === item.id ? { ...entry, kind: 'trip', purchasePlan: { ...plan, enabled } } : entry,
                              ),
                            undefined,
                            true,
                          );
                        }}
                      />
                      <i className="impact-icon-tile">
                        <Plane size={16} aria-hidden="true" />
                      </i>
                      <span>{item.name}</span>
                    </label>
                    <p className="impact-purchase-meta">
                      {hasAmount
                        ? `${plan.mode === 'cash' ? 'Pay in full' : `${plan.months} installments`} · ${labelMonth(plan.month)}`
                        : 'Add an amount to include in monthly breakdown'}
                    </p>
                  </div>
                  <strong>{item.price === null ? 'Add amount' : formatCurrency(item.price)}</strong>
                  <div className="planned-purchase-row-actions">
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Edit ${item.name}`}
                      title={`Edit ${item.name}`}
                      onClick={() => {
                        setError('');
                        setDraft({
                          id: item.id,
                          name: item.name,
                          price: item.price === null ? '' : item.price.toFixed(2),
                          originalPrice: item.price ?? undefined,
                          plan: item.purchasePlan ? plan : { ...plan, enabled: true },
                        });
                      }}
                    >
                      <ImpactIcon name="edit" />
                    </button>
                    <button
                      type="button"
                      className="planned-purchase-delete"
                      disabled={busy}
                      aria-label={`Remove ${item.name}`}
                      title={`Remove ${item.name}`}
                      onClick={() => {
                        if (!window.confirm(`Remove “${item.name}” from Planned Trips?`)) return;
                        void write(
                          (current) => current.filter((entry) => entry.id !== item.id),
                          'Trip removed.',
                        );
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="planned-trip-empty">No planned trips yet. Add a trip with its budget to count it in the monthly breakdown.</p>
      )}

      <p role="status" className="planned-purchases-status">
        {status}
      </p>
      {!draft && error && <p role="alert">{error}</p>}

      {draft && (
        <dialog
          ref={dialog}
          className="impact-drawer finance-page planned-purchase-drawer"
          aria-label={draft.id ? 'Edit trip' : 'Add trip'}
          onClose={() => setDraft(null)}
          onCancel={(event) => {
            if (busy) event.preventDefault();
          }}
          {...backdropDismiss}
        >
          <form className="impact-entry" onSubmit={save}>
            <header className="impact-drawer-header">
              <h3>{draft.id ? 'Edit trip' : 'Add trip'}</h3>
              <button
                type="button"
                disabled={busy}
                aria-label="Close trip editor"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="impact-drawer-body">
              <div className="impact-form-grid">
                <label>
                  Trip name
                  <input
                    autoFocus
                    required
                    maxLength={200}
                    placeholder="e.g. Japan trip"
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  />
                </label>
                <label>
                  Total amount (RM)
                  <input
                    type="number"
                    required
                    min="0.01"
                    max="999999999.99"
                    step="0.01"
                    value={draft.price}
                    onChange={(event) =>
                      setDraft({ ...draft, price: event.target.value, priceChanged: true })
                    }
                  />
                </label>
                <PaymentChoices
                  label="Payment method"
                  value={draft.plan.mode}
                  options={[
                    { value: 'cash', label: 'Pay in full' },
                    { value: 'installment', label: 'Installments' },
                  ]}
                  onChange={(mode) => setDraft({ ...draft, plan: { ...draft.plan, mode } })}
                />
                <label>
                  Trip month
                  <input
                    type="month"
                    required
                    min={firstMonth}
                    value={draft.plan.month}
                    onChange={(event) =>
                      setDraft({ ...draft, plan: { ...draft.plan, month: event.target.value } })
                    }
                  />
                </label>
                {draft.plan.mode === 'installment' && (
                  <>
                    <PaymentChoices
                      label="Installment duration"
                      value={String(draft.plan.months)}
                      options={[3, 6, 12, 24].map((n) => ({ value: String(n), label: `${n} months` }))}
                      onChange={(months) =>
                        setDraft({ ...draft, plan: { ...draft.plan, months: Number(months) } })
                      }
                    />
                    <label>
                      Number of installments
                      <input
                        required
                        type="number"
                        min="1"
                        max="600"
                        value={Number.isFinite(draft.plan.months) ? draft.plan.months : ''}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            plan: { ...draft.plan, months: event.target.valueAsNumber },
                          })
                        }
                      />
                    </label>
                  </>
                )}
              </div>
              {draft.plan.mode === 'installment' && (
                <p className="planned-purchases-summary">
                  Estimated {formatCurrency(Number(draft.price) / draft.plan.months || 0)} / month. Final payment includes any rounding remainder.
                </p>
              )}
              {draft.id && (
                <div className="planned-purchase-complete-row">
                  <button
                    type="button"
                    className="planned-purchase-complete-btn"
                    disabled={busy}
                    onClick={() => {
                      const id = draft.id!;
                      void write(
                        (current) =>
                          current.map((entry) =>
                            entry.id === id ? { ...entry, kind: 'trip', done: true } : entry,
                          ),
                        'Trip marked as completed.',
                      ).then((ok) => {
                        if (ok) setDraft(null);
                      });
                    }}
                  >
                    <Check size={15} aria-hidden="true" />
                    <span>Mark as completed</span>
                  </button>
                  <small>Removes this trip from active planned trips.</small>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
            <footer className="impact-actions impact-drawer-footer">
              <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save trip'}
              </button>
            </footer>
          </form>
        </dialog>
      )}
    </section>
  );
}
