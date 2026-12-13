'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_WORK_HOLIDAYS_2027,
  formatHolidayCountdown,
  formatHolidayDate,
  getHolidayWeekday,
} from '@/src/data/workHolidays';
import {
  calculateLeaveMetrics,
  calculateTotalScheduledAl,
  enumerateIsoDates,
  formatAlDaysValue,
  formatLeaveRange,
} from '@/src/data/workLeave';
import { DEFAULT_WORK_LEAVE_BALANCE } from '@/src/state/defaults';
import type { WorkLogState } from '@/src/types/work';

interface WorkDashboardCardProps {
  workLog: WorkLogState;
  onOpen: () => void;
}

function getLocalTodayIso() {
  const now = new Date();
  const shifted = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 10);
}

export function WorkDashboardCard({ workLog, onOpen }: WorkDashboardCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const syncNow = () => {
      if (!document.hidden) setNowMs(Date.now());
    };
    const interval = window.setInterval(syncNow, 1000);
    document.addEventListener('visibilitychange', syncNow);
    window.addEventListener('focus', syncNow);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', syncNow);
      window.removeEventListener('focus', syncNow);
    };
  }, []);

  const todayIso = getLocalTodayIso();
  const holidays = useMemo(() => workLog.holidays ?? DEFAULT_WORK_HOLIDAYS_2027, [workLog.holidays]);
  const leaveBalance = workLog.leaveBalance ?? DEFAULT_WORK_LEAVE_BALANCE;
  const leaveEntries = useMemo(() => workLog.leaveEntries ?? [], [workLog.leaveEntries]);

  const holidayDates = useMemo(() => new Set(holidays.map((item) => item.date)), [holidays]);

  const nextHoliday = useMemo(
    () => [...holidays].sort((a, b) => a.date.localeCompare(b.date)).find((item) => item.date >= todayIso) ?? null,
    [holidays, todayIso],
  );

  const nextHolidayCountdown = nextHoliday ? formatHolidayCountdown(nextHoliday.date, nowMs) : null;

  const nextLeave = useMemo(() => {
    const upcoming = [...leaveEntries]
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .find((entry) => entry.endDate >= todayIso);
    if (!upcoming) return null;

    const otherDates = new Set<string>();
    for (const entry of leaveEntries) {
      if (entry.id === upcoming.id) continue;
      for (const date of enumerateIsoDates(entry.startDate, entry.endDate)) {
        otherDates.add(date);
      }
    }
    const metrics = calculateLeaveMetrics(upcoming.startDate, upcoming.endDate, holidayDates, otherDates);
    return { entry: upcoming, metrics };
  }, [holidayDates, leaveEntries, todayIso]);

  const totalAl = leaveBalance.current + leaveBalance.nextYear;
  const scheduledAl = useMemo(
    () => calculateTotalScheduledAl(leaveEntries, holidayDates),
    [holidayDates, leaveEntries],
  );
  const remainingAl = totalAl - scheduledAl;

  return (
    <section className="dashboard-module-card dashboard-work-card" aria-labelledby="dashboard-work-title">
      <div className="dashboard-module-heading">
        <div className="module-title-wrap">
          <p>Work</p>
          <h2 id="dashboard-work-title">Holidays &amp; annual leave</h2>
        </div>
        <button type="button" aria-label="Open Work workspace" onClick={onOpen}>
          Open Work <span aria-hidden="true">→</span>
        </button>
      </div>

      <dl className="dashboard-work-grid">
        <div className="dashboard-work-stat">
          <dt>Next public holiday</dt>
          <dd>
            {nextHoliday ? (
              <>
                <span className="dashboard-work-primary">{nextHoliday.name}</span>
                <div className="dashboard-work-subrow">
                  <small>{formatHolidayDate(nextHoliday.date)}, {getHolidayWeekday(nextHoliday.date)}</small>
                  {nextHolidayCountdown ? (
                    <span
                      role="timer"
                      aria-live="off"
                      aria-label={`Countdown to ${nextHoliday.name}: ${nextHolidayCountdown.ariaLabel}`}
                      className="dashboard-work-countdown"
                    >
                      {nextHolidayCountdown.text}
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <span className="dashboard-work-muted">No upcoming holidays</span>
            )}
          </dd>
        </div>

        <div className="dashboard-work-stat">
          <dt>Next planned AL break</dt>
          <dd>
            {nextLeave ? (
              <>
                <span className="dashboard-work-primary">
                  {formatLeaveRange(nextLeave.entry.startDate, nextLeave.entry.endDate)}
                </span>
                <small>
                  {nextLeave.metrics.alDays} {nextLeave.metrics.alDays === 1 ? 'AL day' : 'AL days'}
                  {nextLeave.metrics.consecutiveDaysOff > nextLeave.metrics.alDays
                    ? `, ${nextLeave.metrics.consecutiveDaysOff} days off`
                    : ''}
                  {nextLeave.entry.note ? ` (${nextLeave.entry.note})` : ''}
                </small>
              </>
            ) : (
              <>
                <span className="dashboard-work-muted">No AL scheduled yet</span>
                <small>Plan long weekends in the AL Calendar</small>
              </>
            )}
          </dd>
        </div>

        <div className="dashboard-work-stat">
          <dt>Annual leave remaining</dt>
          <dd>
            <span className={`dashboard-work-primary dashboard-work-al-value${remainingAl < 0 ? ' is-over-limit' : ''}`}>
              {scheduledAl > 0
                ? `${formatAlDaysValue(remainingAl)} of ${formatAlDaysValue(totalAl)} days`
                : `${formatAlDaysValue(totalAl)} days`}
            </span>
            <small>
              {scheduledAl > 0
                ? `${formatAlDaysValue(scheduledAl)} scheduled from ${formatAlDaysValue(leaveBalance.current)} + ${formatAlDaysValue(leaveBalance.nextYear)}`
                : `${formatAlDaysValue(leaveBalance.current)} current + ${formatAlDaysValue(leaveBalance.nextYear)} next year`}
            </small>
          </dd>
        </div>
      </dl>
    </section>
  );
}
