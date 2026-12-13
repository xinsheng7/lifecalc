import type { WorkHoliday, WorkLeaveEntry } from '@/src/types/work';
import { formatHolidayDate } from '@/src/data/workHolidays';

export const CALENDAR_WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const CALENDAR_MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
export const CALENDAR_FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const DAY_MS = 86_400_000;
const MAX_ENUMERATED_DAYS = 366;

function parseIsoUtcMs(dateIso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    !Number.isFinite(utc)
    || check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

function utcMsToIso(utcMs: number): string {
  const date = new Date(utcMs);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function normalizeDateRange(firstDate: string, secondDate: string): [string, string] {
  return firstDate <= secondDate ? [firstDate, secondDate] : [secondDate, firstDate];
}

export function addIsoDays(dateIso: string, deltaDays: number): string | null {
  const ms = parseIsoUtcMs(dateIso);
  if (ms === null) return null;
  return utcMsToIso(ms + deltaDays * DAY_MS);
}

export function isIsoWeekend(dateIso: string): boolean {
  const ms = parseIsoUtcMs(dateIso);
  if (ms === null) return false;
  const day = new Date(ms).getUTCDay();
  return day === 0 || day === 6;
}

export function enumerateIsoDates(firstDate: string, secondDate: string): string[] {
  const [startDate, endDate] = normalizeDateRange(firstDate, secondDate);
  const startMs = parseIsoUtcMs(startDate);
  const endMs = parseIsoUtcMs(endDate);
  if (startMs === null || endMs === null || endMs < startMs) return [];

  const totalDays = Math.min(Math.floor((endMs - startMs) / DAY_MS) + 1, MAX_ENUMERATED_DAYS);
  const dates: string[] = [];
  for (let offset = 0; offset < totalDays; offset += 1) {
    dates.push(utcMsToIso(startMs + offset * DAY_MS));
  }
  return dates;
}

export function buildHolidayDateMap(holidays: WorkHoliday[]): Map<string, WorkHoliday[]> {
  const map = new Map<string, WorkHoliday[]>();
  for (const holiday of holidays) {
    const existing = map.get(holiday.date);
    if (existing) existing.push(holiday);
    else map.set(holiday.date, [holiday]);
  }
  return map;
}

export interface LeaveRangeMetrics {
  startDate: string;
  endDate: string;
  totalSpanDays: number;
  alDays: number;
  weekendDays: number;
  publicHolidayDays: number;
  consecutiveDaysOff: number;
  breakStartDate: string;
  breakEndDate: string;
}

export function calculateLeaveMetrics(
  firstDate: string,
  secondDate: string,
  holidayDates: Set<string>,
  otherOffDates?: Set<string>,
): LeaveRangeMetrics {
  const [startDate, endDate] = normalizeDateRange(firstDate, secondDate);
  const dates = enumerateIsoDates(startDate, endDate);
  let alDays = 0;
  let weekendDays = 0;
  let publicHolidayDays = 0;

  for (const date of dates) {
    const weekend = isIsoWeekend(date);
    const holiday = holidayDates.has(date);
    if (weekend) {
      weekendDays += 1;
    } else if (holiday) {
      publicHolidayDays += 1;
    } else {
      alDays += 1;
    }
  }

  let breakStartDate = startDate;
  let breakEndDate = endDate;
  if (dates.length > 0) {
    const isContiguousOff = (iso: string) =>
      isIsoWeekend(iso) || holidayDates.has(iso) || Boolean(otherOffDates?.has(iso));

    let guard = 0;
    while (guard < 60) {
      const prev = addIsoDays(breakStartDate, -1);
      if (!prev || !isContiguousOff(prev)) break;
      breakStartDate = prev;
      guard += 1;
    }

    guard = 0;
    while (guard < 60) {
      const next = addIsoDays(breakEndDate, 1);
      if (!next || !isContiguousOff(next)) break;
      breakEndDate = next;
      guard += 1;
    }
  }

  const breakStartMs = parseIsoUtcMs(breakStartDate);
  const breakEndMs = parseIsoUtcMs(breakEndDate);
  const consecutiveDaysOff = breakStartMs !== null && breakEndMs !== null && breakEndMs >= breakStartMs
    ? Math.floor((breakEndMs - breakStartMs) / DAY_MS) + 1
    : dates.length;

  return {
    startDate,
    endDate,
    totalSpanDays: dates.length,
    alDays,
    weekendDays,
    publicHolidayDays,
    consecutiveDaysOff,
    breakStartDate,
    breakEndDate,
  };
}

export function calculateTotalScheduledAl(entries: WorkLeaveEntry[], holidayDates: Set<string>): number {
  const bookedWorkdays = new Set<string>();
  for (const entry of entries) {
    for (const date of enumerateIsoDates(entry.startDate, entry.endDate)) {
      if (!isIsoWeekend(date) && !holidayDates.has(date)) {
        bookedWorkdays.add(date);
      }
    }
  }
  return bookedWorkdays.size;
}

export function findOverlappingLeave(
  firstDate: string,
  secondDate: string,
  entries: WorkLeaveEntry[],
  ignoreId?: string | null,
): WorkLeaveEntry | null {
  const [startDate, endDate] = normalizeDateRange(firstDate, secondDate);
  for (const entry of entries) {
    if (ignoreId && entry.id === ignoreId) continue;
    if (startDate <= entry.endDate && endDate >= entry.startDate) {
      return entry;
    }
  }
  return null;
}

export interface CalendarMonthCell {
  dateIso: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isWeekend: boolean;
  weekdayIndex: number; // 0 = Mon .. 6 = Sun
}

export function getCalendarMonthCells(year: number, monthIndex: number): CalendarMonthCell[] {
  const firstOfMonthMs = Date.UTC(year, monthIndex, 1);
  const firstDate = new Date(firstOfMonthMs);
  const mondayFirstOffset = (firstDate.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((mondayFirstOffset + daysInMonth) / 7) * 7;
  const gridStartMs = firstOfMonthMs - mondayFirstOffset * DAY_MS;

  const cells: CalendarMonthCell[] = [];
  for (let index = 0; index < totalCells; index += 1) {
    const cellMs = gridStartMs + index * DAY_MS;
    const cellDate = new Date(cellMs);
    const weekdayIndex = index % 7;
    cells.push({
      dateIso: utcMsToIso(cellMs),
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCFullYear() === year && cellDate.getUTCMonth() === monthIndex,
      isWeekend: weekdayIndex === 5 || weekdayIndex === 6,
      weekdayIndex,
    });
  }
  return cells;
}

export interface CalendarMonthSlot {
  key: string;
  dateIso: string | null;
  dayNumber: number | null;
  isWeekend: boolean;
  weekdayIndex: number; // 0 = Mon .. 6 = Sun
}

/** Fixed 6-week (42-slot) Monday-first grid so every month has identical height and every date appears once. */
export function getFixedMonthSlots(year: number, monthIndex: number): CalendarMonthSlot[] {
  const firstOfMonthMs = Date.UTC(year, monthIndex, 1);
  const firstDate = new Date(firstOfMonthMs);
  const mondayFirstOffset = (firstDate.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const monthPrefix = `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}`;

  const slots: CalendarMonthSlot[] = [];
  for (let index = 0; index < 42; index += 1) {
    const weekdayIndex = index % 7;
    const dayNumber = index - mondayFirstOffset + 1;
    const isWeekend = weekdayIndex === 5 || weekdayIndex === 6;
    if (dayNumber < 1 || dayNumber > daysInMonth) {
      slots.push({
        key: `${monthPrefix}-pad-${index}`,
        dateIso: null,
        dayNumber: null,
        isWeekend,
        weekdayIndex,
      });
    } else {
      const dateIso = `${monthPrefix}-${String(dayNumber).padStart(2, '0')}`;
      slots.push({
        key: dateIso,
        dateIso,
        dayNumber,
        isWeekend,
        weekdayIndex,
      });
    }
  }
  return slots;
}

export interface GroupedLeaveRange {
  startDate: string;
  endDate: string;
  alDays: number;
  consecutiveDaysOff: number;
  weekendDays: number;
  publicHolidayDays: number;
}

/**
 * Groups selected working dates into leave ranges.
 * Dates separated only by weekends or public holidays merge into one continuous range (including across months);
 * dates separated by unselected working days split into separate ranges.
 */
export function groupSelectedDatesIntoRanges(
  selectedDates: Iterable<string>,
  holidayDates: Set<string>,
  otherOffDates?: Set<string>,
): GroupedLeaveRange[] {
  const workdays = [...new Set(selectedDates)]
    .filter((date) => parseIsoUtcMs(date) !== null && !isIsoWeekend(date) && !holidayDates.has(date))
    .sort();

  if (workdays.length === 0) return [];

  const rawRanges: Array<[string, string]> = [];
  let rangeStart = workdays[0];
  let rangeEnd = workdays[0];

  for (let index = 1; index < workdays.length; index += 1) {
    const nextDate = workdays[index];
    const between = enumerateIsoDates(rangeEnd, nextDate).slice(1, -1);
    const allBridgeDaysOff = between.every((iso) => isIsoWeekend(iso) || holidayDates.has(iso));
    if (allBridgeDaysOff) {
      rangeEnd = nextDate;
    } else {
      rawRanges.push([rangeStart, rangeEnd]);
      rangeStart = nextDate;
      rangeEnd = nextDate;
    }
  }
  rawRanges.push([rangeStart, rangeEnd]);

  const allSelectedSet = new Set(workdays);
  return rawRanges.map(([startDate, endDate]) => {
    const combinedOtherOff = new Set<string>(otherOffDates);
    for (const date of allSelectedSet) combinedOtherOff.add(date);
    const metrics = calculateLeaveMetrics(startDate, endDate, holidayDates, combinedOtherOff);
    return {
      startDate,
      endDate,
      alDays: metrics.alDays,
      consecutiveDaysOff: metrics.consecutiveDaysOff,
      weekendDays: metrics.weekendDays,
      publicHolidayDays: metrics.publicHolidayDays,
    };
  });
}

export function formatLeaveRange(startDate: string, endDate: string): string {
  const [start, end] = normalizeDateRange(startDate, endDate);
  if (start === end) return formatHolidayDate(start);
  const startFormatted = formatHolidayDate(start);
  const endFormatted = formatHolidayDate(end);
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${start.slice(8, 10)} – ${endFormatted}`;
  }
  if (start.slice(0, 4) === end.slice(0, 4)) {
    return `${startFormatted.slice(0, 6)} – ${endFormatted}`;
  }
  return `${startFormatted} – ${endFormatted}`;
}

export function formatAlDaysValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export interface LeaveSuggestion {
  id: string;
  holidayNames: string[];
  alDates: string[];
  alDays: number;
  breakStartDate: string;
  breakEndDate: string;
  consecutiveDaysOff: number;
  efficiency: number;
  alreadyBooked: boolean;
}

/**
 * Scans a calendar year's holidays and weekends to find high-leverage bridge breaks
 * requiring 1–3 AL working days that produce 4+ consecutive days off.
 */
export function findBestLongWeekendSuggestions(
  year: number,
  holidays: WorkHoliday[],
  bookedEntries: WorkLeaveEntry[],
  maxSuggestions = 8,
): LeaveSuggestion[] {
  const holidayMap = buildHolidayDateMap(holidays);
  const holidayDates = new Set(holidayMap.keys());
  const bookedWorkdays = new Set<string>();
  for (const entry of bookedEntries) {
    for (const date of enumerateIsoDates(entry.startDate, entry.endDate)) {
      if (!isIsoWeekend(date) && !holidayDates.has(date)) {
        bookedWorkdays.add(date);
      }
    }
  }

  const scanStart = `${String(year - 1).padStart(4, '0')}-12-26`;
  const scanEnd = `${String(year + 1).padStart(4, '0')}-01-05`;
  const allDays = enumerateIsoDates(scanStart, scanEnd);

  interface OffBlock {
    start: string;
    end: string;
    dates: string[];
  }

  const offBlocks: OffBlock[] = [];
  let currentBlock: OffBlock | null = null;
  for (const date of allDays) {
    const isOff = isIsoWeekend(date) || holidayDates.has(date);
    if (isOff) {
      if (!currentBlock) currentBlock = { start: date, end: date, dates: [date] };
      else {
        currentBlock.end = date;
        currentBlock.dates.push(date);
      }
    } else if (currentBlock) {
      offBlocks.push(currentBlock);
      currentBlock = null;
    }
  }
  if (currentBlock) offBlocks.push(currentBlock);

  interface ScoredCandidate extends LeaveSuggestion {
    score: number;
  }

  const yearPrefix = `${String(year).padStart(4, '0')}-`;
  const candidates: ScoredCandidate[] = [];

  const considerBridge = (alDates: string[], breakStartDate: string, breakEndDate: string) => {
    if (alDates.length < 1 || alDates.length > 3) return;
    if (!alDates.some((date) => date.startsWith(yearPrefix))) return;

    const fullBreak = enumerateIsoDates(breakStartDate, breakEndDate);
    const consecutiveDaysOff = fullBreak.length;
    if (consecutiveDaysOff < 4 || consecutiveDaysOff < alDates.length + 3) return;

    const uniqueHolidays: string[] = [];
    const distinctHolidayDates = new Set<string>();
    for (const date of fullBreak) {
      const matches = holidayMap.get(date);
      if (!matches) continue;
      distinctHolidayDates.add(date);
      for (const item of matches) {
        if (!uniqueHolidays.includes(item.name)) uniqueHolidays.push(item.name);
      }
    }
    if (uniqueHolidays.length === 0) return;

    const efficiency = Math.round((consecutiveDaysOff / alDates.length) * 10) / 10;
    const multiHolidayBonus = uniqueHolidays.length >= 2 && consecutiveDaysOff >= 8 ? 22 : 0;
    const score = efficiency * 10 + consecutiveDaysOff + multiHolidayBonus;
    const alreadyBooked = alDates.every((date) => bookedWorkdays.has(date));

    candidates.push({
      id: `suggest-${alDates[0]}-${alDates[alDates.length - 1]}`,
      holidayNames: uniqueHolidays,
      alDates,
      alDays: alDates.length,
      breakStartDate,
      breakEndDate,
      consecutiveDaysOff,
      efficiency,
      alreadyBooked,
      score,
    });
  };

  for (let index = 0; index + 1 < offBlocks.length; index += 1) {
    const first = offBlocks[index];
    const second = offBlocks[index + 1];
    const gap1 = enumerateIsoDates(first.end, second.start).slice(1, -1);

    if (gap1.length >= 1 && gap1.length <= 3) {
      considerBridge(gap1, first.start, second.end);
    }

    if (index + 2 < offBlocks.length) {
      const third = offBlocks[index + 2];
      const gap2 = enumerateIsoDates(second.end, third.start).slice(1, -1);
      const combined = [...gap1, ...gap2];
      if (gap1.length >= 1 && gap2.length >= 1 && combined.length <= 3) {
        considerBridge(combined, first.start, third.end);
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.breakStartDate.localeCompare(b.breakStartDate));

  const picked: LeaveSuggestion[] = [];
  const usedBreakDates = new Set<string>();

  for (const candidate of candidates) {
    const overlapsExisting = candidate.alDates.some((date) => usedBreakDates.has(date));
    if (overlapsExisting) continue;
    for (const date of enumerateIsoDates(candidate.breakStartDate, candidate.breakEndDate)) {
      usedBreakDates.add(date);
    }
    picked.push({
      id: candidate.id,
      holidayNames: candidate.holidayNames,
      alDates: candidate.alDates,
      alDays: candidate.alDays,
      breakStartDate: candidate.breakStartDate,
      breakEndDate: candidate.breakEndDate,
      consecutiveDaysOff: candidate.consecutiveDaysOff,
      efficiency: candidate.efficiency,
      alreadyBooked: candidate.alreadyBooked,
    });
    if (picked.length >= maxSuggestions) break;
  }

  return picked;
}
