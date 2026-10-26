export interface ParkingSamanState {
  records: ParkingSamanRecord[];
  pictureDateImportVersion?: number;
  workDays?: number[];
  benchmarkDailyRate?: number;
}

export interface ParkingSamanRecord {
  id: string;
  occurredAt: string;
  amount: number;
  note: string;
  createdAt: string;
  /** Absent on legacy records: the stored clock time has not been verified. */
  incidentTimeStatus?: 'known' | 'captured' | 'unknown' | 'unverified';
}

export interface DayOfWeekStat {
  dayIndex: number; // 1 = Monday ... 6 = Saturday, 0 = Sunday
  dayName: string;
  shortName: string;
  count: number;
  percentage: number;
  totalAmount: number;
  isPeak: boolean;
  isWorkDay: boolean;
}

export type TimePeriodKey = 'overnight' | 'morning' | 'midday' | 'afternoon' | 'evening' | 'unknown';

export interface TimeOfDayStat {
  period: TimePeriodKey;
  label: string;
  rangeLabel: string;
  count: number;
  percentage: number;
  totalAmount: number;
  isPeak: boolean;
}

export interface MonthlyBreakdownItem {
  monthKey: string; // '2026-08'
  monthLabel: string; // 'Aug 2026'
  year: number;
  month: number;
  count: number;
  totalAmount: number;
  isCurrentMonth: boolean;
}

export interface NoteHotspot {
  text: string;
  count: number;
  totalAmount: number;
}

export interface DayOddsStat {
  dayIndex: number;
  dayName: string;
  shortName: string;
  totalDays: number;
  samanCount: number;
  ticketDays: number;
  cleanCount: number;
  winRate: number;
  isWorkDay: boolean;
}

export interface WinRateAnalysis {
  totalOfficeDays: number;
  cleanOfficeDays: number;
  samanOfficeDays: number;
  overallWinRate: number;
  dayOdds: DayOddsStat[];
  benchmarkDailyRate: number;
  legalParkingTotal: number;
  netSavings: number;
  savingsPercentage: number;
  expectedDailySavings: number;
}

export interface SamanAnalysis {
  totalRecords: number;
  totalAmount: number;
  averagePerRecord: number;

  // Streaks & Cadence
  currentStreakDays: number;
  longestStreakDays: number;
  averageIntervalDays: number;

  // Days of Week & Workdays
  dayOfWeekStats: DayOfWeekStat[];
  peakDay: DayOfWeekStat | null;
  workDays: number[];
  workdayCount: number;
  offdayCount: number;
  workdayPercentage: number;
  offdayPercentage: number;
  trackedWorkDays: number;
  averagePerWorkDay: number;
  averageWorkDayInterval: number;
  weekdayCount: number;
  weekendCount: number;
  weekdayPercentage: number;
  weekendPercentage: number;

  // Time of Day
  timeOfDayStats: TimeOfDayStat[];
  peakTimePeriod: TimeOfDayStat | null;

  // Monthly Breakdown & Run-rate
  monthlyBreakdown: MonthlyBreakdownItem[];
  trackedDays: number;
  averagePerDay: number;
  averagePer30Days: number;
  projectedAnnualCost: number;
  highestMonth: MonthlyBreakdownItem | null;

  // Notes & Locations
  topHotspots: NoteHotspot[];
  taggedCount: number;
  untaggedCount: number;

  // Benchmark comparison & Win Rate
  dailyFineCost: number;
  benchmarkDailyParkingCost: number; // standard council parking meters ~RM 8.40/day
  winRateAnalysis: WinRateAnalysis;
}
