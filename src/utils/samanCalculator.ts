import type {
  DayOddsStat,
  DayOfWeekStat,
  MonthlyBreakdownItem,
  NoteHotspot,
  ParkingSamanRecord,
  SamanAnalysis,
  TimeOfDayStat,
  TimePeriodKey,
  WinRateAnalysis,
} from '@/src/types/parking';

const DAY_NAMES: { index: number; name: string; shortName: string }[] = [
  { index: 1, name: 'Monday', shortName: 'Mon' },
  { index: 2, name: 'Tuesday', shortName: 'Tue' },
  { index: 3, name: 'Wednesday', shortName: 'Wed' },
  { index: 4, name: 'Thursday', shortName: 'Thu' },
  { index: 5, name: 'Friday', shortName: 'Fri' },
  { index: 6, name: 'Saturday', shortName: 'Sat' },
  { index: 0, name: 'Sunday', shortName: 'Sun' },
];

export const TIME_PERIOD_CONFIGS: {
  period: TimePeriodKey;
  label: string;
  rangeLabel: string;
  isMatch: (hour: number) => boolean;
}[] = [
  { period: 'overnight', label: 'Overnight', rangeLabel: '12:00 AM – 6:00 AM', isMatch: (h) => h >= 0 && h < 6 },
  { period: 'morning', label: 'Morning', rangeLabel: '6:00 AM – 12:00 PM', isMatch: (h) => h >= 6 && h < 12 },
  { period: 'midday', label: 'Midday / Lunch', rangeLabel: '12:00 PM – 2:00 PM', isMatch: (h) => h >= 12 && h < 14 },
  { period: 'afternoon', label: 'Afternoon', rangeLabel: '2:00 PM – 6:00 PM', isMatch: (h) => h >= 14 && h < 18 },
  { period: 'evening', label: 'Evening', rangeLabel: '6:00 PM – 12:00 AM', isMatch: (h) => h >= 18 && h < 24 },
  { period: 'unknown', label: 'Unknown time', rangeLabel: 'Missing or unconfirmed', isMatch: () => false },
];

/** Shared by History filters and analytics; creation/capture time is never an incident-time fallback. */
export function getRecordTimePeriod(record: ParkingSamanRecord): TimePeriodKey {
  if (record.incidentTimeStatus !== 'known') return 'unknown';
  const date = new Date(record.occurredAt);
  return TIME_PERIOD_CONFIGS.find((config) => config.isMatch(date.getHours()))?.period ?? 'unknown';
}

export function isHourInPeriod(period: string, hour: number): boolean {
  const config = TIME_PERIOD_CONFIGS.find((cfg) => cfg.period === period);
  return config ? config.isMatch(hour) : false;
}

export function toCalendarDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

export const DEFAULT_WORK_DAYS = [2, 3, 4] as const; // Tue, Wed, Thu

export function countTrackedCalendarDays(startIso: string, endIso: string): number {
  const startDate = new Date(startIso);
  const endDate = new Date(endIso);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return 1;
  const startDay = toCalendarDayNumber(startDate);
  const endDay = toCalendarDayNumber(endDate);
  return Math.max(1, Math.abs(endDay - startDay) + 1);
}

export function countTrackedWorkDays(startIso: string, endIso: string, workDays: number[] = [2, 3, 4]): number {
  const startDate = new Date(startIso);
  const endDate = new Date(endIso);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return 1;

  const [earlier, later] = startDate.getTime() <= endDate.getTime() ? [startDate, endDate] : [endDate, startDate];
  const cur = new Date(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  const stop = new Date(later.getFullYear(), later.getMonth(), later.getDate());

  let workDayCount = 0;
  while (cur.getTime() <= stop.getTime()) {
    if (workDays.includes(cur.getDay())) {
      workDayCount += 1;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return workDayCount;
}

export function calculateDayOfWeekStats(
  records: ParkingSamanRecord[],
  workDays: number[] = [2, 3, 4],
): {
  stats: DayOfWeekStat[];
  peakDay: DayOfWeekStat | null;
  workdayCount: number;
  offdayCount: number;
  workdayPercentage: number;
  offdayPercentage: number;
  weekdayCount: number;
  weekendCount: number;
  weekdayPercentage: number;
  weekendPercentage: number;
} {
  const counts = new Map<number, { count: number; totalAmount: number }>();
  for (const { index } of DAY_NAMES) {
    counts.set(index, { count: 0, totalAmount: 0 });
  }

  let weekdayCount = 0;
  let weekendCount = 0;
  let workdayCount = 0;
  let offdayCount = 0;

  for (const record of records) {
    const d = new Date(record.occurredAt);
    if (Number.isNaN(d.getTime())) continue;
    const dayIndex = d.getDay(); // 0-6
    const current = counts.get(dayIndex) ?? { count: 0, totalAmount: 0 };
    counts.set(dayIndex, {
      count: current.count + 1,
      totalAmount: current.totalAmount + (Number.isFinite(record.amount) ? record.amount : 0),
    });

    if (dayIndex === 0 || dayIndex === 6) {
      weekendCount += 1;
    } else {
      weekdayCount += 1;
    }

    if (workDays.includes(dayIndex)) {
      workdayCount += 1;
    } else {
      offdayCount += 1;
    }
  }

  let maxCount = 0;
  for (const item of counts.values()) {
    if (item.count > maxCount) maxCount = item.count;
  }

  const total = records.length;
  const stats: DayOfWeekStat[] = DAY_NAMES.map(({ index, name, shortName }) => {
    const data = counts.get(index) ?? { count: 0, totalAmount: 0 };
    return {
      dayIndex: index,
      dayName: name,
      shortName,
      count: data.count,
      totalAmount: data.totalAmount,
      percentage: total > 0 ? (data.count / total) * 100 : 0,
      isPeak: maxCount > 0 && data.count === maxCount,
      isWorkDay: workDays.includes(index),
    };
  });

  const peakDay = maxCount > 0 ? (stats.find((s) => s.count === maxCount) ?? null) : null;
  const weekdayPercentage = total > 0 ? (weekdayCount / total) * 100 : 0;
  const weekendPercentage = total > 0 ? (weekendCount / total) * 100 : 0;
  const workdayPercentage = total > 0 ? (workdayCount / total) * 100 : 0;
  const offdayPercentage = total > 0 ? (offdayCount / total) * 100 : 0;

  return {
    stats,
    peakDay,
    workdayCount,
    offdayCount,
    workdayPercentage,
    offdayPercentage,
    weekdayCount,
    weekendCount,
    weekdayPercentage,
    weekendPercentage,
  };
}

export function calculateTimeOfDayStats(records: ParkingSamanRecord[]): {
  stats: TimeOfDayStat[];
  peakPeriod: TimeOfDayStat | null;
} {
  const counts = new Map<TimePeriodKey, { count: number; totalAmount: number }>();
  for (const cfg of TIME_PERIOD_CONFIGS) {
    counts.set(cfg.period, { count: 0, totalAmount: 0 });
  }

  for (const record of records) {
    const d = new Date(record.occurredAt);
    if (Number.isNaN(d.getTime())) continue;
    const config = TIME_PERIOD_CONFIGS.find((cfg) => cfg.period === getRecordTimePeriod(record));
    if (config) {
      const current = counts.get(config.period) ?? { count: 0, totalAmount: 0 };
      counts.set(config.period, {
        count: current.count + 1,
        totalAmount: current.totalAmount + (Number.isFinite(record.amount) ? record.amount : 0),
      });
    }
  }

  let maxCount = 0;
  for (const item of counts.values()) {
    if (item.count > maxCount) maxCount = item.count;
  }

  const total = records.length;
  const stats: TimeOfDayStat[] = TIME_PERIOD_CONFIGS.map((cfg) => {
    const data = counts.get(cfg.period) ?? { count: 0, totalAmount: 0 };
    return {
      period: cfg.period,
      label: cfg.label,
      rangeLabel: cfg.rangeLabel,
      count: data.count,
      totalAmount: data.totalAmount,
      percentage: total > 0 ? (data.count / total) * 100 : 0,
      isPeak: maxCount > 0 && data.count === maxCount,
    };
  });

  const knownStats = stats.filter((stat) => stat.period !== 'unknown' && stat.count > 0);
  const peakPeriod = [...knownStats].sort((a, b) => b.count - a.count)[0] ?? null;

  return { stats, peakPeriod };
}

export function calculateStreakAndIntervals(
  records: ParkingSamanRecord[],
  now: Date = new Date(),
): {
  currentStreakDays: number;
  longestStreakDays: number;
  averageIntervalDays: number;
} {
  if (records.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0, averageIntervalDays: 0 };
  }

  // Sort chronological: oldest to newest
  const sorted = [...records]
    .filter((r) => !Number.isNaN(new Date(r.occurredAt).getTime()))
    .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());

  if (sorted.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0, averageIntervalDays: 0 };
  }

  const nowDayNumber = toCalendarDayNumber(now);
  const latestDate = new Date(sorted[sorted.length - 1].occurredAt);
  const latestDayNumber = toCalendarDayNumber(latestDate);
  const currentStreakDays = Math.max(0, nowDayNumber - latestDayNumber);

  let longestGap = 0;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const d1 = toCalendarDayNumber(new Date(sorted[i].occurredAt));
    const d2 = toCalendarDayNumber(new Date(sorted[i + 1].occurredAt));
    const gap = Math.max(0, d2 - d1);
    if (gap > longestGap) {
      longestGap = gap;
    }
  }

  // If the current streak exceeds past intervals, update longest streak
  const longestStreakDays = Math.max(longestGap, currentStreakDays);

  // Average interval = total days between first and last / (count - 1)
  let averageIntervalDays = 0;
  if (sorted.length >= 2) {
    const firstDayNumber = toCalendarDayNumber(new Date(sorted[0].occurredAt));
    const totalDaySpan = Math.max(1, latestDayNumber - firstDayNumber);
    averageIntervalDays = totalDaySpan / (sorted.length - 1);
  }

  return {
    currentStreakDays,
    longestStreakDays,
    averageIntervalDays,
  };
}

export function calculateMonthlyBreakdown(records: ParkingSamanRecord[], now: Date = new Date()): {
  monthlyBreakdown: MonthlyBreakdownItem[];
  highestMonth: MonthlyBreakdownItem | null;
} {
  const monthMap = new Map<string, { year: number; month: number; count: number; totalAmount: number }>();

  for (const record of records) {
    const d = new Date(record.occurredAt);
    if (Number.isNaN(d.getTime())) continue;
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const current = monthMap.get(monthKey) ?? { year, month, count: 0, totalAmount: 0 };
    monthMap.set(monthKey, {
      year,
      month,
      count: current.count + 1,
      totalAmount: current.totalAmount + (Number.isFinite(record.amount) ? record.amount : 0),
    });
  }

  // Include ticket-free months from the first record through the current month.
  const currentMonthIndex = now.getFullYear() * 12 + now.getMonth();
  if (monthMap.size > 0) {
    const firstMonthIndex = Math.min(...Array.from(monthMap.values(), ({ year, month }) => year * 12 + month - 1));
    for (let index = firstMonthIndex; index <= currentMonthIndex; index += 1) {
      const year = Math.floor(index / 12);
      const month = (index % 12) + 1;
      const key = `${year}-${String(month).padStart(2, '0')}`;
      if (!monthMap.has(key)) monthMap.set(key, { year, month, count: 0, totalAmount: 0 });
    }
  }

  const formatter = new Intl.DateTimeFormat('en-MY', { month: 'short', year: 'numeric' });
  const items: MonthlyBreakdownItem[] = Array.from(monthMap.entries()).map(([monthKey, val]) => {
    const sampleDate = new Date(val.year, val.month - 1, 1);
    return {
      monthKey,
      monthLabel: formatter.format(sampleDate),
      year: val.year,
      month: val.month,
      count: val.count,
      totalAmount: val.totalAmount,
      isCurrentMonth: val.year * 12 + val.month - 1 === currentMonthIndex,
    };
  });

  // Sort descending: newest month first
  items.sort((a, b) => b.monthKey.localeCompare(a.monthKey));

  let highestMonth: MonthlyBreakdownItem | null = null;
  let maxCount = 0;
  for (const item of items) {
    if (item.count > maxCount) {
      maxCount = item.count;
      highestMonth = item;
    }
  }

  return { monthlyBreakdown: items, highestMonth };
}

export function calculateLocationNotes(records: ParkingSamanRecord[]): {
  hotspots: NoteHotspot[];
  taggedCount: number;
  untaggedCount: number;
} {
  const noteMap = new Map<string, { originalText: string; count: number; totalAmount: number }>();
  let taggedCount = 0;
  let untaggedCount = 0;

  for (const record of records) {
    const text = (record.note ?? '').trim();
    if (!text) {
      untaggedCount += 1;
      continue;
    }
    taggedCount += 1;
    const key = text.toLowerCase();
    const current = noteMap.get(key) ?? { originalText: text, count: 0, totalAmount: 0 };
    noteMap.set(key, {
      originalText: current.originalText,
      count: current.count + 1,
      totalAmount: current.totalAmount + (Number.isFinite(record.amount) ? record.amount : 0),
    });
  }

  const hotspots: NoteHotspot[] = Array.from(noteMap.values())
    .map((item) => ({
      text: item.originalText,
      count: item.count,
      totalAmount: item.totalAmount,
    }))
    .sort((a, b) => b.count - a.count || b.totalAmount - a.totalAmount)
    .slice(0, 5);

  return { hotspots, taggedCount, untaggedCount };
}

export function countDayOccurrences(startIso: string, endIso: string): Map<number, number> {
  const counts = new Map<number, number>();
  for (let i = 0; i < 7; i += 1) counts.set(i, 0);

  const startDate = new Date(startIso);
  const endDate = new Date(endIso);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return counts;

  const [earlier, later] = startDate.getTime() <= endDate.getTime() ? [startDate, endDate] : [endDate, startDate];
  const cur = new Date(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  const stop = new Date(later.getFullYear(), later.getMonth(), later.getDate());

  while (cur.getTime() <= stop.getTime()) {
    const day = cur.getDay();
    counts.set(day, (counts.get(day) ?? 0) + 1);
    cur.setDate(cur.getDate() + 1);
  }
  return counts;
}

export function calculateWinRateAnalysis(
  records: ParkingSamanRecord[],
  workDays: number[] = [2, 3, 4],
  benchmarkDailyRate = 8.40,
  now: Date = new Date(),
): WinRateAnalysis {
  if (records.length === 0) {
    const dayOdds: DayOddsStat[] = DAY_NAMES.map(({ index, name, shortName }) => ({
      dayIndex: index,
      dayName: name,
      shortName,
      totalDays: 0,
      samanCount: 0,
      ticketDays: 0,
      cleanCount: 0,
      winRate: 100,
      isWorkDay: workDays.includes(index),
    }));
    return {
      totalOfficeDays: 0,
      cleanOfficeDays: 0,
      samanOfficeDays: 0,
      overallWinRate: 100,
      dayOdds,
      benchmarkDailyRate,
      legalParkingTotal: 0,
      netSavings: 0,
      savingsPercentage: 0,
      expectedDailySavings: 0,
    };
  }

  const sorted = [...records]
    .filter((r) => !Number.isNaN(new Date(r.occurredAt).getTime()))
    .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());

  if (!sorted.length) return calculateWinRateAnalysis([], workDays, benchmarkDailyRate, now);
  const firstIso = sorted[0].occurredAt;
  const lastIso = now.toISOString();
  const dayOccurrences = toCalendarDayNumber(new Date(firstIso)) <= toCalendarDayNumber(now)
    ? countDayOccurrences(firstIso, lastIso) : new Map<number, number>();

  const samanCountsByDay = new Map<number, number>();
  const ticketDatesByDay = new Map<number, Set<number>>();
  for (let i = 0; i < 7; i += 1) samanCountsByDay.set(i, 0);

  for (const record of records) {
    const d = new Date(record.occurredAt);
    if (Number.isNaN(d.getTime())) continue;
    const day = d.getDay();
    if (toCalendarDayNumber(d) > toCalendarDayNumber(now)) continue;
    samanCountsByDay.set(day, (samanCountsByDay.get(day) ?? 0) + 1);
    const dates = ticketDatesByDay.get(day) ?? new Set<number>();
    dates.add(toCalendarDayNumber(d));
    ticketDatesByDay.set(day, dates);
  }

  const dayOdds: DayOddsStat[] = DAY_NAMES.map(({ index, name, shortName }) => {
    const totalDays = dayOccurrences.get(index) ?? 0;
    const samanCount = samanCountsByDay.get(index) ?? 0;
    const ticketDays = ticketDatesByDay.get(index)?.size ?? 0;
    const cleanCount = Math.max(0, totalDays - ticketDays);
    const winRate = totalDays > 0 ? (cleanCount / totalDays) * 100 : (samanCount === 0 ? 100 : 0);
    return {
      dayIndex: index,
      dayName: name,
      shortName,
      totalDays,
      samanCount,
      ticketDays,
      cleanCount,
      winRate,
      isWorkDay: workDays.includes(index),
    };
  });

  let totalOfficeDays = 0;
  let samanOfficeDays = 0;
  for (const day of new Set(workDays)) {
    totalOfficeDays += dayOccurrences.get(day) ?? 0;
    samanOfficeDays += ticketDatesByDay.get(day)?.size ?? 0;
  }

  const cleanOfficeDays = Math.max(0, totalOfficeDays - samanOfficeDays);
  const overallWinRate = totalOfficeDays > 0 ? (cleanOfficeDays / totalOfficeDays) * 100 : 100;

  const totalAmount = records.reduce((sum, r) => sum + (Number.isFinite(r.amount) ? r.amount : 0), 0);
  const legalParkingTotal = totalOfficeDays * benchmarkDailyRate;
  const netSavings = legalParkingTotal - totalAmount;
  const savingsPercentage = legalParkingTotal > 0 ? (netSavings / legalParkingTotal) * 100 : 0;
  const actualDailyCost = totalOfficeDays > 0 ? totalAmount / totalOfficeDays : 0;
  const expectedDailySavings = benchmarkDailyRate - actualDailyCost;

  return {
    totalOfficeDays,
    cleanOfficeDays,
    samanOfficeDays,
    overallWinRate,
    dayOdds,
    benchmarkDailyRate,
    legalParkingTotal,
    netSavings,
    savingsPercentage,
    expectedDailySavings,
  };
}

export function calculateSamanAnalysis(
  records: ParkingSamanRecord[],
  now: Date = new Date(),
  workDays: number[] = [2, 3, 4],
  benchmarkDailyRate = 8.40,
): SamanAnalysis {
  const totalRecords = records.length;
  const totalAmount = records.reduce((sum, r) => sum + (Number.isFinite(r.amount) ? r.amount : 0), 0);
  const averagePerRecord = totalRecords > 0 ? totalAmount / totalRecords : 0;

  const {
    stats: dayOfWeekStats,
    peakDay,
    workdayCount,
    offdayCount,
    workdayPercentage,
    offdayPercentage,
    weekdayCount,
    weekendCount,
    weekdayPercentage,
    weekendPercentage,
  } = calculateDayOfWeekStats(records, workDays);

  const { stats: timeOfDayStats, peakPeriod: peakTimePeriod } = calculateTimeOfDayStats(records);
  const { currentStreakDays, longestStreakDays, averageIntervalDays } = calculateStreakAndIntervals(records, now);
  const { monthlyBreakdown, highestMonth } = calculateMonthlyBreakdown(records, now);
  const { hotspots: topHotspots, taggedCount, untaggedCount } = calculateLocationNotes(records);

  // Tracking continues through today, including days since the last recorded saman.
  let trackedDays = 1;
  let trackedWorkDays = 0;
  let intervalWorkDays = 0;
  if (records.length > 0) {
    const sorted = [...records]
      .filter((r) => !Number.isNaN(new Date(r.occurredAt).getTime()))
      .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
    if (sorted.length > 0) {
      const currentIso = now.toISOString();
      trackedDays = new Date(sorted[0].occurredAt).getTime() <= now.getTime()
        ? countTrackedCalendarDays(sorted[0].occurredAt, currentIso) : 1;
      trackedWorkDays = new Date(sorted[0].occurredAt).getTime() <= now.getTime()
        ? countTrackedWorkDays(sorted[0].occurredAt, currentIso, workDays) : 0;
      if (sorted.length >= 2) {
        intervalWorkDays = countTrackedWorkDays(sorted[0].occurredAt, sorted[sorted.length - 1].occurredAt, workDays);
      }
    }
  }

  const averagePerDay = totalAmount / trackedDays;
  const averagePer30Days = averagePerDay * 30;
  const projectedAnnualCost = averagePerDay * 365;
  const averagePerWorkDay = trackedWorkDays > 0 ? totalAmount / trackedWorkDays : 0;
  const averageWorkDayInterval = records.length >= 2 ? intervalWorkDays / (records.length - 1) : 0;
  const winRateAnalysis = calculateWinRateAnalysis(records, workDays, benchmarkDailyRate, now);

  return {
    totalRecords,
    totalAmount,
    averagePerRecord,
    currentStreakDays,
    longestStreakDays,
    averageIntervalDays,
    dayOfWeekStats,
    peakDay,
    workDays,
    workdayCount,
    offdayCount,
    workdayPercentage,
    offdayPercentage,
    trackedWorkDays,
    averagePerWorkDay,
    averageWorkDayInterval,
    weekdayCount,
    weekendCount,
    weekdayPercentage,
    weekendPercentage,
    timeOfDayStats,
    peakTimePeriod,
    monthlyBreakdown,
    trackedDays,
    averagePerDay,
    averagePer30Days,
    projectedAnnualCost,
    highestMonth,
    topHotspots,
    taggedCount,
    untaggedCount,
    dailyFineCost: averagePerDay,
    benchmarkDailyParkingCost: benchmarkDailyRate,
    winRateAnalysis,
  };
}
