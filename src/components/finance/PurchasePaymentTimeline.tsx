import { useEffect, useRef, useState } from 'react';
import type { FormEvent, RefObject } from 'react';
import { CalendarClock, Check, Info, ListChecks, MoreHorizontal, Pencil, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import {
  BILLING_CYCLES_KEY,
  buildPaymentTimeline,
  buildPurchaseSchedule,
  DEFAULT_BILLING_CYCLE_SETTINGS,
  EMPTY_PAYMENT_CHECKER_ENTRIES,
  formatCountdown,
  formatDateRange,
  formatShortDate,
  normalizeBillingCycleSettings,
  normalizePaymentCheckerEntries,
  ordinalDay,
  PAYMENT_CHECKER_KEY,
  PAYMENT_METHOD_LABELS,
  summarizePurchaseSchedule,
  todayLocalIso,
  toggleInstallmentCharged,
  toggleInstallmentPaid,
} from '@/src/utils/purchasePaymentTimeline';
import type {
  BillingCycleSettings,
  PaymentBatch,
  PaymentCheckerEntry,
  PaymentEvent,
  PaymentTimelineMonth,
  PurchasePaymentMethod,
  SpayLaterCycleMode,
} from '@/src/utils/purchasePaymentTimeline';
import './purchase-payment-timeline.css';

const money = (n: number) => `RM${n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function formatShortMonthYear(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  if (!year || !month) return monthKey;
  return new Intl.DateTimeFormat('en-MY', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

interface PurchasePaymentTimelineProps {
  todayIso?: string;
}

interface EntryDraft {
  name: string;
  price: string;
  purchasedOn: string;
  paymentMethod: PurchasePaymentMethod;
  installmentMonths: string;
  note: string;
}

function createEmptyEntryDraft(todayIso: string): EntryDraft {
  return {
    name: '',
    price: '',
    purchasedOn: todayIso,
    paymentMethod: 'spaylater_cc',
    installmentMonths: '1',
    note: '',
  };
}

function entryToDraft(entry: PaymentCheckerEntry): EntryDraft {
  return {
    name: entry.name,
    price: String(entry.price),
    purchasedOn: entry.purchasedOn,
    paymentMethod: entry.paymentMethod,
    installmentMonths: String(entry.installmentMonths ?? 1),
    note: entry.note ?? '',
  };
}

function buildUpdatedEntriesList(
  current: PaymentCheckerEntry[],
  draft: EntryDraft,
  editingId: string | null,
): { ok: true; entries: PaymentCheckerEntry[] } | { ok: false; error: string } {
  const amount = Number(draft.price);
  if (!draft.name.trim() || !draft.purchasedOn || !Number.isFinite(amount) || amount <= 0 || amount > 999999999.99) {
    return { ok: false, error: 'Enter a name, purchase date, and amount greater than RM0.' };
  }
  const supportsInstallments = draft.paymentMethod !== 'cash';
  const parsedMonths = supportsInstallments
    ? Math.max(1, Math.min(60, Math.round(Number(draft.installmentMonths) || 1)))
    : 1;
  const nextMonths = draft.paymentMethod !== 'cash' && parsedMonths > 1 ? parsedMonths : undefined;
  const maxMonths = nextMonths ?? 1;
  const trimmedNote = draft.note.trim() || undefined;
  const id = editingId ?? crypto.randomUUID();

  const entries = editingId
    ? current.map(item => {
      if (item.id !== id) return item;
      const prunedPaid = !nextMonths || !item.paidInstallments
        ? undefined
        : item.paidInstallments.filter(n => n >= 1 && n <= nextMonths);
      const prunedCharged = draft.paymentMethod !== 'spaylater_cc' || !item.chargedInstallments
        ? undefined
        : item.chargedInstallments.filter(n => n >= 1 && n <= maxMonths);
      return {
        ...item,
        name: draft.name.trim(),
        price: amount,
        purchasedOn: draft.purchasedOn,
        paymentMethod: draft.paymentMethod,
        installmentMonths: nextMonths,
        paidInstallments: prunedPaid?.length ? prunedPaid : undefined,
        chargedInstallments: prunedCharged?.length ? prunedCharged : undefined,
        note: trimmedNote,
      };
    })
    : [...current, {
      id,
      name: draft.name.trim(),
      price: amount,
      purchasedOn: draft.purchasedOn,
      paymentMethod: draft.paymentMethod,
      ...(nextMonths ? { installmentMonths: nextMonths } : {}),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    }];

  return { ok: true, entries };
}

function getEntryProgressSummary(entry: PaymentCheckerEntry, todayIso: string): {
  label: string;
  tone: 'done' | 'progress' | 'planned' | 'active';
} {
  const count = entry.paymentMethod === 'cash'
    ? 1
    : Math.max(1, Math.min(60, Math.round(entry.installmentMonths ?? 1)));
  const paidCount = entry.paid === true
    ? count
    : new Set((entry.paidInstallments ?? []).filter(n => n >= 1 && n <= count)).size;
  if (paidCount >= count) {
    return { label: 'Completed', tone: 'done' };
  }
  if (count > 1 && paidCount > 0) {
    return { label: `${paidCount}/${count} paid`, tone: 'progress' };
  }
  if (entry.purchasedOn > todayIso) {
    return { label: 'Planned', tone: 'planned' };
  }
  return { label: 'Unpaid', tone: 'active' };
}

function EntryDraftFormFields({
  draft,
  setDraft,
  settings,
  nameInputRef,
  message,
}: {
  draft: EntryDraft;
  setDraft: (updater: (curr: EntryDraft) => EntryDraft) => void;
  settings: BillingCycleSettings;
  nameInputRef?: RefObject<HTMLInputElement | null>;
  message?: string;
}) {
  const supportsInstallments = draft.paymentMethod !== 'cash';
  const parsedDraftPrice = Number(draft.price);
  const parsedDraftMonths = supportsInstallments
    ? Math.max(1, Math.min(60, Math.round(Number(draft.installmentMonths) || 1)))
    : 1;

  const schedulePreview = draft.purchasedOn && draft.price !== '' && Number.isFinite(parsedDraftPrice) && parsedDraftPrice > 0
    ? summarizePurchaseSchedule(
      {
        id: '__draft__',
        name: draft.name || 'Check item',
        price: parsedDraftPrice,
        purchasedOn: draft.purchasedOn,
        paymentMethod: draft.paymentMethod,
        installmentMonths: parsedDraftMonths > 1 ? parsedDraftMonths : undefined,
      },
      settings,
    )
    : null;

  return (
    <>
      <div className="ui-fields">
        <label className="work-log-field">
          <span>Item name</span>
          <input
            ref={nameInputRef}
            value={draft.name}
            maxLength={200}
            required
            placeholder="e.g. AirPods, Shopee order"
            onChange={e => {
              const val = e.currentTarget.value;
              setDraft(curr => ({ ...curr, name: val }));
            }}
          />
        </label>

        <label className="work-log-field">
          <span>Amount (RM)</span>
          <input
            type="number"
            min="0.01"
            max="999999999.99"
            step="0.01"
            required
            value={draft.price}
            onChange={e => {
              const val = e.currentTarget.value;
              setDraft(curr => ({ ...curr, price: val }));
            }}
          />
        </label>

        <label className="work-log-field">
          <span>Purchase date</span>
          <input
            type="date"
            required
            value={draft.purchasedOn}
            onChange={e => {
              const val = e.currentTarget.value;
              setDraft(curr => ({ ...curr, purchasedOn: val }));
            }}
          />
        </label>

        <label className="work-log-field">
          <span>Payment method</span>
          <select
            aria-label="Payment method"
            value={draft.paymentMethod}
            onChange={e => {
              const val = e.currentTarget.value as PurchasePaymentMethod;
              setDraft(curr => ({ ...curr, paymentMethod: val }));
            }}
          >
            <option value="spaylater_cc">{PAYMENT_METHOD_LABELS.spaylater_cc}</option>
            <option value="spaylater">{PAYMENT_METHOD_LABELS.spaylater}</option>
            <option value="credit_card">{PAYMENT_METHOD_LABELS.credit_card}</option>
            <option value="cash">{PAYMENT_METHOD_LABELS.cash}</option>
          </select>
        </label>

        {supportsInstallments && (
          <div className="work-log-field">
            <span>Installments (months)</span>
            <div className="purchase-installment-presets">
              {[1, 3, 6, 12].map(m => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={parsedDraftMonths === m}
                  className={parsedDraftMonths === m ? 'preset-chip preset-chip-active' : 'preset-chip'}
                  onClick={() => setDraft(curr => ({ ...curr, installmentMonths: String(m) }))}
                >
                  {m === 1 ? '1x (Full)' : `${m}m`}
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={60}
                step={1}
                aria-label="Installment months"
                className="purchase-installment-months-input"
                value={draft.installmentMonths}
                onChange={e => {
                  const val = e.currentTarget.value;
                  setDraft(curr => ({ ...curr, installmentMonths: val }));
                }}
              />
            </div>
          </div>
        )}

        {schedulePreview?.firstDueDate && (
          <div className="purchase-schedule-preview" aria-live="polite">
            <span className="purchase-schedule-preview-title">Payment schedule preview</span>
            {draft.paymentMethod === 'spaylater_cc' && schedulePreview.spayDueDate && (
              <span>
                SPayLater due <strong>{formatShortDate(schedulePreview.spayDueDate)}</strong>
                {schedulePreview.transferWindow ? ` (charge to CC ${formatDateRange(schedulePreview.transferWindow.start, schedulePreview.transferWindow.end)})` : ''}
              </span>
            )}
            {schedulePreview.statementDate && (
              <span>
                CC statement <strong>{formatShortDate(schedulePreview.statementDate)}</strong> → Cash due <strong>{formatShortDate(schedulePreview.firstDueDate)}</strong>
              </span>
            )}
            {!schedulePreview.statementDate && (
              <span>
                {draft.paymentMethod === 'cash' ? 'Paid on ' : 'Due '}
                <strong>{formatShortDate(schedulePreview.firstDueDate)}</strong>
              </span>
            )}
            {schedulePreview.count > 1 && schedulePreview.installmentAmount !== undefined && (
              <span>
                {schedulePreview.count} monthly payments (~{money(schedulePreview.installmentAmount)}/mo, {formatShortDate(schedulePreview.firstDueDate)} – {formatShortDate(schedulePreview.lastDueDate!)})
              </span>
            )}
          </div>
        )}

        <label className="work-log-field">
          <span>Note (optional)</span>
          <textarea
            rows={2}
            maxLength={500}
            value={draft.note}
            placeholder="e.g. Checking before buying"
            onChange={e => {
              const val = e.currentTarget.value;
              setDraft(curr => ({ ...curr, note: val }));
            }}
          />
        </label>
      </div>
      {message && <p className="ppt-form-status" role="status">{message}</p>}
    </>
  );
}

type MetaChipTone = 'subtle' | 'amber' | 'cash' | 'done';

function MetaChip({
  label,
  value,
  tone = 'subtle',
}: {
  label?: string;
  value: string;
  tone?: MetaChipTone;
}) {
  return (
    <span className={`ppt-meta-chip is-${tone}`}>
      {label && <span className="ppt-meta-chip-label">{label}</span>}
      <strong className="ppt-meta-chip-value">{value}</strong>
    </span>
  );
}

function EventMetaChips({
  event,
  showStatement,
  showMethodTag,
}: {
  event: PaymentEvent;
  showStatement: boolean;
  showMethodTag: boolean;
}) {
  const boughtText = `Bought ${formatShortDate(event.purchasedOn)}`;

  if (event.paymentMethod === 'spaylater_cc') {
    return (
      <div className="ppt-meta-flow">
        {event.charged && <MetaChip value="✓ Charged" tone="done" />}
        {showStatement && event.statementDate && (
          <span className="ppt-meta-text">Statement {formatShortDate(event.statementDate)}</span>
        )}
        <span className="ppt-meta-text">{boughtText}</span>
      </div>
    );
  }

  if (event.paymentMethod === 'credit_card') {
    return (
      <div className="ppt-meta-flow">
        {showStatement && event.statementDate && (
          <span className="ppt-meta-text">Statement {formatShortDate(event.statementDate)}</span>
        )}
        {showMethodTag && <span className="ppt-meta-text">Direct CC</span>}
        <span className="ppt-meta-text">{boughtText}</span>
      </div>
    );
  }

  return (
    <div className="ppt-meta-flow">
      <span className="ppt-meta-text">{boughtText}</span>
      {showMethodTag && (
        <span className="ppt-meta-text">
          {event.paymentMethod === 'spaylater' ? 'SPayLater Direct' : 'Cash / Bank'}
        </span>
      )}
    </div>
  );
}

function TransferTooltipContent({ batch }: { batch: PaymentBatch }) {
  const statementDate = batch.events[0]?.statementDate;
  return (
    <div className="ppt-tip-card is-transfer">
      <div className="ppt-tip-head">
        <span className="ppt-tip-dot is-amber" aria-hidden="true" />
        <strong>SPayLater → Credit Card</strong>
      </div>
      <div className="ppt-tip-body">
        <div className="ppt-tip-step">
          <span className="ppt-tip-step-num is-amber" aria-hidden="true">1</span>
          <span>
            Please pay SPayLater with your CC by{' '}
            <strong className="ppt-tip-date is-amber">{formatShortDate(batch.dueDate)}</strong>.
          </span>
        </div>
        {(statementDate || batch.cashDueDate) && (
          <div className="ppt-tip-step">
            <span className="ppt-tip-step-num is-cash" aria-hidden="true">2</span>
            <span>
              {statementDate && batch.cashDueDate ? (
                <>
                  This CC amount moves to your{' '}
                  <strong className="ppt-tip-date is-neutral">{formatShortDate(statementDate)}</strong>{' '}
                  statement and will actually be paid by{' '}
                  <strong className="ppt-tip-date is-cash">{formatShortDate(batch.cashDueDate)}</strong>.
                </>
              ) : batch.cashDueDate ? (
                <>
                  This CC amount will actually be paid by{' '}
                  <strong className="ppt-tip-date is-cash">{formatShortDate(batch.cashDueDate)}</strong>.
                </>
              ) : (
                <>
                  This CC amount moves to your{' '}
                  <strong className="ppt-tip-date is-neutral">{formatShortDate(statementDate!)}</strong>{' '}
                  statement.
                </>
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function CashBatchTooltipContent({ batch }: { batch: PaymentBatch }) {
  const statementDate = batch.channel === 'credit_card' ? batch.events[0]?.statementDate : undefined;
  return (
    <div className="ppt-tip-card is-cash">
      <div className="ppt-tip-head">
        <span className="ppt-tip-dot is-cash" aria-hidden="true" />
        <strong>{batch.title}</strong>
      </div>
      <div className="ppt-tip-body">
        <div className="ppt-tip-step">
          <span>
            {batch.channel === 'cash' ? (
              <>
                Paid on <strong className="ppt-tip-date is-cash">{formatShortDate(batch.dueDate)}</strong> via Cash / Bank.
              </>
            ) : statementDate ? (
              <>
                This bill was created from your{' '}
                <strong className="ppt-tip-date is-neutral">{formatShortDate(statementDate)}</strong>{' '}
                statement. Please pay the actual bill amount by{' '}
                <strong className="ppt-tip-date is-cash">{formatShortDate(batch.dueDate)}</strong>.
              </>
            ) : (
              <>
                Please pay the actual bill amount by{' '}
                <strong className="ppt-tip-date is-cash">{formatShortDate(batch.dueDate)}</strong>.
              </>
            )}
          </span>
        </div>
      </div>
      {batch.channel === 'spaylater' && (
        <div className="ppt-tip-foot">
          <span>Direct payment to SPayLater</span>
        </div>
      )}
    </div>
  );
}

function ActionCheckButton({
  variant,
  checked,
  disabled,
  inertVisual,
  ariaLabel,
  title,
  onClick,
}: {
  variant: 'charge' | 'pay';
  checked: boolean;
  disabled?: boolean;
  inertVisual?: boolean;
  ariaLabel: string;
  title: string;
  onClick: () => void;
}) {
  if (inertVisual) {
    return (
      <span
        className={`ppt-action-toggle is-${variant} ${checked ? 'is-checked' : ''}`}
        aria-hidden="true"
      >
        <span className="ppt-action-pill">
          <Check size={12} strokeWidth={2.7} aria-hidden="true" />
        </span>
      </span>
    );
  }
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      className={`ppt-action-toggle is-${variant} ${checked ? 'is-checked' : ''}`}
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
    >
      <span className="ppt-action-pill">
        <Check size={12} strokeWidth={checked ? 2.7 : 2.3} aria-hidden="true" />
      </span>
    </button>
  );
}

function RowActionsMenu({
  menuId,
  entry,
  openMenuId,
  setOpenMenuId,
  onEditEntry,
  onDeleteEntry,
}: {
  menuId: string;
  entry: PaymentCheckerEntry;
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  onEditEntry: (entry: PaymentCheckerEntry) => void;
  onDeleteEntry: (entry: PaymentCheckerEntry) => void;
}) {
  const isOpen = openMenuId === menuId;
  const count = entry.paymentMethod === 'cash' ? 1 : Math.max(1, Math.round(entry.installmentMonths ?? 1));
  const deleteLabel = count > 1 ? `Delete all ${count} installments` : 'Delete entire purchase';

  return (
    <div className="ppt-menu-wrap" data-ppt-menu-root="true">
      <button
        type="button"
        className="ppt-menu-trigger"
        aria-label={`Actions for ${entry.name}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setOpenMenuId(isOpen ? null : menuId)}
      >
        <MoreHorizontal size={15} aria-hidden="true" />
      </button>
      {isOpen && (
        <div className="ppt-menu-popover" role="menu" aria-label={`Actions for ${entry.name}`}>
          <button
            type="button"
            role="menuitem"
            className="ppt-menu-item"
            onClick={() => {
              setOpenMenuId(null);
              onEditEntry(entry);
            }}
          >
            <Pencil size={13} aria-hidden="true" />
            <span>Edit purchase plan</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="ppt-menu-item ppt-menu-item-danger"
            onClick={() => {
              setOpenMenuId(null);
              onDeleteEntry(entry);
            }}
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>{deleteLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
}

type LeavingEntry =
  | {
    key: string;
    scope: 'month';
    monthKey: string;
    month: PaymentTimelineMonth;
  }
  | {
    key: string;
    scope: 'batch';
    monthKey: string;
    insertIndex: number;
    batch: PaymentBatch;
  }
  | {
    key: string;
    scope: 'row';
    monthKey: string;
    batchId: string;
    insertIndex: number;
    event: PaymentEvent;
  };

const LEAVE_DURATION_MS = 500;
const JUST_CHECKED_DURATION_MS = 380;

function mergeRowsWithLeaving(
  events: PaymentEvent[],
  leavingRows: Array<Extract<LeavingEntry, { scope: 'row' }>>,
): Array<{ type: 'active'; event: PaymentEvent } | { type: 'leaving'; key: string; event: PaymentEvent }> {
  const result: Array<{ type: 'active'; event: PaymentEvent } | { type: 'leaving'; key: string; event: PaymentEvent }> = events.map(event => ({
    type: 'active',
    event,
  }));
  const sortedLeaving = leavingRows
    .filter(item => !events.some(event => event.id === item.event.id))
    .slice()
    .sort((a, b) => a.insertIndex - b.insertIndex);
  for (const item of sortedLeaving) {
    const idx = Math.max(0, Math.min(result.length, item.insertIndex));
    result.splice(idx, 0, { type: 'leaving', key: item.key, event: item.event });
  }
  return result;
}

function mergeBatchesWithLeaving(
  batches: PaymentBatch[],
  leavingBatches: Array<Extract<LeavingEntry, { scope: 'batch' }>>,
): Array<{ type: 'active'; batch: PaymentBatch } | { type: 'leaving'; key: string; batch: PaymentBatch }> {
  const result: Array<{ type: 'active'; batch: PaymentBatch } | { type: 'leaving'; key: string; batch: PaymentBatch }> = batches.map(batch => ({
    type: 'active',
    batch,
  }));
  const sortedLeaving = leavingBatches
    .filter(item => !batches.some(batch => batch.id === item.batch.id))
    .slice()
    .sort((a, b) => a.insertIndex - b.insertIndex);
  for (const item of sortedLeaving) {
    const idx = Math.max(0, Math.min(result.length, item.insertIndex));
    result.splice(idx, 0, { type: 'leaving', key: item.key, batch: item.batch });
  }
  return result;
}

function EventRowBody({
  variant,
  event,
  checked,
  disabled,
  inertVisual,
  showStatement,
  showMethodTag,
  ariaLabel,
  title,
  sourceEntry,
  openMenuId,
  setOpenMenuId,
  onToggle,
  onEditEntry,
  onDeleteEntry,
}: {
  variant: 'charge' | 'pay';
  event: PaymentEvent;
  checked: boolean;
  disabled?: boolean;
  inertVisual?: boolean;
  showStatement: boolean;
  showMethodTag: boolean;
  ariaLabel: string;
  title: string;
  sourceEntry?: PaymentCheckerEntry;
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  onToggle: () => void;
  onEditEntry: (entry: PaymentCheckerEntry) => void;
  onDeleteEntry: (entry: PaymentCheckerEntry) => void;
}) {
  return (
    <>
      <div className="ppt-event-left">
        <ActionCheckButton
          variant={variant}
          checked={checked}
          disabled={disabled}
          inertVisual={inertVisual}
          ariaLabel={ariaLabel}
          title={title}
          onClick={onToggle}
        />
        <div className="ppt-event-info">
          <div className="ppt-event-name-row">
            <span className="ppt-event-name">{event.itemName}</span>
            {event.installmentCount > 1 && (
              <span className="ppt-pill ppt-pill-installment">
                {event.installmentIndex}/{event.installmentCount}
              </span>
            )}
            {event.isPlannedFuturePurchase && (
              <span className="ppt-pill ppt-pill-planned">Planned</span>
            )}
          </div>
          <EventMetaChips event={event} showStatement={showStatement} showMethodTag={showMethodTag} />
          {event.itemNote && <p className="ppt-event-note">{event.itemNote}</p>}
        </div>
      </div>
      <div className="ppt-event-right">
        <strong className="ppt-event-amount">{money(event.amount)}</strong>
        {!inertVisual && sourceEntry && (
          <RowActionsMenu
            menuId={event.id}
            entry={sourceEntry}
            openMenuId={openMenuId}
            setOpenMenuId={setOpenMenuId}
            onEditEntry={onEditEntry}
            onDeleteEntry={onDeleteEntry}
          />
        )}
      </div>
    </>
  );
}

function TransferStrip({
  batch,
  isNextStep,
  isLeavingBatch = false,
  leavingRows = [],
  justCheckedIds,
  entriesById,
  openMenuId,
  setOpenMenuId,
  onToggleCharged,
  onEditEntry,
  onDeleteEntry,
}: {
  batch: PaymentBatch;
  isNextStep: boolean;
  isLeavingBatch?: boolean;
  leavingRows?: Array<Extract<LeavingEntry, { scope: 'row' }>>;
  justCheckedIds?: Set<string>;
  entriesById: Map<string, PaymentCheckerEntry>;
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  onToggleCharged: (event: PaymentEvent, charged: boolean) => void;
  onEditEntry: (entry: PaymentCheckerEntry) => void;
  onDeleteEntry: (entry: PaymentCheckerEntry) => void;
}) {
  const dateDisplay = batch.windowStartDate
    ? formatDateRange(batch.windowStartDate, batch.dueDate)
    : formatShortDate(batch.dueDate);

  const badgeLabel = batch.allCharged || isLeavingBatch
    ? 'Charged'
    : batch.isOverdue
      ? 'Overdue'
      : 'No cash yet';

  const badgeClass = batch.allCharged || isLeavingBatch
    ? 'is-paid'
    : batch.isOverdue
      ? 'is-overdue'
      : 'is-transfer';

  const itemCountLabel = `${batch.events.length} ${batch.events.length === 1 ? 'item' : 'items'}`;
  const rows = isLeavingBatch
    ? batch.events.map(event => ({ type: 'active' as const, event }))
    : mergeRowsWithLeaving(batch.events, leavingRows);

  const stripContent = (
    <div className={`ppt-transfer-strip ppt-transfer-strip-multi ${batch.isOverdue && !isLeavingBatch ? 'is-overdue' : ''} ${isNextStep && !isLeavingBatch ? 'is-next-step' : ''} ${isLeavingBatch ? 'ppt-leave-card is-leave-transfer' : ''}`}>
      <div className="ppt-transfer-strip-head">
        <div className="ppt-transfer-strip-top">
          <strong className="ppt-batch-date">{dateDisplay}</strong>
          <span className={`ppt-badge ${badgeClass}`}>{badgeLabel}</span>
          {!isLeavingBatch && (
            <InfoTooltip
              className="ppt-info-tip"
              prefer="below"
              label={`Transfer schedule for ${dateDisplay}`}
              trigger={<Info size={14} aria-hidden="true" />}
              explanation={<TransferTooltipContent batch={batch} />}
            />
          )}
        </div>
        <div className="ppt-transfer-strip-total">
          <strong>{money(batch.totalAmount)}</strong>
          <small>
            {itemCountLabel}
            {!batch.allCharged && !isLeavingBatch && batch.unchargedAmount !== batch.totalAmount
              ? `, ${money(batch.unchargedAmount)} uncharged`
              : ''}
          </small>
        </div>
      </div>
      <ul className="ppt-event-list">
        {rows.map(row => {
          const event = row.event;
          const rowIsLeaving = row.type === 'leaving' || isLeavingBatch;
          const isChecked = rowIsLeaving ? true : event.charged;
          const justChecked = row.type === 'active' && justCheckedIds?.has(event.id);
          const sourceEntry = entriesById.get(event.itemId);
          const body = (
            <EventRowBody
              variant="charge"
              event={event}
              checked={isChecked}
              disabled={!rowIsLeaving && event.paid}
              inertVisual={rowIsLeaving}
              showStatement={false}
              showMethodTag={false}
              ariaLabel={`Mark ${event.itemName} payment ${event.installmentIndex} of ${event.installmentCount} as charged to card`}
              title={
                event.paid
                  ? 'Undo cash payment first to undo card charge'
                  : event.charged
                    ? 'Charged to card (click to undo)'
                    : 'Mark charged to card'
              }
              sourceEntry={sourceEntry}
              openMenuId={openMenuId}
              setOpenMenuId={setOpenMenuId}
              onToggle={() => onToggleCharged(event, !event.charged)}
              onEditEntry={onEditEntry}
              onDeleteEntry={onDeleteEntry}
            />
          );
          if (row.type === 'leaving') {
            return (
              <li key={row.key} className="ppt-event-row ppt-transfer-row is-leaving is-leave-transfer" aria-hidden="true">
                <div className="ppt-leave-inner ppt-leave-row-inner">
                  <div className="ppt-leave-row-slide">{body}</div>
                </div>
              </li>
            );
          }
          return (
            <li
              key={event.id}
              className={`ppt-event-row ppt-transfer-row ${event.charged && !isLeavingBatch ? 'is-paid' : ''} ${justChecked ? 'is-just-checked is-leave-transfer' : ''}`}
            >
              {body}
            </li>
          );
        })}
      </ul>
    </div>
  );

  if (isLeavingBatch) {
    return (
      <article className="ppt-batch ppt-batch-transfer is-leaving" aria-hidden="true">
        <div className="ppt-leave-inner">{stripContent}</div>
      </article>
    );
  }

  return (
    <article className={`ppt-batch ppt-batch-transfer ${batch.allCharged ? 'is-paid' : ''}`}>
      {stripContent}
    </article>
  );
}

function CashBatchCard({
  batch,
  isNextStep,
  isLeavingBatch = false,
  leavingRows = [],
  justCheckedIds,
  entriesById,
  openMenuId,
  setOpenMenuId,
  onToggleInstallmentPaid,
  onEditEntry,
  onDeleteEntry,
}: {
  batch: PaymentBatch;
  isNextStep: boolean;
  isLeavingBatch?: boolean;
  leavingRows?: Array<Extract<LeavingEntry, { scope: 'row' }>>;
  justCheckedIds?: Set<string>;
  entriesById: Map<string, PaymentCheckerEntry>;
  openMenuId: string | null;
  setOpenMenuId: (id: string | null) => void;
  onToggleInstallmentPaid: (event: PaymentEvent, paid: boolean) => void;
  onEditEntry: (entry: PaymentCheckerEntry) => void;
  onDeleteEntry: (entry: PaymentCheckerEntry) => void;
}) {
  const badgeLabel = batch.allPaid || isLeavingBatch
    ? 'Paid'
    : batch.isOverdue
      ? 'Overdue'
      : 'Cash due';

  const badgeClass = batch.allPaid || isLeavingBatch
    ? 'is-paid'
    : batch.isOverdue
      ? 'is-overdue'
      : 'is-due';

  const isMixedCcBatch = batch.channel === 'credit_card'
    && batch.events.some(e => e.paymentMethod === 'spaylater_cc')
    && batch.events.some(e => e.paymentMethod === 'credit_card');

  const itemCountLabel = `${batch.events.length} ${batch.events.length === 1 ? 'item' : 'items'}`;

  const isBillDue = batch.channel === 'credit_card' || batch.channel === 'spaylater';
  const billMonthSource = batch.events[0]?.statementDate
    ? batch.events[0].statementDate.slice(0, 7)
    : batch.monthKey;
  const billMonthLabel = formatShortMonthYear(billMonthSource);
  const dueDateDisplay = isBillDue ? `< ${formatShortDate(batch.dueDate)}` : formatShortDate(batch.dueDate);
  const fusedBadgeLabel = isBillDue ? `${badgeLabel} (${billMonthLabel} bill)` : badgeLabel;
  const rows = isLeavingBatch
    ? batch.events.map(event => ({ type: 'active' as const, event }))
    : mergeRowsWithLeaving(batch.events, leavingRows);

  const cardContent = (
    <div className={`ppt-batch-card ${badgeClass} ${isNextStep && !isLeavingBatch ? 'is-next-step' : ''} ${isLeavingBatch ? 'ppt-leave-card is-leave-cash' : ''}`}>
      <header className="ppt-batch-header">
        <div className="ppt-batch-date-row">
          <strong className="ppt-batch-date">{dueDateDisplay}</strong>
          <span className={`ppt-badge ${badgeClass}`}>{fusedBadgeLabel}</span>
          {!isLeavingBatch && (
            <InfoTooltip
              className="ppt-info-tip"
              prefer="below"
              label={`${batch.title} details for ${formatShortDate(batch.dueDate)}`}
              trigger={<Info size={14} aria-hidden="true" />}
              explanation={<CashBatchTooltipContent batch={batch} />}
            />
          )}
        </div>
        <div className="ppt-batch-total">
          <strong>{money(batch.totalAmount)}</strong>
          <small>
            {itemCountLabel}
            {!batch.allPaid && !isLeavingBatch && batch.unpaidAmount !== batch.totalAmount ? `, ${money(batch.unpaidAmount)} unpaid` : ''}
          </small>
        </div>
      </header>

      <ul className="ppt-event-list">
        {rows.map(row => {
          const event = row.event;
          const rowIsLeaving = row.type === 'leaving' || isLeavingBatch;
          const isChecked = rowIsLeaving ? true : event.paid;
          const justChecked = row.type === 'active' && justCheckedIds?.has(event.id);
          const sourceEntry = entriesById.get(event.itemId);
          const pendingCharge = event.paymentMethod === 'spaylater_cc' && !event.charged && !event.paid;
          const body = (
            <EventRowBody
              variant="pay"
              event={event}
              checked={isChecked}
              inertVisual={rowIsLeaving}
              showStatement={false}
              showMethodTag={isMixedCcBatch}
              ariaLabel={`Mark ${event.itemName} payment ${event.installmentIndex} of ${event.installmentCount} as paid`}
              title={
                event.paid
                  ? 'Paid (click to undo)'
                  : pendingCharge
                    ? 'Mark paid (not yet marked as charged to Credit Card)'
                    : 'Mark paid'
              }
              sourceEntry={sourceEntry}
              openMenuId={openMenuId}
              setOpenMenuId={setOpenMenuId}
              onToggle={() => onToggleInstallmentPaid(event, !event.paid)}
              onEditEntry={onEditEntry}
              onDeleteEntry={onDeleteEntry}
            />
          );
          if (row.type === 'leaving') {
            return (
              <li key={row.key} className="ppt-event-row is-leaving is-leave-cash" aria-hidden="true">
                <div className="ppt-leave-inner ppt-leave-row-inner">
                  <div className="ppt-leave-row-slide">{body}</div>
                </div>
              </li>
            );
          }
          return (
            <li
              key={event.id}
              className={`ppt-event-row ${event.paid && !isLeavingBatch ? 'is-paid' : ''} ${justChecked ? 'is-just-checked is-leave-cash' : ''}`}
            >
              {body}
            </li>
          );
        })}
      </ul>
    </div>
  );

  if (isLeavingBatch) {
    return (
      <article className="ppt-batch ppt-batch-cash is-leaving" aria-hidden="true">
        <div className="ppt-leave-inner">{cardContent}</div>
      </article>
    );
  }

  return (
    <article className={`ppt-batch ppt-batch-cash ${batch.allPaid ? 'is-paid' : ''}`}>
      {cardContent}
    </article>
  );
}

export function PurchasePaymentTimeline({ todayIso }: PurchasePaymentTimelineProps) {
  const [entries, setEntries] = useLocalStorage(
    PAYMENT_CHECKER_KEY,
    EMPTY_PAYMENT_CHECKER_ENTRIES,
    normalizePaymentCheckerEntries,
  );
  const [settings, setSettings] = useLocalStorage(
    BILLING_CYCLES_KEY,
    DEFAULT_BILLING_CYCLE_SETTINGS,
    normalizeBillingCycleSettings,
  );

  const effectiveToday = todayIso ?? todayLocalIso();

  const [methodFilter, setMethodFilter] = useState<PurchasePaymentMethod | 'all'>('all');
  const [includePaid, setIncludePaid] = useState(false);
  const [includeTransfers, setIncludeTransfers] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [leavingEntries, setLeavingEntries] = useState<LeavingEntry[]>([]);
  const [justCheckedIds, setJustCheckedIds] = useState<Set<string>>(() => new Set());
  const animTimersRef = useRef<number[]>([]);
  const leaveSeqRef = useRef(0);

  useEffect(() => {
    const timers = animTimersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
      timers.length = 0;
    };
  }, []);

  function clearLeavingAnimations() {
    for (const id of animTimersRef.current) window.clearTimeout(id);
    animTimersRef.current.length = 0;
    setLeavingEntries([]);
    setJustCheckedIds(new Set());
  }

  // Add/Edit checker item drawer state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDraft, setFormDraft] = useState<EntryDraft>(() => createEmptyEntryDraft(effectiveToday));
  const [formMessage, setFormMessage] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Manage all added items drawer state
  const [manageOpen, setManageOpen] = useState(false);
  const [manageQuery, setManageQuery] = useState('');
  const [manageEditingId, setManageEditingId] = useState<string | null>(null);
  const [manageDraft, setManageDraft] = useState<EntryDraft>(() => createEmptyEntryDraft(effectiveToday));
  const [manageMessage, setManageMessage] = useState('');
  const [savingManage, setSavingManage] = useState(false);

  // Billing cycle settings drawer state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftSettings, setDraftSettings] = useState<BillingCycleSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (formOpen) nameInputRef.current?.focus();
  }, [formOpen, editingId]);

  useEffect(() => {
    if (!openMenuId) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest('[data-ppt-menu-root="true"]')) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  const entriesById = new Map(entries.map(entry => [entry.id, entry]));
  const summary = buildPaymentTimeline(entries, settings, {
    todayIso: effectiveToday,
    includePaid,
    includeTransfers,
    methodFilter,
    monthFilter: selectedMonth,
  });

  const activeMonthFilter = selectedMonth && summary.monthlyBars.some(b => b.monthKey === selectedMonth)
    ? selectedMonth
    : null;

  const maxBarCash = Math.max(1, ...summary.monthlyBars.map(b => b.cashDueTotal));

  function resetForm() {
    setEditingId(null);
    setFormDraft(createEmptyEntryDraft(effectiveToday));
    setFormMessage('');
    setFormOpen(false);
  }

  function openAddForm() {
    setEditingId(null);
    setFormDraft(createEmptyEntryDraft(effectiveToday));
    setFormMessage('');
    setFormOpen(true);
  }

  function openEditForm(entry: PaymentCheckerEntry) {
    setEditingId(entry.id);
    setFormDraft(entryToDraft(entry));
    setFormMessage('');
    setFormOpen(true);
  }

  async function saveEntry(event: FormEvent) {
    event.preventDefault();
    if (savingEntry) return;
    const built = buildUpdatedEntriesList(entries, formDraft, editingId);
    if (!built.ok) {
      setFormMessage(built.error);
      return;
    }
    setSavingEntry(true);
    try {
      clearLeavingAnimations();
      const saved = await setEntries(current => {
        const res = buildUpdatedEntriesList(current, formDraft, editingId);
        return res.ok ? res.entries : current;
      });
      if (saved !== false) resetForm();
      else setFormMessage('Saving will retry; check the storage status above.');
    } finally {
      setSavingEntry(false);
    }
  }

  function openManageDrawer() {
    setManageQuery('');
    setManageEditingId(null);
    setManageMessage('');
    setManageOpen(true);
  }

  function closeManageDrawer() {
    setManageEditingId(null);
    setManageMessage('');
    setManageOpen(false);
  }

  function startManageEdit(entry: PaymentCheckerEntry) {
    setManageEditingId(entry.id);
    setManageDraft(entryToDraft(entry));
    setManageMessage('');
  }

  function cancelManageEdit() {
    setManageEditingId(null);
    setManageMessage('');
  }

  async function saveManageEdit(event: FormEvent) {
    event.preventDefault();
    if (savingManage || !manageEditingId) return;
    const built = buildUpdatedEntriesList(entries, manageDraft, manageEditingId);
    if (!built.ok) {
      setManageMessage(built.error);
      return;
    }
    setSavingManage(true);
    try {
      clearLeavingAnimations();
      const saved = await setEntries(current => {
        const res = buildUpdatedEntriesList(current, manageDraft, manageEditingId);
        return res.ok ? res.entries : current;
      });
      if (saved !== false) {
        setManageEditingId(null);
        setManageMessage('');
      } else {
        setManageMessage('Saving will retry; check the storage status above.');
      }
    } finally {
      setSavingManage(false);
    }
  }

  function triggerCompletionAnimation(targetEvent: PaymentEvent) {
    if (
      typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    if (includePaid) {
      setJustCheckedIds(curr => {
        const next = new Set(curr);
        next.add(targetEvent.id);
        return next;
      });
      const timerId = window.setTimeout(() => {
        setJustCheckedIds(curr => {
          if (!curr.has(targetEvent.id)) return curr;
          const next = new Set(curr);
          next.delete(targetEvent.id);
          return next;
        });
      }, JUST_CHECKED_DURATION_MS);
      animTimersRef.current.push(timerId);
      return;
    }

    let createdEntry: LeavingEntry | null = null;
    for (const month of summary.months) {
      for (let batchIndex = 0; batchIndex < month.batches.length; batchIndex += 1) {
        const batch = month.batches[batchIndex];
        const eventIndex = batch.events.findIndex(e => e.id === targetEvent.id);
        if (eventIndex === -1) continue;

        leaveSeqRef.current += 1;
        const key = `leave:${targetEvent.id}:${leaveSeqRef.current}`;
        if (batch.events.length > 1) {
          createdEntry = {
            key,
            scope: 'row',
            monthKey: month.monthKey,
            batchId: batch.id,
            insertIndex: eventIndex,
            event: targetEvent,
          };
        } else if (month.batches.length > 1) {
          createdEntry = {
            key,
            scope: 'batch',
            monthKey: month.monthKey,
            insertIndex: batchIndex,
            batch,
          };
        } else {
          createdEntry = {
            key,
            scope: 'month',
            monthKey: month.monthKey,
            month,
          };
        }
        break;
      }
      if (createdEntry) break;
    }

    if (!createdEntry) return;
    const entryToAdd = createdEntry;
    setLeavingEntries(curr => {
      const filtered = curr.filter(item => {
        if (entryToAdd.scope === 'month') return item.monthKey !== entryToAdd.monthKey;
        if (entryToAdd.scope === 'batch') return !(item.scope === 'row' && item.batchId === entryToAdd.batch.id);
        return !(item.scope === 'row' && item.event.id === entryToAdd.event.id);
      });
      return [...filtered, entryToAdd];
    });

    const timerId = window.setTimeout(() => {
      setLeavingEntries(curr => curr.filter(item => item.key !== entryToAdd.key));
    }, LEAVE_DURATION_MS);
    animTimersRef.current.push(timerId);
  }

  function handleToggleInstallmentPaid(event: PaymentEvent, paid: boolean) {
    if (paid && event.paymentMethod === 'spaylater_cc' && !event.charged) {
      const windowText = event.transferWindow
        ? ` (${formatDateRange(event.transferWindow.start, event.transferWindow.end)})`
        : '';
      const confirmed = window.confirm(
        `“${event.itemName}” hasn’t been marked as charged to Credit Card yet${windowText}. Mark both the card charge and cash payment as completed?`,
      );
      if (!confirmed) return;
    }

    if (paid) {
      triggerCompletionAnimation(event);
    }

    void setEntries(current => current.map(entry => {
      if (entry.id !== event.itemId) return entry;
      const updated = toggleInstallmentPaid(entry, event.installmentIndex, paid);
      return paid && event.paymentMethod === 'spaylater_cc'
        ? toggleInstallmentCharged(updated, event.installmentIndex, true)
        : updated;
    }));
  }

  function handleToggleCharged(event: PaymentEvent, charged: boolean) {
    if (charged) {
      triggerCompletionAnimation(event);
    }

    void setEntries(current => current.map(entry =>
      entry.id === event.itemId ? toggleInstallmentCharged(entry, event.installmentIndex, charged) : entry,
    ));
  }

  function handleDeleteEntry(entry: PaymentCheckerEntry) {
    const count = entry.paymentMethod === 'cash' ? 1 : Math.max(1, Math.round(entry.installmentMonths ?? 1));
    const confirmText = count > 1
      ? `Delete “${entry.name}” and all ${count} installments (${money(entry.price)} total) from the payment checker?`
      : `Delete “${entry.name}” (${money(entry.price)}) from the payment checker?`;
    if (!window.confirm(confirmText)) return;
    clearLeavingAnimations();
    void setEntries(current => current.filter(item => item.id !== entry.id));
    if (editingId === entry.id) resetForm();
    if (manageEditingId === entry.id) cancelManageEdit();
  }

  const openBillingDrawer = () => {
    setDraftSettings(settings);
    setSettingsOpen(true);
  };

  async function saveCycleSettings(event: FormEvent) {
    event.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      const saved = await setSettings(draftSettings);
      if (saved !== false) setSettingsOpen(false);
    } finally {
      setSavingSettings(false);
    }
  }

  const sampleEvents = buildPurchaseSchedule(
    {
      id: '__sample__',
      name: 'Sample purchase',
      price: 100,
      purchasedOn: '2026-11-26',
      paymentMethod: 'spaylater_cc',
    },
    draftSettings,
    '2026-11-01',
  );
  const sampleTransfer = sampleEvents.find(e => e.kind === 'spaylater_transfer');
  const sampleCash = sampleEvents.find(e => e.kind === 'cash_due');

  const spayLaterRuleSummary = settings.spayLaterCycleMode === 'cutoff_day'
    ? `SPayLater ${ordinalDay(settings.spayLaterCutoffDay)}→${ordinalDay(settings.spayLaterDueDay)}`
    : `SPayLater ${ordinalDay(settings.spayLaterDueDay)}`;
  const ccRuleSummary = `Stmt ${ordinalDay(settings.creditCardStatementDay)} → Due ${ordinalDay(settings.creditCardDueDay)}`;

  const transferKpiPrimary = summary.firstActionKind === 'transfer';
  const cashKpiPrimary = summary.firstActionKind === 'cash' || summary.firstActionKind === null;
  const cashKpiNext = summary.firstActionKind === 'cash';
  const nextActionBatchId = summary.firstActionKind === 'transfer'
    ? summary.nextTransferAction?.id ?? null
    : summary.firstActionKind === 'cash'
      ? summary.nextCashDue?.id ?? null
      : null;

  const transferCard = (
    <div
      key="kpi-transfer"
      className={`ppt-kpi-card ppt-kpi-transfer ${transferKpiPrimary ? 'ppt-kpi-primary ppt-kpi-action' : ''}`}
    >
      <div className="ppt-kpi-head">
        <span className="ppt-kpi-label">Next card charge</span>
        {transferKpiPrimary && <span className="ppt-kpi-next-tag is-transfer">Next step</span>}
      </div>
      {summary.nextTransferAction ? (
        <>
          <strong className="ppt-kpi-value">{money(summary.nextTransferAction.unchargedAmount)}</strong>
          <span className="ppt-kpi-sub ppt-kpi-date-row">
            <span>
              {summary.nextTransferAction.windowStartDate
                ? formatDateRange(summary.nextTransferAction.windowStartDate, summary.nextTransferAction.dueDate)
                : formatShortDate(summary.nextTransferAction.dueDate)}
            </span>
            <strong className="ppt-kpi-countdown">
              {formatCountdown(
                summary.nextTransferAction.windowStartDate ?? summary.nextTransferAction.dueDate,
                effectiveToday,
                summary.nextTransferAction.windowStartDate ? summary.nextTransferAction.dueDate : undefined,
              )}
            </strong>
          </span>
          {summary.nextTransferAction.cashDueDate && (
            <span className="ppt-kpi-sub ppt-kpi-linked">
              Linked cash bill: {formatShortDate(summary.nextTransferAction.cashDueDate)}
            </span>
          )}
        </>
      ) : (
        <>
          <strong className="ppt-kpi-value">—</strong>
          <span className="ppt-kpi-sub">No pending SPayLater → CC charges</span>
        </>
      )}
    </div>
  );

  const cashCard = (
    <div
      key="kpi-cash"
      className={`ppt-kpi-card ppt-kpi-cash ${cashKpiPrimary ? 'ppt-kpi-primary' : ''} ${cashKpiNext ? 'ppt-kpi-action' : ''}`}
    >
      <div className="ppt-kpi-head">
        <span className="ppt-kpi-label">Next cash due</span>
        {summary.firstActionKind === 'cash' && <span className="ppt-kpi-next-tag">Next step</span>}
      </div>
      {summary.nextCashDue ? (
        <>
          <strong className="ppt-kpi-value">{money(summary.nextCashDue.unpaidAmount)}</strong>
          <span className="ppt-kpi-sub ppt-kpi-date-row">
            <span>
              {summary.nextCashDue.channel === 'credit_card' || summary.nextCashDue.channel === 'spaylater'
                ? `< ${formatShortDate(summary.nextCashDue.dueDate)}`
                : formatShortDate(summary.nextCashDue.dueDate)}
            </span>
            <strong className="ppt-kpi-countdown">{formatCountdown(summary.nextCashDue.dueDate, effectiveToday)}</strong>
          </span>
          <span className="ppt-kpi-sub ppt-kpi-linked">
            {summary.nextCashDue.title}
          </span>
        </>
      ) : (
        <>
          <strong className="ppt-kpi-value">RM0.00</strong>
          <span className="ppt-kpi-sub">No upcoming unpaid cash bills</span>
        </>
      )}
    </div>
  );

  const totalCard = (
    <div key="kpi-total" className="ppt-kpi-card">
      <div className="ppt-kpi-head">
        <span className="ppt-kpi-label">Total unpaid scheduled</span>
      </div>
      <strong className="ppt-kpi-value">{money(summary.totalUnpaidCashDue)}</strong>
      <span className="ppt-kpi-sub">
        {summary.unpaidBillCount} {summary.unpaidBillCount === 1 ? 'bill' : 'bills'} across {summary.activeMonthCount} {summary.activeMonthCount === 1 ? 'month' : 'months'}
      </span>
    </div>
  );

  const kpiCards = transferKpiPrimary
    ? [transferCard, cashCard, totalCard]
    : [cashCard, transferCard, totalCard];

  const activeMonthKeys = new Set(summary.months.map(m => m.monthKey));
  const leavingMonthEntries = leavingEntries.filter(
    (item): item is Extract<LeavingEntry, { scope: 'month' }> =>
      item.scope === 'month' && !activeMonthKeys.has(item.monthKey),
  );
  const renderedMonths: Array<
    | { type: 'active'; month: PaymentTimelineMonth }
    | { type: 'leaving'; key: string; month: PaymentTimelineMonth }
  > = [
    ...summary.months.map(month => ({ type: 'active' as const, month })),
    ...leavingMonthEntries.map(item => ({ type: 'leaving' as const, key: item.key, month: item.month })),
  ].sort((a, b) => a.month.monthKey.localeCompare(b.month.monthKey));

  const manageSortedEntries = [...entries].sort(
    (a, b) => b.purchasedOn.localeCompare(a.purchasedOn) || a.name.localeCompare(b.name),
  );
  const normalizedManageQuery = manageQuery.trim().toLowerCase();
  const manageFilteredEntries = normalizedManageQuery
    ? manageSortedEntries.filter(entry =>
      entry.name.toLowerCase().includes(normalizedManageQuery)
      || (entry.note ?? '').toLowerCase().includes(normalizedManageQuery)
      || PAYMENT_METHOD_LABELS[entry.paymentMethod].toLowerCase().includes(normalizedManageQuery),
    )
    : manageSortedEntries;
  const totalManagedAmount = Math.round(entries.reduce((sum, entry) => sum + entry.price, 0) * 100) / 100;
  const completedManagedCount = entries.filter(entry => getEntryProgressSummary(entry, effectiveToday).tone === 'done').length;

  return (
    <div className="ppt-root">
      <div className="ppt-standalone-banner">
        <div>
          <strong>Standalone payment checker</strong>
          <p>
            Check SPayLater &amp; Credit Card due dates without affecting Purchase History totals, Recent Purchases, or Finance planning forecasts.
          </p>
        </div>
        <div className="ppt-banner-actions">
          {entries.length > 0 && (
            <button type="button" className="ui-button ui-secondary ppt-manage-trigger" onClick={openManageDrawer}>
              <ListChecks size={15} aria-hidden="true" />
              <span>Manage items ({entries.length})</span>
            </button>
          )}
          <button type="button" className="ui-button ui-primary" onClick={openAddForm}>
            + Add check item
          </button>
        </div>
      </div>

      <div className="ppt-kpi-grid">{kpiCards}</div>

      {summary.monthlyBars.length > 0 && (
        <section className="ppt-chart-card" aria-label="Monthly cash payments overview">
          <div className="ppt-chart-header">
            <div>
              <h4 className="ppt-chart-title">Monthly cash due</h4>
              <p className="ppt-chart-note">Click a month to focus its bills. SPayLater → CC transfers count in the final Credit Card cash month, never twice.</p>
            </div>
            {activeMonthFilter && (
              <button
                type="button"
                className="ppt-clear-month"
                onClick={() => {
                  clearLeavingAnimations();
                  setSelectedMonth(null);
                }}
              >
                Show all months
              </button>
            )}
          </div>
          <div className="ppt-bars-scroller">
            <div className={`ppt-bars-grid ${activeMonthFilter ? 'has-selection' : ''}`} role="group" aria-label="Filter timeline by due month">
              {summary.monthlyBars.map(bar => {
                const isCardOnly = bar.cashDueTotal === 0 && bar.hasTransfers;
                const heightPct = bar.cashDueTotal > 0
                  ? Math.max(26, Math.round((bar.cashDueTotal / maxBarCash) * 100))
                  : isCardOnly
                    ? 24
                    : 8;
                const isSelected = activeMonthFilter === bar.monthKey;
                return (
                  <button
                    key={bar.monthKey}
                    type="button"
                    aria-pressed={isSelected}
                    className={`ppt-bar-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      clearLeavingAnimations();
                      setSelectedMonth(current => (current === bar.monthKey ? null : bar.monthKey));
                    }}
                  >
                    <span className={`ppt-bar-amount ${isCardOnly ? 'is-card-only' : ''}`}>
                      {isCardOnly ? 'RM0 cash' : money(bar.cashDueTotal)}
                    </span>
                    <span className="ppt-bar-track" aria-hidden="true">
                      <span
                        className={`ppt-bar-fill ${isCardOnly ? 'is-card-only' : bar.cashUnpaidTotal === 0 ? 'is-paid' : ''}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </span>
                    <span className="ppt-bar-month">{bar.shortLabel}</span>
                    <span className="ppt-bar-tag-slot">
                      {isCardOnly ? (
                        <span className="ppt-bar-tag is-card-only">Card only</span>
                      ) : (
                        bar.hasTransfers && <span className="ppt-bar-tag">+ Card step</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <div className="ppt-toolbar">
        <select
          className="ppt-filter-select"
          aria-label="Timeline payment method"
          value={methodFilter}
          onChange={e => {
            clearLeavingAnimations();
            setMethodFilter(e.currentTarget.value as PurchasePaymentMethod | 'all');
          }}
        >
          <option value="all">All payment methods</option>
          <option value="spaylater_cc">{PAYMENT_METHOD_LABELS.spaylater_cc}</option>
          <option value="spaylater">{PAYMENT_METHOD_LABELS.spaylater}</option>
          <option value="credit_card">{PAYMENT_METHOD_LABELS.credit_card}</option>
          <option value="cash">{PAYMENT_METHOD_LABELS.cash}</option>
        </select>

        <div className="ppt-toolbar-toggles">
          <label className="ppt-check-label">
            <input
              type="checkbox"
              checked={includeTransfers}
              onChange={e => {
                clearLeavingAnimations();
                setIncludeTransfers(e.currentTarget.checked);
              }}
            />
            <span>Show SPayLater → CC steps</span>
          </label>
          <label className="ppt-check-label">
            <input
              type="checkbox"
              checked={includePaid}
              onChange={e => {
                clearLeavingAnimations();
                setIncludePaid(e.currentTarget.checked);
              }}
            />
            <span>Show completed</span>
          </label>
        </div>

        <button
          type="button"
          className="ppt-cycle-button"
          aria-label={`Billing dates: ${spayLaterRuleSummary}, ${ccRuleSummary} — Edit`}
          onClick={openBillingDrawer}
          title="Edit SPayLater and Credit Card billing dates"
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span className="ppt-cycle-rule">{spayLaterRuleSummary}</span>
          <span className="ppt-meta-sep" aria-hidden="true" />
          <span className="ppt-cycle-rule">{ccRuleSummary}</span>
          <span className="ppt-cycle-edit-pill">Edit</span>
        </button>
      </div>

      {activeMonthFilter && (
        <div className="ppt-active-filter-bar" role="status">
          <span>
            Showing only: <strong>{summary.monthlyBars.find(b => b.monthKey === activeMonthFilter)?.label ?? activeMonthFilter}</strong>
          </span>
          <button
            type="button"
            className="ppt-clear-month"
            onClick={() => {
              clearLeavingAnimations();
              setSelectedMonth(null);
            }}
          >
            Clear filter
          </button>
        </div>
      )}

      {summary.scheduledPurchaseCount === 0 ? (
        <div className="ppt-empty-card">
          <CalendarClock size={22} aria-hidden="true" />
          <div>
            <h4>No payment checks yet</h4>
            <p>
              Add a planned or recent purchase with <strong>SPayLater → Credit Card</strong>, <strong>SPayLater</strong>, or <strong>Credit Card</strong> to map exact deferral windows and cash due dates.
            </p>
          </div>
          <button type="button" className="ui-button ui-primary" onClick={openAddForm}>
            + Add check item
          </button>
        </div>
      ) : renderedMonths.length === 0 ? (
        <div className="ppt-empty-card">
          <CalendarClock size={22} aria-hidden="true" />
          <div>
            <h4>No matching bills to display</h4>
            <p>
              All matching scheduled steps are completed, or filtered out by the current method/month filter.
            </p>
          </div>
          {!includePaid && (
            <button type="button" className="ui-button ui-secondary" onClick={() => setIncludePaid(true)}>
              Show completed items
            </button>
          )}
        </div>
      ) : (
        <div className="ppt-months">
          {renderedMonths.map(item => {
            const month = item.month;
            const isLeavingMonth = item.type === 'leaving';
            const monthLeavingBatches = isLeavingMonth
              ? []
              : leavingEntries.filter(
                (entry): entry is Extract<LeavingEntry, { scope: 'batch' }> =>
                  entry.scope === 'batch' && entry.monthKey === month.monthKey,
              );
            const batchesToRender = isLeavingMonth
              ? month.batches.map(batch => ({ type: 'active' as const, batch }))
              : mergeBatchesWithLeaving(month.batches, monthLeavingBatches);

            const monthInner = (
              <>
                <header className="ppt-month-header">
                  <div className="ppt-month-heading">
                    <h4>{month.label}</h4>
                    {month.hasTransfers && (
                      <span className="ppt-month-transfer-summary">
                        SPayLater → CC: {money(month.transferTotal)}
                      </span>
                    )}
                  </div>
                  <div className="ppt-month-totals">
                    <strong className={month.cashDueTotal === 0 ? 'is-zero' : undefined}>
                      {money(month.cashDueTotal)} cash due
                    </strong>
                    {month.cashUnpaidTotal > 0 && month.cashUnpaidTotal !== month.cashDueTotal && (
                      <small>{money(month.cashUnpaidTotal)} unpaid</small>
                    )}
                  </div>
                </header>
                <div className="ppt-rail">
                  {batchesToRender.map(batchItem => {
                    const batch = batchItem.batch;
                    const batchIsLeaving = isLeavingMonth || batchItem.type === 'leaving';
                    const batchLeavingRows = batchIsLeaving
                      ? []
                      : leavingEntries.filter(
                        (entry): entry is Extract<LeavingEntry, { scope: 'row' }> =>
                          entry.scope === 'row' && entry.batchId === batch.id,
                      );
                    const batchKey = batchItem.type === 'leaving' ? batchItem.key : batch.id;
                    return batch.kind === 'spaylater_transfer' ? (
                      <TransferStrip
                        key={batchKey}
                        batch={batch}
                        isNextStep={!batchIsLeaving && batch.id === nextActionBatchId}
                        isLeavingBatch={batchIsLeaving}
                        leavingRows={batchLeavingRows}
                        justCheckedIds={justCheckedIds}
                        entriesById={entriesById}
                        openMenuId={openMenuId}
                        setOpenMenuId={setOpenMenuId}
                        onToggleCharged={handleToggleCharged}
                        onEditEntry={openEditForm}
                        onDeleteEntry={handleDeleteEntry}
                      />
                    ) : (
                      <CashBatchCard
                        key={batchKey}
                        batch={batch}
                        isNextStep={!batchIsLeaving && batch.id === nextActionBatchId}
                        isLeavingBatch={batchIsLeaving}
                        leavingRows={batchLeavingRows}
                        justCheckedIds={justCheckedIds}
                        entriesById={entriesById}
                        openMenuId={openMenuId}
                        setOpenMenuId={setOpenMenuId}
                        onToggleInstallmentPaid={handleToggleInstallmentPaid}
                        onEditEntry={openEditForm}
                        onDeleteEntry={handleDeleteEntry}
                      />
                    );
                  })}
                </div>
              </>
            );

            if (isLeavingMonth) {
              return (
                <section key={item.key} className="ppt-month-group is-leaving" aria-hidden="true">
                  <div className="ppt-leave-inner ppt-leave-month-inner">{monthInner}</div>
                </section>
              );
            }

            return (
              <section key={month.monthKey} className="ppt-month-group" aria-label={month.label}>
                {monthInner}
              </section>
            );
          })}
        </div>
      )}

      <AppDrawer
        id="payment-checker-item-drawer"
        open={formOpen}
        title={editingId ? 'Edit payment check' : 'Add payment check'}
        subtitle="Checking only — does not change Purchase History or Finance forecasts"
        onClose={resetForm}
        onSubmit={saveEntry}
        busy={savingEntry}
        className="finance-page"
        footer={<DrawerActions onCancel={resetForm} busy={savingEntry} label={editingId ? 'Save changes' : 'Add to timeline'} />}
      >
        <EntryDraftFormFields
          draft={formDraft}
          setDraft={setFormDraft}
          settings={settings}
          nameInputRef={nameInputRef}
          message={formMessage}
        />
      </AppDrawer>

      <AppDrawer
        id="payment-checker-manage-drawer"
        open={manageOpen}
        title="Manage payment items"
        subtitle="Review, edit, or remove every check item in one place"
        onClose={closeManageDrawer}
        busy={savingManage}
        className="finance-page"
        footer={(
          <>
            <button
              type="button"
              className="ui-button ui-secondary"
              disabled={savingManage}
              onClick={() => {
                closeManageDrawer();
                openAddForm();
              }}
            >
              + New item
            </button>
            <button type="button" className="ui-button ui-primary" disabled={savingManage} onClick={closeManageDrawer}>
              Done
            </button>
          </>
        )}
      >
        <div className="ppt-manage-summary">
          <span className="ppt-manage-stat">
            <strong>{entries.length}</strong> {entries.length === 1 ? 'item' : 'items'}
          </span>
          <span className="ppt-manage-stat">
            <strong>{money(totalManagedAmount)}</strong> total
          </span>
          {completedManagedCount > 0 && (
            <span className="ppt-manage-stat is-done">
              <strong>{completedManagedCount}</strong> completed
            </span>
          )}
        </div>

        {entries.length >= 2 && (
          <div className="ppt-manage-search">
            <input
              type="search"
              aria-label="Filter added payment items"
              placeholder="Filter items by name, method, or note…"
              value={manageQuery}
              onChange={e => setManageQuery(e.currentTarget.value)}
            />
          </div>
        )}

        {entries.length === 0 ? (
          <div className="ppt-manage-empty">
            <p>No payment check items added yet.</p>
          </div>
        ) : manageFilteredEntries.length === 0 ? (
          <div className="ppt-manage-empty">
            <p>No items match “{manageQuery.trim()}”.</p>
            <button type="button" className="ppt-clear-month" onClick={() => setManageQuery('')}>
              Clear search
            </button>
          </div>
        ) : (
          <ul className="ppt-manage-list">
            {manageFilteredEntries.map(entry => {
              const isEditingThis = manageEditingId === entry.id;
              const months = entry.paymentMethod === 'cash'
                ? 1
                : Math.max(1, Math.min(60, Math.round(entry.installmentMonths ?? 1)));
              const progress = getEntryProgressSummary(entry, effectiveToday);

              return (
                <li key={entry.id} className={`ppt-manage-item ${isEditingThis ? 'is-editing' : ''}`}>
                  {isEditingThis ? (
                    <form
                      className="ppt-manage-edit-form"
                      aria-label={`Edit ${entry.name}`}
                      onSubmit={saveManageEdit}
                    >
                      <EntryDraftFormFields
                        draft={manageDraft}
                        setDraft={setManageDraft}
                        settings={settings}
                        message={manageMessage}
                      />
                      <div className="ppt-manage-edit-actions">
                        <button
                          type="button"
                          className="ui-button ui-secondary"
                          disabled={savingManage}
                          onClick={cancelManageEdit}
                        >
                          Cancel
                        </button>
                        <button type="submit" className="ui-button ui-primary" disabled={savingManage}>
                          {savingManage ? 'Saving…' : 'Save changes'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="ppt-manage-row">
                      <div className="ppt-manage-main">
                        <div className="ppt-manage-title-row">
                          <strong className="ppt-manage-name">{entry.name}</strong>
                          {months > 1 && <span className="ppt-pill ppt-pill-installment">{months}m</span>}
                          <span className={`ppt-manage-status is-${progress.tone}`}>{progress.label}</span>
                        </div>
                        <div className="ppt-manage-meta">
                          <span>{PAYMENT_METHOD_LABELS[entry.paymentMethod]}</span>
                          <span>Bought {formatShortDate(entry.purchasedOn)}</span>
                          {months > 1 && <span>~{money(entry.price / months)}/mo</span>}
                        </div>
                        {entry.note && <p className="ppt-manage-note">{entry.note}</p>}
                      </div>
                      <div className="ppt-manage-side">
                        <strong className="ppt-manage-price">{money(entry.price)}</strong>
                        <div className="ppt-manage-actions">
                          <button
                            type="button"
                            className="ppt-manage-btn"
                            aria-label={`Edit ${entry.name}`}
                            onClick={() => startManageEdit(entry)}
                          >
                            <Pencil size={13} aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            className="ppt-manage-btn is-danger"
                            aria-label={`Delete ${entry.name}`}
                            onClick={() => handleDeleteEntry(entry)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AppDrawer>

      <AppDrawer
        id="purchase-billing-cycle-drawer"
        open={settingsOpen}
        title="Billing cycle settings"
        subtitle="Configure SPayLater and Credit Card billing dates"
        onClose={() => setSettingsOpen(false)}
        onSubmit={saveCycleSettings}
        busy={savingSettings}
        className="finance-page"
        footer={<DrawerActions onCancel={() => setSettingsOpen(false)} busy={savingSettings} label="Save cycle" />}
      >
        <div className="ui-fields">
          <label className="work-log-field">
            <span>SPayLater billing cycle</span>
            <select
              aria-label="SPayLater billing cycle"
              value={draftSettings.spayLaterCycleMode}
              onChange={e => {
                const mode = e.currentTarget.value as SpayLaterCycleMode;
                setDraftSettings(curr => ({ ...curr, spayLaterCycleMode: mode }));
              }}
            >
              <option value="calendar_month">Calendar month (1st–end of month → due next month)</option>
              <option value="cutoff_day">Custom statement cutoff day</option>
            </select>
          </label>

          {draftSettings.spayLaterCycleMode === 'cutoff_day' && (
            <label className="work-log-field">
              <span>SPayLater statement cutoff day (1–31)</span>
              <input
                type="number"
                min={1}
                max={31}
                step={1}
                required
                value={draftSettings.spayLaterCutoffDay}
                onChange={e => {
                  const day = Math.max(1, Math.min(31, Math.round(Number(e.currentTarget.value) || 1)));
                  setDraftSettings(curr => ({ ...curr, spayLaterCutoffDay: day }));
                }}
              />
            </label>
          )}

          <label className="work-log-field">
            <span>SPayLater due day each month (1–31)</span>
            <input
              type="number"
              min={1}
              max={31}
              step={1}
              required
              value={draftSettings.spayLaterDueDay}
              onChange={e => {
                const day = Math.max(1, Math.min(31, Math.round(Number(e.currentTarget.value) || 1)));
                setDraftSettings(curr => ({ ...curr, spayLaterDueDay: day }));
              }}
            />
          </label>

          <label className="work-log-field">
            <span>Credit Card statement day (1–31)</span>
            <input
              type="number"
              min={1}
              max={31}
              step={1}
              required
              value={draftSettings.creditCardStatementDay}
              onChange={e => {
                const day = Math.max(1, Math.min(31, Math.round(Number(e.currentTarget.value) || 1)));
                setDraftSettings(curr => ({ ...curr, creditCardStatementDay: day }));
              }}
            />
          </label>

          <label className="work-log-field">
            <span>Credit Card final payment due day (1–31)</span>
            <input
              type="number"
              min={1}
              max={31}
              step={1}
              required
              value={draftSettings.creditCardDueDay}
              onChange={e => {
                const day = Math.max(1, Math.min(31, Math.round(Number(e.currentTarget.value) || 1)));
                setDraftSettings(curr => ({ ...curr, creditCardDueDay: day }));
              }}
            />
          </label>

          <div className="ppt-cycle-preview">
            <strong>Example: SPayLater → Credit Card purchase on 26 Nov 2026</strong>
            <p>
              {sampleTransfer && sampleCash ? (
                <>
                  SPayLater due <strong>{formatShortDate(sampleTransfer.dueDate)}</strong>
                  {sampleTransfer.windowStartDate ? ` (charge to CC during ${formatDateRange(sampleTransfer.windowStartDate, sampleTransfer.dueDate)})` : ''}
                  {' → '}CC statement <strong>{formatShortDate(sampleCash.statementDate!)}</strong>
                  {' → '}Actual cash due <strong>{formatShortDate(sampleCash.dueDate)}</strong>.
                </>
              ) : 'Adjust days above to preview.'}
            </p>
          </div>

          <button
            type="button"
            className="ppt-reset-cycle"
            onClick={() => setDraftSettings({ ...DEFAULT_BILLING_CYCLE_SETTINGS })}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Reset to defaults (20th / 13th → 3rd)</span>
          </button>
        </div>
      </AppDrawer>
    </div>
  );
}
