import { DEFAULT_WORK_HOLIDAYS_2027 } from '@/src/data/workHolidays';
import {
  calculateLeaveMetrics,
  calculateTotalScheduledAl,
  enumerateIsoDates,
  findBestLongWeekendSuggestions,
  type LeaveSuggestion,
} from '@/src/data/workLeave';
import { DEFAULT_WORK_LEAVE_BALANCE } from '@/src/state/defaults';
import type {
  TravelActualExpense,
  TravelChecklistCategory,
  TravelChecklistItem,
  TravelExpenseCategory,
  TripBudgetCalculation,
} from '@/src/types/travel';
import type { WorkLogState } from '@/src/types/work';

export const TRAVEL_EXPENSE_CATEGORY_LABELS: Record<TravelExpenseCategory, string> = {
  transport: 'Flights & transport',
  stay: 'Accommodation',
  food: 'Food & dining',
  activities: 'Activities & tickets',
  shopping: 'Shopping & misc',
};

export const TRAVEL_CHECKLIST_CATEGORY_LABELS: Record<TravelChecklistCategory, string> = {
  documents: 'Documents',
  bookings: 'Bookings',
  money: 'Money & FX',
  packing: 'Packing',
  other: 'Other',
};

export const INTERNATIONAL_CHECKLIST_TEMPLATE: ReadonlyArray<Omit<TravelChecklistItem, 'id' | 'done'>> = [
  { label: 'Check passport validity (6+ months remaining)', category: 'documents' },
  { label: 'Apply visa or arrival card (if required)', category: 'documents' },
  { label: 'Submit annual leave (AL) approval', category: 'documents' },
  { label: 'Confirm flight tickets & baggage allowance', category: 'bookings' },
  { label: 'Confirm hotel check-in details & confirmation PDF', category: 'bookings' },
  { label: 'Purchase travel insurance', category: 'bookings' },
  { label: 'Set up eSIM / international roaming', category: 'bookings' },
  { label: 'Exchange foreign cash & enable overseas card usage', category: 'money' },
  { label: 'Pack universal power adapter & powerbank', category: 'packing' },
  { label: 'Arrange KLIA / airport transport', category: 'other' },
];

export const DOMESTIC_CHECKLIST_TEMPLATE: ReadonlyArray<Omit<TravelChecklistItem, 'id' | 'done'>> = [
  { label: 'Submit annual leave (AL) approval', category: 'documents' },
  { label: 'Confirm hotel / homestay check-in instructions', category: 'bookings' },
  { label: 'Top up Touch n Go / RFID for tolls', category: 'money' },
  { label: 'Check car tyre pressure, petrol, and wipers', category: 'other' },
  { label: 'Pack chargers, toiletries, and essentials', category: 'packing' },
];

export function instantiateChecklistTemplate(
  template: ReadonlyArray<Omit<TravelChecklistItem, 'id' | 'done'>>,
): TravelChecklistItem[] {
  return template.map((item, idx) => ({
    id: `chk-${Date.now().toString(36)}-${idx}`,
    label: item.label,
    category: item.category,
    done: false,
  }));
}

export interface CategoryActualComparison {
  category: TravelExpenseCategory;
  label: string;
  estimatedMyr: number;
  actualMyr: number;
  varianceMyr: number; // positive = under budget, negative = over budget
  utilizationPercent: number;
  entryCount: number;
}

export interface TripActualComparisonSummary {
  totalEstimatedMyr: number;
  subtotalEstimatedMyr: number;
  totalActualMyr: number;
  remainingMyr: number; // positive = under budget, negative = over budget
  percentSpent: number;
  entryCount: number;
  categories: CategoryActualComparison[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function calculateTripActualComparison(
  budgetCalc: TripBudgetCalculation,
  actualExpenses: readonly TravelActualExpense[],
): TripActualComparisonSummary {
  const cats: TravelExpenseCategory[] = ['transport', 'stay', 'food', 'activities', 'shopping'];
  const actualByCat = new Map<TravelExpenseCategory, { total: number; count: number }>();
  for (const exp of actualExpenses) {
    const cur = actualByCat.get(exp.category) ?? { total: 0, count: 0 };
    cur.total = round2(cur.total + Math.max(0, exp.amountMyr));
    cur.count += 1;
    actualByCat.set(exp.category, cur);
  }

  const categories: CategoryActualComparison[] = cats.map(category => {
    const estimatedMyr = round2(budgetCalc.breakdownMyr[category] ?? 0);
    const entry = actualByCat.get(category) ?? { total: 0, count: 0 };
    const varianceMyr = round2(estimatedMyr - entry.total);
    const utilizationPercent = estimatedMyr > 0
      ? Math.round((entry.total / estimatedMyr) * 100)
      : (entry.total > 0 ? 100 : 0);
    return {
      category,
      label: TRAVEL_EXPENSE_CATEGORY_LABELS[category],
      estimatedMyr,
      actualMyr: entry.total,
      varianceMyr,
      utilizationPercent,
      entryCount: entry.count,
    };
  });

  const totalActualMyr = round2(categories.reduce((sum, c) => sum + c.actualMyr, 0));
  const totalEstimatedMyr = round2(budgetCalc.totalTripCostMyr);
  const subtotalEstimatedMyr = round2(budgetCalc.subtotalCostMyr);
  const remainingMyr = round2(totalEstimatedMyr - totalActualMyr);
  const percentSpent = totalEstimatedMyr > 0 ? Math.round((totalActualMyr / totalEstimatedMyr) * 100) : 0;

  return {
    totalEstimatedMyr,
    subtotalEstimatedMyr,
    totalActualMyr,
    remainingMyr,
    percentSpent,
    entryCount: actualExpenses.length,
    categories,
  };
}

export interface TripLeaveAlignment {
  hasDates: boolean;
  startDate?: string;
  endDate?: string;
  calendarDays: number;
  alDaysRequired: number;
  weekendDays: number;
  publicHolidayDays: number;
  consecutiveDaysOff: number;
  totalAlBalance: number;
  scheduledAlBeforeTrip: number;
  remainingAlBeforeTrip: number;
  remainingAlAfterTrip: number;
  alreadyBookedInWork: boolean;
  suggestions: LeaveSuggestion[];
}

export function addDaysIso(dateIso: string, deltaDays: number): string {
  const [year, month, day] = dateIso.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return utc.toISOString().slice(0, 10);
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const endMs = Date.parse(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return 0;
  return Math.round((endMs - startMs) / 86_400_000) + 1;
}

export function calculateTripLeaveAlignment(params: {
  startDate?: string;
  endDate?: string;
  workLog: WorkLogState;
  todayIso?: string;
}): TripLeaveAlignment {
  const { startDate, endDate, workLog } = params;
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const holidays = workLog.holidays ?? DEFAULT_WORK_HOLIDAYS_2027;
  const leaveBalance = workLog.leaveBalance ?? DEFAULT_WORK_LEAVE_BALANCE;
  const leaveEntries = workLog.leaveEntries ?? [];
  const holidayDates = new Set(holidays.map(h => h.date));

  const totalAlBalance = leaveBalance.current + leaveBalance.nextYear;
  const scheduledAlBeforeTrip = calculateTotalScheduledAl(leaveEntries, holidayDates);
  const remainingAlBeforeTrip = totalAlBalance - scheduledAlBeforeTrip;

  const suggestionYear = startDate
    ? Number(startDate.slice(0, 4))
    : Number((holidays.find(h => h.date >= todayIso)?.date ?? holidays[0]?.date ?? todayIso).slice(0, 4));
  const suggestions = findBestLongWeekendSuggestions(
    Number.isInteger(suggestionYear) ? suggestionYear : 2027,
    holidays,
    leaveEntries,
    4,
  ).filter(s => s.breakEndDate >= todayIso).slice(0, 3);

  if (!startDate || !endDate || startDate > endDate) {
    return {
      hasDates: false,
      calendarDays: 0,
      alDaysRequired: 0,
      weekendDays: 0,
      publicHolidayDays: 0,
      consecutiveDaysOff: 0,
      totalAlBalance,
      scheduledAlBeforeTrip,
      remainingAlBeforeTrip,
      remainingAlAfterTrip: remainingAlBeforeTrip,
      alreadyBookedInWork: false,
      suggestions,
    };
  }

  const bookedDates = new Set<string>();
  let alreadyBookedInWork = false;
  for (const entry of leaveEntries) {
    if (entry.startDate === startDate && entry.endDate === endDate) {
      alreadyBookedInWork = true;
    }
    for (const d of enumerateIsoDates(entry.startDate, entry.endDate)) {
      bookedDates.add(d);
    }
  }

  const metrics = calculateLeaveMetrics(startDate, endDate, holidayDates);
  const calendarDays = diffDaysInclusive(startDate, endDate);
  const remainingAlAfterTrip = alreadyBookedInWork
    ? remainingAlBeforeTrip
    : remainingAlBeforeTrip - metrics.alDays;

  return {
    hasDates: true,
    startDate,
    endDate,
    calendarDays,
    alDaysRequired: metrics.alDays,
    weekendDays: metrics.weekendDays,
    publicHolidayDays: metrics.publicHolidayDays,
    consecutiveDaysOff: metrics.consecutiveDaysOff,
    totalAlBalance,
    scheduledAlBeforeTrip,
    remainingAlBeforeTrip,
    remainingAlAfterTrip,
    alreadyBookedInWork,
    suggestions,
  };
}
