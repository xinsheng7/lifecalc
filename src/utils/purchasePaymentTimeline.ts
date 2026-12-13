import { installmentAmountAt } from '@/src/utils/installmentAmounts';

export const BILLING_CYCLES_KEY = 'lifecalc.purchaseBillingCycles';
export const PAYMENT_CHECKER_KEY = 'lifecalc.purchasePaymentChecker';

export type PurchasePaymentMethod = 'cash' | 'credit_card' | 'spaylater' | 'spaylater_cc';
export type SpayLaterCycleMode = 'calendar_month' | 'cutoff_day';

export interface PaymentCheckerEntry {
  id: string;
  name: string;
  price: number;
  purchasedOn: string;
  paymentMethod: PurchasePaymentMethod;
  installmentMonths?: number;
  paid?: boolean;
  paidInstallments?: number[];
  chargedInstallments?: number[];
  note?: string;
}

export const EMPTY_PAYMENT_CHECKER_ENTRIES: PaymentCheckerEntry[] = [];

export interface BillingCycleSettings {
  spayLaterCycleMode: SpayLaterCycleMode;
  spayLaterCutoffDay: number;
  spayLaterDueDay: number;
  creditCardStatementDay: number;
  creditCardDueDay: number;
}

export const DEFAULT_BILLING_CYCLE_SETTINGS: BillingCycleSettings = {
  spayLaterCycleMode: 'calendar_month',
  spayLaterCutoffDay: 10,
  spayLaterDueDay: 20,
  creditCardStatementDay: 13,
  creditCardDueDay: 3,
};

export const PAYMENT_METHOD_LABELS: Record<PurchasePaymentMethod, string> = {
  spaylater_cc: 'SPayLater → Credit Card',
  spaylater: 'SPayLater (Direct)',
  credit_card: 'Credit Card',
  cash: 'Cash / Bank',
};

export const PAYMENT_METHOD_SHORT_LABELS: Record<PurchasePaymentMethod, string> = {
  spaylater_cc: 'SPayLater → CC',
  spaylater: 'SPayLater',
  credit_card: 'Credit Card',
  cash: 'Cash',
};

export type PaymentEventKind = 'cash_due' | 'spaylater_transfer';
export type PaymentBatchChannel = 'credit_card' | 'spaylater' | 'cash' | 'spaylater_cc_transfer';

export interface PaymentEvent {
  id: string;
  itemId: string;
  itemName: string;
  itemNote?: string;
  purchasedOn: string;
  paymentMethod: PurchasePaymentMethod;
  kind: PaymentEventKind;
  channel: PaymentBatchChannel;
  dueDate: string;
  monthKey: string;
  amount: number;
  installmentIndex: number;
  installmentCount: number;
  paid: boolean;
  charged: boolean;
  isPlannedFuturePurchase: boolean;
  statementDate?: string;
  windowStartDate?: string;
  cashDueDate?: string;
  transferWindow?: { start: string; end: string };
}

export interface PaymentBatch {
  id: string;
  dueDate: string;
  monthKey: string;
  kind: PaymentEventKind;
  channel: PaymentBatchChannel;
  title: string;
  subtitle: string;
  totalAmount: number;
  unpaidAmount: number;
  unchargedAmount: number;
  remainingAmount: number;
  allPaid: boolean;
  allCharged: boolean;
  allDone: boolean;
  isOverdue: boolean;
  windowStartDate?: string;
  cashDueDate?: string;
  events: PaymentEvent[];
}

export interface PaymentTimelineMonth {
  monthKey: string;
  label: string;
  shortLabel: string;
  cashDueTotal: number;
  cashUnpaidTotal: number;
  transferTotal: number;
  transferUnpaidTotal: number;
  hasTransfers: boolean;
  batches: PaymentBatch[];
}

export interface MonthlyBarDatum {
  monthKey: string;
  shortLabel: string;
  label: string;
  cashDueTotal: number;
  cashUnpaidTotal: number;
  hasTransfers: boolean;
}

export interface PaymentTimelineSummary {
  months: PaymentTimelineMonth[];
  monthlyBars: MonthlyBarDatum[];
  nextCashDue: PaymentBatch | null;
  nextTransferAction: PaymentBatch | null;
  firstActionKind: 'transfer' | 'cash' | null;
  totalUnpaidCashDue: number;
  unpaidBillCount: number;
  activeMonthCount: number;
  scheduledPurchaseCount: number;
}

function clampDay(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const rounded = Math.round(value);
  return rounded >= 1 && rounded <= 31 ? rounded : fallback;
}

export function normalizeBillingCycleSettings(value: unknown): BillingCycleSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_BILLING_CYCLE_SETTINGS };
  }
  const raw = value as Partial<BillingCycleSettings>;
  return {
    spayLaterCycleMode: raw.spayLaterCycleMode === 'cutoff_day' ? 'cutoff_day' : 'calendar_month',
    spayLaterCutoffDay: clampDay(raw.spayLaterCutoffDay, DEFAULT_BILLING_CYCLE_SETTINGS.spayLaterCutoffDay),
    spayLaterDueDay: clampDay(raw.spayLaterDueDay, DEFAULT_BILLING_CYCLE_SETTINGS.spayLaterDueDay),
    creditCardStatementDay: clampDay(raw.creditCardStatementDay, DEFAULT_BILLING_CYCLE_SETTINGS.creditCardStatementDay),
    creditCardDueDay: clampDay(raw.creditCardDueDay, DEFAULT_BILLING_CYCLE_SETTINGS.creditCardDueDay),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function todayLocalIso(now = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addMonths(year: number, month: number, offset: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + offset;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  const clamped = Math.max(1, Math.min(daysInMonth(year, month), day));
  return `${year}-${pad2(month)}-${pad2(clamped)}`;
}

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  return { year, month, day };
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (!from || !to) return 0;
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function formatCountdown(targetIso: string, todayIso: string, windowEndIso?: string): string {
  if (windowEndIso) {
    if (todayIso < targetIso) {
      const diff = daysBetweenIso(todayIso, targetIso);
      return diff === 1 ? 'tomorrow' : `in ${diff} days`;
    }
    if (todayIso <= windowEndIso) {
      const left = daysBetweenIso(todayIso, windowEndIso);
      if (left === 0) return 'last day today';
      return left === 1 ? 'open (1 day left)' : `open (${left} days left)`;
    }
    const over = daysBetweenIso(windowEndIso, todayIso);
    return over === 1 ? '1 day overdue' : `${over} days overdue`;
  }

  const diff = daysBetweenIso(todayIso, targetIso);
  if (diff > 1) return `in ${diff} days`;
  if (diff === 1) return 'tomorrow';
  if (diff === 0) return 'today';
  if (diff === -1) return '1 day overdue';
  return `${Math.abs(diff)} days overdue`;
}

function isValidInstallmentArray(value: unknown, maxMonths: number): boolean {
  return Array.isArray(value)
    && new Set(value).size === value.length
    && value.every(n => Number.isInteger(n) && n >= 1 && n <= maxMonths);
}

export function isPaymentCheckerEntry(value: unknown): value is PaymentCheckerEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as PaymentCheckerEntry;
  const maxMonths = entry.installmentMonths ?? 1;
  return typeof entry.id === 'string' && !!entry.id
    && typeof entry.name === 'string' && !!entry.name.trim() && entry.name.length <= 200
    && typeof entry.price === 'number' && Number.isFinite(entry.price) && entry.price > 0 && entry.price <= 999999999.99
    && typeof entry.purchasedOn === 'string' && parseIsoDate(entry.purchasedOn) !== null
    && (entry.paymentMethod === 'cash' || entry.paymentMethod === 'credit_card' || entry.paymentMethod === 'spaylater' || entry.paymentMethod === 'spaylater_cc')
    && (entry.installmentMonths === undefined || (Number.isInteger(entry.installmentMonths) && entry.installmentMonths >= 1 && entry.installmentMonths <= 60))
    && (entry.paid === undefined || typeof entry.paid === 'boolean')
    && (entry.paidInstallments === undefined || isValidInstallmentArray(entry.paidInstallments, maxMonths))
    && (entry.chargedInstallments === undefined || isValidInstallmentArray(entry.chargedInstallments, maxMonths))
    && (entry.note === undefined || (typeof entry.note === 'string' && entry.note.length <= 500));
}

export function normalizePaymentCheckerEntries(value: unknown): PaymentCheckerEntry[] {
  if (!Array.isArray(value)) return EMPTY_PAYMENT_CHECKER_ENTRIES;
  const seen = new Set<string>();
  const normalized: PaymentCheckerEntry[] = [];
  for (const item of value) {
    if (!isPaymentCheckerEntry(item) || seen.has(item.id)) continue;
    seen.add(item.id);
    normalized.push(item);
  }
  return normalized;
}

export function monthKeyOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function formatShortDate(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  return new Intl.DateTimeFormat('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

export function formatCompactDate(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  return new Intl.DateTimeFormat('en-MY', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

export function formatDateRange(startIso: string, endIso: string): string {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (!start || !end) return `${startIso} – ${endIso}`;
  if (start.year === end.year && start.month === end.month) {
    const monthYear = new Intl.DateTimeFormat('en-MY', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(end.year, end.month - 1, 1)));
    return `${start.day}–${end.day} ${monthYear}`;
  }
  if (start.year === end.year) {
    return `${formatCompactDate(startIso)} – ${formatShortDate(endIso)}`;
  }
  return `${formatShortDate(startIso)} – ${formatShortDate(endIso)}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  if (!year || !month) return monthKey;
  return new Intl.DateTimeFormat('en-MY', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function formatCompactMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  if (!year || !month) return monthKey;
  return new Intl.DateTimeFormat('en-MY', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function ordinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1: return `${day}st`;
    case 2: return `${day}nd`;
    case 3: return `${day}rd`;
    default: return `${day}th`;
  }
}

function spayLaterMonthOffset(purchaseDay: number, settings: BillingCycleSettings): number {
  if (settings.spayLaterCycleMode === 'calendar_month') return 1;
  if (settings.spayLaterCutoffDay < settings.spayLaterDueDay) {
    return purchaseDay <= settings.spayLaterCutoffDay ? 0 : 1;
  }
  return purchaseDay <= settings.spayLaterCutoffDay ? 1 : 2;
}

export function buildPurchaseSchedule(
  entry: PaymentCheckerEntry,
  settings: BillingCycleSettings,
  todayIso = todayLocalIso(),
): PaymentEvent[] {
  if (!entry.paymentMethod || !entry.purchasedOn || !Number.isFinite(entry.price) || entry.price <= 0) return [];
  const purchase = parseIsoDate(entry.purchasedOn);
  if (!purchase) return [];

  const count = entry.paymentMethod === 'cash'
    ? 1
    : Math.max(1, Math.min(60, Math.round(entry.installmentMonths ?? 1)));
  const isPlannedFuturePurchase = entry.purchasedOn > todayIso;
  const events: PaymentEvent[] = [];

  for (let i = 0; i < count; i += 1) {
    const installmentIndex = i + 1;
    const amount = installmentAmountAt(entry.price, count, i);
    const paid = entry.paid === true || (entry.paidInstallments?.includes(installmentIndex) ?? false);
    const charged = paid || (entry.chargedInstallments?.includes(installmentIndex) ?? false);

    if (entry.paymentMethod === 'cash') {
      events.push({
        id: `${entry.id}:${installmentIndex}:cash_due`,
        itemId: entry.id,
        itemName: entry.name,
        itemNote: entry.note,
        purchasedOn: entry.purchasedOn,
        paymentMethod: entry.paymentMethod,
        kind: 'cash_due',
        channel: 'cash',
        dueDate: entry.purchasedOn,
        monthKey: monthKeyOf(entry.purchasedOn),
        amount,
        installmentIndex,
        installmentCount: count,
        paid,
        charged,
        isPlannedFuturePurchase,
      });
      continue;
    }

    if (entry.paymentMethod === 'credit_card') {
      const firstOffset = purchase.day <= settings.creditCardStatementDay ? 0 : 1;
      const stmtYM = addMonths(purchase.year, purchase.month, firstOffset + i);
      const statementDate = formatIsoDate(stmtYM.year, stmtYM.month, settings.creditCardStatementDay);
      const dueOffset = settings.creditCardDueDay <= settings.creditCardStatementDay ? 1 : 0;
      const dueYM = addMonths(stmtYM.year, stmtYM.month, dueOffset);
      const dueDate = formatIsoDate(dueYM.year, dueYM.month, settings.creditCardDueDay);
      events.push({
        id: `${entry.id}:${installmentIndex}:cash_due`,
        itemId: entry.id,
        itemName: entry.name,
        itemNote: entry.note,
        purchasedOn: entry.purchasedOn,
        paymentMethod: entry.paymentMethod,
        kind: 'cash_due',
        channel: 'credit_card',
        dueDate,
        monthKey: monthKeyOf(dueDate),
        amount,
        installmentIndex,
        installmentCount: count,
        paid,
        charged,
        isPlannedFuturePurchase,
        statementDate,
      });
      continue;
    }

    const spayOffset = spayLaterMonthOffset(purchase.day, settings);
    const spayYM = addMonths(purchase.year, purchase.month, spayOffset + i);
    const spayDueDate = formatIsoDate(spayYM.year, spayYM.month, settings.spayLaterDueDay);

    if (entry.paymentMethod === 'spaylater') {
      events.push({
        id: `${entry.id}:${installmentIndex}:cash_due`,
        itemId: entry.id,
        itemName: entry.name,
        itemNote: entry.note,
        purchasedOn: entry.purchasedOn,
        paymentMethod: entry.paymentMethod,
        kind: 'cash_due',
        channel: 'spaylater',
        dueDate: spayDueDate,
        monthKey: monthKeyOf(spayDueDate),
        amount,
        installmentIndex,
        installmentCount: count,
        paid,
        charged,
        isPlannedFuturePurchase,
      });
      continue;
    }

    // spaylater_cc: pay SPayLater using Credit Card -> rolls to CC statement -> CC due date
    const afterStatementCutoff = settings.spayLaterDueDay > settings.creditCardStatementDay;
    const windowStartDay = Math.min(daysInMonth(spayYM.year, spayYM.month), settings.creditCardStatementDay + 1);
    const windowStartDate = afterStatementCutoff && windowStartDay <= settings.spayLaterDueDay
      ? formatIsoDate(spayYM.year, spayYM.month, windowStartDay)
      : undefined;
    const stmtYM = afterStatementCutoff ? addMonths(spayYM.year, spayYM.month, 1) : spayYM;
    const statementDate = formatIsoDate(stmtYM.year, stmtYM.month, settings.creditCardStatementDay);
    const ccDueOffset = settings.creditCardDueDay <= settings.creditCardStatementDay ? 1 : 0;
    const ccDueYM = addMonths(stmtYM.year, stmtYM.month, ccDueOffset);
    const ccDueDate = formatIsoDate(ccDueYM.year, ccDueYM.month, settings.creditCardDueDay);

    events.push({
      id: `${entry.id}:${installmentIndex}:spaylater_transfer`,
      itemId: entry.id,
      itemName: entry.name,
      itemNote: entry.note,
      purchasedOn: entry.purchasedOn,
      paymentMethod: entry.paymentMethod,
      kind: 'spaylater_transfer',
      channel: 'spaylater_cc_transfer',
      dueDate: spayDueDate,
      monthKey: monthKeyOf(spayDueDate),
      amount,
      installmentIndex,
      installmentCount: count,
      paid,
      charged,
      isPlannedFuturePurchase,
      statementDate,
      windowStartDate,
      cashDueDate: ccDueDate,
    });

    events.push({
      id: `${entry.id}:${installmentIndex}:cash_due`,
      itemId: entry.id,
      itemName: entry.name,
      itemNote: entry.note,
      purchasedOn: entry.purchasedOn,
      paymentMethod: entry.paymentMethod,
      kind: 'cash_due',
      channel: 'credit_card',
      dueDate: ccDueDate,
      monthKey: monthKeyOf(ccDueDate),
      amount,
      installmentIndex,
      installmentCount: count,
      paid,
      charged,
      isPlannedFuturePurchase,
      statementDate,
      transferWindow: windowStartDate ? { start: windowStartDate, end: spayDueDate } : undefined,
    });
  }

  return events;
}

function batchMetadata(channel: PaymentBatchChannel, events: PaymentEvent[]): { title: string; subtitle: string; windowStartDate?: string; cashDueDate?: string } {
  const first = events[0];
  if (channel === 'spaylater_cc_transfer') {
    const windowLabel = first.windowStartDate
      ? `Charge during ${formatDateRange(first.windowStartDate, first.dueDate)}`
      : `Charge on or before ${formatShortDate(first.dueDate)}`;
    const rollsTo = first.cashDueDate ? `Rolls to ${formatShortDate(first.cashDueDate)} CC bill` : 'Rolls to Credit Card bill';
    return {
      title: 'Charge SPayLater to Credit Card',
      subtitle: `${windowLabel} — ${rollsTo}`,
      windowStartDate: first.windowStartDate,
      cashDueDate: first.cashDueDate,
    };
  }
  if (channel === 'credit_card') {
    const hasDeferred = events.some(e => e.paymentMethod === 'spaylater_cc');
    const hasDirect = events.some(e => e.paymentMethod === 'credit_card');
    const stmt = first.statementDate ? `Statement ${formatShortDate(first.statementDate)}` : 'Credit Card statement';
    const mix = hasDeferred && hasDirect
      ? 'Includes direct CC & deferred SPayLater'
      : hasDeferred
        ? 'Deferred via SPayLater → CC'
        : 'Direct Credit Card spending';
    return {
      title: 'Credit Card bill due',
      subtitle: `${stmt} — ${mix}`,
    };
  }
  if (channel === 'spaylater') {
    return {
      title: 'SPayLater bill due',
      subtitle: 'Direct payment to SPayLater',
    };
  }
  return {
    title: 'Cash / Bank purchase',
    subtitle: 'Paid on purchase date',
  };
}

function groupEventsIntoBatches(events: PaymentEvent[], todayIso: string): PaymentBatch[] {
  const map = new Map<string, PaymentEvent[]>();
  for (const event of events) {
    const key = `${event.dueDate}|${event.kind}|${event.channel}`;
    const list = map.get(key);
    if (list) list.push(event);
    else map.set(key, [event]);
  }
  const batches: PaymentBatch[] = [];
  for (const [key, group] of map.entries()) {
    const first = group[0];
    const isTransfer = first.kind === 'spaylater_transfer';
    const totalAmount = Math.round(group.reduce((sum, e) => sum + e.amount, 0) * 100) / 100;
    const unpaidAmount = Math.round(group.filter(e => !e.paid).reduce((sum, e) => sum + e.amount, 0) * 100) / 100;
    const unchargedAmount = Math.round(group.filter(e => !e.charged).reduce((sum, e) => sum + e.amount, 0) * 100) / 100;
    const allPaid = group.every(e => e.paid);
    const allCharged = group.every(e => e.charged);
    const allDone = isTransfer ? allCharged : allPaid;
    const remainingAmount = isTransfer ? unchargedAmount : unpaidAmount;
    const isOverdue = !allDone && first.dueDate < todayIso;
    const meta = batchMetadata(first.channel, group);
    batches.push({
      id: key,
      dueDate: first.dueDate,
      monthKey: first.monthKey,
      kind: first.kind,
      channel: first.channel,
      title: meta.title,
      subtitle: meta.subtitle,
      totalAmount,
      unpaidAmount,
      unchargedAmount,
      remainingAmount,
      allPaid,
      allCharged,
      allDone,
      isOverdue,
      windowStartDate: meta.windowStartDate,
      cashDueDate: meta.cashDueDate,
      events: [...group].sort((a, b) => a.purchasedOn.localeCompare(b.purchasedOn) || a.itemName.localeCompare(b.itemName) || a.installmentIndex - b.installmentIndex),
    });
  }
  return batches.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.kind !== b.kind) return a.kind === 'spaylater_transfer' ? -1 : 1;
    return a.channel.localeCompare(b.channel);
  });
}

export function buildPaymentTimeline(
  entries: PaymentCheckerEntry[],
  settings: BillingCycleSettings,
  options: {
    todayIso?: string;
    includePaid?: boolean;
    includeTransfers?: boolean;
    methodFilter?: PurchasePaymentMethod | 'all';
    monthFilter?: string | null;
  } = {},
): PaymentTimelineSummary {
  const todayIso = options.todayIso ?? todayLocalIso();
  const includePaid = options.includePaid ?? false;
  const includeTransfers = options.includeTransfers ?? true;
  const methodFilter = options.methodFilter ?? 'all';
  const monthFilter = options.monthFilter ?? null;

  let scheduledPurchaseCount = 0;
  const allMethodEvents: PaymentEvent[] = [];

  for (const entry of entries) {
    const schedule = buildPurchaseSchedule(entry, settings, todayIso);
    if (schedule.length > 0) {
      scheduledPurchaseCount += 1;
      if (methodFilter === 'all' || entry.paymentMethod === methodFilter) {
        allMethodEvents.push(...schedule);
      }
    }
  }

  const unpaidCashEvents = allMethodEvents.filter(e => e.kind === 'cash_due' && !e.paid);
  const unchargedTransferEvents = allMethodEvents.filter(e => e.kind === 'spaylater_transfer' && !e.charged);

  const unpaidCashBatches = groupEventsIntoBatches(unpaidCashEvents, todayIso);
  const unchargedTransferBatches = groupEventsIntoBatches(unchargedTransferEvents, todayIso);

  const nextCashDue = unpaidCashBatches[0] ?? null;
  const nextTransferAction = unchargedTransferBatches[0] ?? null;

  let firstActionKind: 'transfer' | 'cash' | null = null;
  if (nextTransferAction && nextCashDue) {
    const transferEarliest = nextTransferAction.windowStartDate ?? nextTransferAction.dueDate;
    firstActionKind = transferEarliest <= nextCashDue.dueDate ? 'transfer' : 'cash';
  } else if (nextTransferAction) {
    firstActionKind = 'transfer';
  } else if (nextCashDue) {
    firstActionKind = 'cash';
  }

  const totalUnpaidCashDue = Math.round(unpaidCashEvents.reduce((sum, e) => sum + e.amount, 0) * 100) / 100;
  const unpaidBillCount = unpaidCashBatches.length;
  const activeMonthCount = new Set(unpaidCashEvents.map(e => e.monthKey)).size;

  const barEvents = allMethodEvents.filter(e =>
    includePaid || (e.kind === 'spaylater_transfer' ? !e.charged : !e.paid),
  );
  const barEventsByMonth = new Map<string, PaymentEvent[]>();
  for (const event of barEvents) {
    const list = barEventsByMonth.get(event.monthKey);
    if (list) list.push(event);
    else barEventsByMonth.set(event.monthKey, [event]);
  }
  const sortedMonthKeys = [...barEventsByMonth.keys()].sort((a, b) => a.localeCompare(b));
  const monthlyBars: MonthlyBarDatum[] = sortedMonthKeys.map(monthKey => {
    const monthEvents = barEventsByMonth.get(monthKey) ?? [];
    const cashEvents = monthEvents.filter(e => e.kind === 'cash_due');
    const transferEvents = monthEvents.filter(e => e.kind === 'spaylater_transfer');
    return {
      monthKey,
      shortLabel: formatCompactMonthLabel(monthKey),
      label: formatMonthLabel(monthKey),
      cashDueTotal: Math.round(cashEvents.reduce((sum, e) => sum + e.amount, 0) * 100) / 100,
      cashUnpaidTotal: Math.round(cashEvents.filter(e => !e.paid).reduce((sum, e) => sum + e.amount, 0) * 100) / 100,
      hasTransfers: transferEvents.length > 0,
    };
  });

  const visibleEvents = barEvents.filter(e =>
    (includeTransfers || e.kind !== 'spaylater_transfer')
    && (!monthFilter || e.monthKey === monthFilter),
  );
  const visibleBatches = groupEventsIntoBatches(visibleEvents, todayIso);
  const batchesByMonth = new Map<string, PaymentBatch[]>();
  for (const batch of visibleBatches) {
    const list = batchesByMonth.get(batch.monthKey);
    if (list) list.push(batch);
    else batchesByMonth.set(batch.monthKey, [batch]);
  }

  const months: PaymentTimelineMonth[] = [...batchesByMonth.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map(monthKey => {
      const batches = batchesByMonth.get(monthKey) ?? [];
      const cashBatches = batches.filter(b => b.kind === 'cash_due');
      const transferBatches = batches.filter(b => b.kind === 'spaylater_transfer');
      return {
        monthKey,
        label: formatMonthLabel(monthKey),
        shortLabel: formatCompactMonthLabel(monthKey),
        cashDueTotal: Math.round(cashBatches.reduce((sum, b) => sum + b.totalAmount, 0) * 100) / 100,
        cashUnpaidTotal: Math.round(cashBatches.reduce((sum, b) => sum + b.unpaidAmount, 0) * 100) / 100,
        transferTotal: Math.round(transferBatches.reduce((sum, b) => sum + b.totalAmount, 0) * 100) / 100,
        transferUnpaidTotal: Math.round(transferBatches.reduce((sum, b) => sum + b.unchargedAmount, 0) * 100) / 100,
        hasTransfers: transferBatches.length > 0,
        batches,
      };
    });

  return {
    months,
    monthlyBars,
    nextCashDue,
    nextTransferAction,
    firstActionKind,
    totalUnpaidCashDue,
    unpaidBillCount,
    activeMonthCount,
    scheduledPurchaseCount,
  };
}

export function toggleInstallmentPaid(entry: PaymentCheckerEntry, installmentIndex: number, paid: boolean): PaymentCheckerEntry {
  const count = entry.paymentMethod === 'cash'
    ? 1
    : Math.max(1, Math.min(60, Math.round(entry.installmentMonths ?? 1)));
  if (installmentIndex < 1 || installmentIndex > count) return entry;

  const basePaid = entry.paid === true
    ? Array.from({ length: count }, (_, idx) => idx + 1)
    : (entry.paidInstallments ?? []).filter(n => n >= 1 && n <= count);

  const nextSet = new Set(basePaid);
  if (paid) nextSet.add(installmentIndex);
  else nextSet.delete(installmentIndex);

  const nextPaid = [...nextSet].sort((a, b) => a - b);
  if (nextPaid.length >= count) {
    return {
      ...entry,
      paid: true,
      paidInstallments: undefined,
    };
  }
  if (nextPaid.length === 0) {
    return {
      ...entry,
      paid: false,
      paidInstallments: undefined,
    };
  }
  return {
    ...entry,
    paid: false,
    paidInstallments: nextPaid,
  };
}

export function toggleInstallmentCharged(entry: PaymentCheckerEntry, installmentIndex: number, charged: boolean): PaymentCheckerEntry {
  const count = entry.paymentMethod === 'cash'
    ? 1
    : Math.max(1, Math.min(60, Math.round(entry.installmentMonths ?? 1)));
  if (installmentIndex < 1 || installmentIndex > count) return entry;

  const baseCharged = (entry.chargedInstallments ?? []).filter(n => n >= 1 && n <= count);
  const nextSet = new Set(baseCharged);
  if (charged) nextSet.add(installmentIndex);
  else nextSet.delete(installmentIndex);

  const nextCharged = [...nextSet].sort((a, b) => a - b);
  return {
    ...entry,
    chargedInstallments: nextCharged.length ? nextCharged : undefined,
  };
}

export interface PurchaseScheduleSummary {
  methodLabel: string;
  shortLabel: string;
  count: number;
  installmentAmount?: number;
  firstDueDate?: string;
  lastDueDate?: string;
  statementDate?: string;
  transferWindow?: { start: string; end: string };
  spayDueDate?: string;
}

export function summarizePurchaseSchedule(
  entry: PaymentCheckerEntry,
  settings: BillingCycleSettings,
): PurchaseScheduleSummary | null {
  if (!entry.paymentMethod) return null;
  const methodLabel = PAYMENT_METHOD_LABELS[entry.paymentMethod];
  const shortLabel = PAYMENT_METHOD_SHORT_LABELS[entry.paymentMethod];
  const count = entry.paymentMethod === 'cash'
    ? 1
    : Math.max(1, Math.min(60, Math.round(entry.installmentMonths ?? 1)));

  const events = buildPurchaseSchedule(entry, settings);
  const cashEvents = events.filter(e => e.kind === 'cash_due');
  const transferEvents = events.filter(e => e.kind === 'spaylater_transfer');

  if (cashEvents.length === 0) {
    return {
      methodLabel,
      shortLabel,
      count,
    };
  }

  const first = cashEvents[0];
  const last = cashEvents[cashEvents.length - 1];
  const firstTransfer = transferEvents[0];

  return {
    methodLabel,
    shortLabel,
    count,
    installmentAmount: first.amount,
    firstDueDate: first.dueDate,
    lastDueDate: last.dueDate,
    statementDate: first.statementDate,
    transferWindow: firstTransfer?.windowStartDate
      ? { start: firstTransfer.windowStartDate, end: firstTransfer.dueDate }
      : undefined,
    spayDueDate: firstTransfer?.dueDate,
  };
}
