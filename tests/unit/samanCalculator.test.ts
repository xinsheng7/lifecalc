import { describe, expect, it } from 'vitest';
import type { ParkingSamanRecord } from '@/src/types/parking';
import {
  calculateDayOfWeekStats,
  calculateLocationNotes,
  calculateMonthlyBreakdown,
  calculateSamanAnalysis,
  calculateStreakAndIntervals,
  calculateTimeOfDayStats,
  calculateWinRateAnalysis,
  countDayOccurrences,
  countTrackedCalendarDays,
} from '@/src/utils/samanCalculator';

describe('samanCalculator', () => {
  const sampleRecords: ParkingSamanRecord[] = [
    // 2026-08-27 is Thursday (dayIndex 4) at 10:15 (Morning)
    { id: '1', occurredAt: new Date(2026, 7, 27, 10, 15).toISOString(), amount: 10, note: 'Bangsar', createdAt: new Date(2026, 7, 27, 10, 15).toISOString() },
    // 2026-08-26 is Wednesday (dayIndex 3) at 14:30 (Afternoon)
    { id: '2', occurredAt: new Date(2026, 7, 26, 14, 30).toISOString(), amount: 20, note: 'Bangsar', createdAt: new Date(2026, 7, 26, 14, 30).toISOString() },
    // 2026-08-20 is Thursday (dayIndex 4) at 18:00 (Evening)
    { id: '3', occurredAt: new Date(2026, 7, 20, 18, 0).toISOString(), amount: 10, note: 'SS15', createdAt: new Date(2026, 7, 20, 18, 0).toISOString() },
    // 2026-08-13 is Thursday (dayIndex 4) at 22:00 (Night)
    { id: '4', occurredAt: new Date(2026, 7, 13, 22, 0).toISOString(), amount: 10, note: '', createdAt: new Date(2026, 7, 13, 22, 0).toISOString() },
    // 2026-07-15 is Wednesday (dayIndex 3) at 11:00 (Morning)
    { id: '5', occurredAt: new Date(2026, 6, 15, 11, 0).toISOString(), amount: 10, note: 'SS15', createdAt: new Date(2026, 6, 15, 11, 0).toISOString() },
  ].map(record => ({ ...record, incidentTimeStatus: 'known' as const }));

  it('calculates tracked calendar days accurately', () => {
    expect(countTrackedCalendarDays('2026-08-01T00:00:00.000Z', '2026-08-03T00:00:00.000Z')).toBe(3);
    expect(countTrackedCalendarDays('2026-08-01T12:00:00.000Z', '2026-08-01T14:00:00.000Z')).toBe(1);
  });

  it('computes day of week distribution and identifies peak day and office days', () => {
    const result = calculateDayOfWeekStats(sampleRecords, [2, 3, 4]);
    expect(result.weekdayCount).toBe(5);
    expect(result.weekendCount).toBe(0);
    expect(result.workdayCount).toBe(5);
    expect(result.offdayCount).toBe(0);
    expect(result.workdayPercentage).toBe(100);

    const thursday = result.stats.find((s) => s.dayName === 'Thursday');
    expect(thursday).toBeDefined();
    expect(thursday?.count).toBe(3);
    expect(thursday?.isPeak).toBe(true);
    expect(thursday?.isWorkDay).toBe(true);

    const monday = result.stats.find((s) => s.dayName === 'Monday');
    expect(monday?.isWorkDay).toBe(false);

    const wednesday = result.stats.find((s) => s.dayName === 'Wednesday');
    expect(wednesday?.count).toBe(2);
    expect(wednesday?.isPeak).toBe(false);
    expect(wednesday?.isWorkDay).toBe(true);

    expect(result.peakDay?.dayName).toBe('Thursday');
  });

  it('computes time of day segments accurately across full-day windows', () => {
    const result = calculateTimeOfDayStats(sampleRecords);
    expect(result.stats).toHaveLength(6);
    const morning = result.stats.find((s) => s.period === 'morning');
    const midday = result.stats.find((s) => s.period === 'midday');
    const afternoon = result.stats.find((s) => s.period === 'afternoon');

    expect(morning?.label).toBe('Morning');
    expect(morning?.rangeLabel).toBe('6:00 AM – 12:00 PM');
    expect(morning?.count).toBe(2);

    expect(midday?.label).toBe('Midday / Lunch');
    expect(midday?.rangeLabel).toBe('12:00 PM – 2:00 PM');
    expect(midday?.count).toBe(0);

    expect(afternoon?.label).toBe('Afternoon');
    expect(afternoon?.rangeLabel).toBe('2:00 PM – 6:00 PM');
    expect(afternoon?.count).toBe(1);

    expect(result.peakPeriod?.period).toBe('morning');
  });

  it('calculates clean streaks and interval cadence', () => {
    const fixedNow = new Date(2026, 8, 6); // 10 days after 2026-08-27
    const result = calculateStreakAndIntervals(sampleRecords, fixedNow);

    expect(result.currentStreakDays).toBe(10);
    // 2026-07-15 to 2026-08-13 is 29 days gap
    expect(result.longestStreakDays).toBe(29);
    // First record: July 15 (day 20651), Latest: Aug 27 (day 20694). Span = 43 days over 4 intervals = 10.75 days
    expect(result.averageIntervalDays).toBeCloseTo(10.75, 1);
  });

  it('aggregates monthly breakdown sorted by newest first', () => {
    const result = calculateMonthlyBreakdown(sampleRecords, new Date(2026, 9, 5));
    expect(result.monthlyBreakdown).toHaveLength(4);
    expect(result.monthlyBreakdown[0]).toMatchObject({
      monthKey: '2026-10', count: 0, totalAmount: 0, isCurrentMonth: true,
    });
    expect(result.monthlyBreakdown[1]).toMatchObject({
      monthKey: '2026-09', count: 0, totalAmount: 0, isCurrentMonth: false,
    });
    expect(result.monthlyBreakdown[2].monthKey).toBe('2026-08');
    expect(result.monthlyBreakdown[2].count).toBe(4);
    expect(result.monthlyBreakdown[2].totalAmount).toBe(50);
    expect(result.monthlyBreakdown[3].monthKey).toBe('2026-07');
    expect(result.monthlyBreakdown[3].count).toBe(1);
    expect(result.highestMonth?.monthKey).toBe('2026-08');
  });

  it('fills gaps between records across years without changing recorded totals', () => {
    const records = [
      { ...sampleRecords[0], occurredAt: new Date(2025, 11, 12).toISOString() },
      { ...sampleRecords[1], occurredAt: new Date(2026, 1, 10).toISOString() },
    ];
    const result = calculateMonthlyBreakdown(records, new Date(2026, 2, 5));
    expect(result.monthlyBreakdown.map(({ monthKey, count, totalAmount }) => ({ monthKey, count, totalAmount }))).toEqual([
      { monthKey: '2026-03', count: 0, totalAmount: 0 },
      { monthKey: '2026-02', count: 1, totalAmount: 20 },
      { monthKey: '2026-01', count: 0, totalAmount: 0 },
      { monthKey: '2025-12', count: 1, totalAmount: 10 },
    ]);
    expect(calculateMonthlyBreakdown([], new Date(2026, 9, 5)).monthlyBreakdown).toEqual([]);
  });

  it('aggregates note locations and ranks top hotspots', () => {
    const result = calculateLocationNotes(sampleRecords);
    expect(result.taggedCount).toBe(4);
    expect(result.untaggedCount).toBe(1);
    expect(result.hotspots).toHaveLength(2);
    expect(result.hotspots[0].text).toBe('Bangsar');
    expect(result.hotspots[0].count).toBe(2);
    expect(result.hotspots[1].text).toBe('SS15');
    expect(result.hotspots[1].count).toBe(2);
  });

  it('produces full aggregated analysis', () => {
    const fixedNow = new Date(2026, 8, 6);
    const analysis = calculateSamanAnalysis(sampleRecords, fixedNow);

    expect(analysis.totalRecords).toBe(5);
    expect(analysis.totalAmount).toBe(60);
    expect(analysis.averagePerRecord).toBe(12);
    expect(analysis.peakDay?.dayName).toBe('Thursday');
    expect(analysis.peakTimePeriod?.period).toBe('morning');
    expect(analysis.currentStreakDays).toBe(10);
    expect(analysis.trackedDays).toBe(54);
    expect(analysis.averagePerDay).toBeCloseTo(60 / 54);
    expect(analysis.averagePer30Days).toBeCloseTo((60 / 54) * 30);
    expect(analysis.trackedWorkDays).toBeGreaterThan(0);
    expect(analysis.averagePerWorkDay).toBeGreaterThan(0);
    expect(analysis.workdayPercentage).toBe(100);
    expect(analysis.projectedAnnualCost).toBeGreaterThan(0);
  });

  it('handles empty records cleanly without throwing', () => {
    const analysis = calculateSamanAnalysis([]);
    expect(analysis.totalRecords).toBe(0);
    expect(analysis.totalAmount).toBe(0);
    expect(analysis.averagePerRecord).toBe(0);
    expect(analysis.peakDay).toBeNull();
    expect(analysis.peakTimePeriod).toBeNull();
    expect(analysis.currentStreakDays).toBe(0);
    expect(analysis.longestStreakDays).toBe(0);
    expect(analysis.averageIntervalDays).toBe(0);
    expect(analysis.monthlyBreakdown).toEqual([]);
    expect(analysis.topHotspots).toEqual([]);
    expect(analysis.winRateAnalysis.overallWinRate).toBe(100);
    expect(analysis.winRateAnalysis.totalOfficeDays).toBe(0);
  });

  it('counts day occurrences accurately across date ranges', () => {
    // 2026-08-01 (Saturday) to 2026-08-07 (Friday) is exactly 7 days, 1 for each day index 0..6
    const counts = countDayOccurrences(
      new Date(2026, 7, 1, 10, 0).toISOString(),
      new Date(2026, 7, 7, 10, 0).toISOString(),
    );
    expect(counts.get(0)).toBe(1); // Sunday
    expect(counts.get(1)).toBe(1); // Monday
    expect(counts.get(2)).toBe(1); // Tuesday
    expect(counts.get(3)).toBe(1); // Wednesday
    expect(counts.get(4)).toBe(1); // Thursday
    expect(counts.get(5)).toBe(1); // Friday
    expect(counts.get(6)).toBe(1); // Saturday

    // 14 days = 2 of each
    const countsTwoWeeks = countDayOccurrences(
      new Date(2026, 7, 1, 10, 0).toISOString(),
      new Date(2026, 7, 14, 10, 0).toISOString(),
    );
    for (let i = 0; i < 7; i += 1) {
      expect(countsTwoWeeks.get(i)).toBe(2);
    }
  });

  it('calculates win rate, clean days, and net savings vs benchmark', () => {
    // sampleRecords span 2026-07-15 (Wed) to 2026-08-27 (Thu)
    // Office days are [2, 3, 4] (Tue, Wed, Thu)
    const winRate = calculateWinRateAnalysis(sampleRecords, [2, 3, 4], 6.0, new Date(2026, 7, 27));

    expect(winRate.totalOfficeDays).toBeGreaterThan(0);
    expect(winRate.samanOfficeDays).toBe(5); // all 5 records are on Wed/Thu
    expect(winRate.cleanOfficeDays).toBe(winRate.totalOfficeDays - 5);
    expect(winRate.overallWinRate).toBeCloseTo(
      ((winRate.totalOfficeDays - 5) / winRate.totalOfficeDays) * 100,
      1,
    );

    // Tuesday had 0 samans -> 100% win rate
    const tueOdds = winRate.dayOdds.find((d) => d.dayName === 'Tuesday');
    expect(tueOdds?.samanCount).toBe(0);
    expect(tueOdds?.winRate).toBe(100);

    // Thursday had 3 samans
    const thuOdds = winRate.dayOdds.find((d) => d.dayName === 'Thursday');
    expect(thuOdds?.samanCount).toBe(3);
    expect(thuOdds?.winRate).toBeLessThan(100);

    // Legal parking benchmark vs fines paid
    expect(winRate.benchmarkDailyRate).toBe(6.0);
    expect(winRate.legalParkingTotal).toBe(winRate.totalOfficeDays * 6.0);
    expect(winRate.netSavings).toBe(winRate.legalParkingTotal - 60); // 60 total amount
  });

  it('handles user context of 19 samans over 131 office days correctly', () => {
    // 19 samans on Tue (5), Wed (5), Thu (9) across 131 office days
    // Overall win rate = 112 / 131 = 85.5%
    // At RM 6/day: 131 * 6 = RM 786 - RM 195 fines = RM 591 saved
    const mock19Records: ParkingSamanRecord[] = [];

    // Add 5 on Tue, 5 on Wed, 9 on Thu
    let id = 1;
    // We add the first record on Nov 12, 2025 and the last on Sep 10, 2026
    mock19Records.push({
      id: String(id++),
      occurredAt: new Date(2025, 10, 12, 17, 30).toISOString(),
      amount: 10,
      note: 'office',
      createdAt: new Date(2025, 10, 12).toISOString(),
    });
    // Add 4 more Wed
    for (let i = 0; i < 4; i += 1) {
      mock19Records.push({
        id: String(id++),
        occurredAt: new Date(2025, 11, 3 + i * 7, 17, 30).toISOString(),
        amount: 10,
        note: 'office',
        createdAt: new Date(2025, 11, 3 + i * 7).toISOString(),
      });
    }
    // Add 5 Tue
    for (let i = 0; i < 5; i += 1) {
      mock19Records.push({
        id: String(id++),
        occurredAt: new Date(2026, 0, 6 + i * 7, 18, 0).toISOString(),
        amount: 10,
        note: 'office',
        createdAt: new Date(2026, 0, 6 + i * 7).toISOString(),
      });
    }
    // Add 8 more Thu, ending on Sep 10, 2026 (Thu)
    for (let i = 0; i < 8; i += 1) {
      mock19Records.push({
        id: String(id++),
        occurredAt: new Date(2026, 2, 5 + i * 7, 18, 0).toISOString(),
        amount: 10,
        note: 'office',
        createdAt: new Date(2026, 2, 5 + i * 7).toISOString(),
      });
    }
    mock19Records.push({
      id: String(id++),
      occurredAt: new Date(2026, 8, 10, 18, 2).toISOString(), // Sep 10, 2026 (Thu)
      amount: 15,
      note: 'office',
      createdAt: new Date(2026, 8, 10).toISOString(),
    });

    expect(mock19Records).toHaveLength(19);

    const winRate = calculateWinRateAnalysis(mock19Records, [2, 3, 4], 8.40, new Date(2026, 8, 10, 18, 2));
    expect(winRate.totalOfficeDays).toBe(131);
    expect(winRate.samanOfficeDays).toBe(19);
    expect(winRate.cleanOfficeDays).toBe(112);
    expect(winRate.overallWinRate).toBeCloseTo(85.5, 1);
    expect(winRate.legalParkingTotal).toBeCloseTo(1100.40, 2);
    expect(winRate.netSavings).toBeCloseTo(905.40, 2);
    expect(winRate.expectedDailySavings).toBeCloseTo(6.91, 2);

    // Default rate should be 8.40
    const defaultWinRate = calculateWinRateAnalysis(mock19Records, [2, 3, 4], undefined, new Date(2026, 8, 10, 18, 2));
    expect(defaultWinRate.benchmarkDailyRate).toBe(8.40);
    expect(defaultWinRate.netSavings).toBeCloseTo(905.40, 2);
  });

  it('includes ticket-free days through today even with only one record', () => {
    const occurredAt = new Date(2026, 9, 1, 10, 0).toISOString(); // Thursday
    const record = { id: 'one', occurredAt, amount: 10, note: '', createdAt: occurredAt };
    const analysis = calculateSamanAnalysis([record], new Date(2026, 9, 7, 12, 0)); // Wednesday
    expect(analysis.trackedDays).toBe(7);
    expect(analysis.trackedWorkDays).toBe(3);
    expect(analysis.averagePerDay).toBeCloseTo(10 / 7);
    expect(analysis.averagePerWorkDay).toBeCloseTo(10 / 3);
    expect(analysis.winRateAnalysis.totalOfficeDays).toBe(3);
    expect(analysis.winRateAnalysis.cleanOfficeDays).toBe(2);
  });
});


