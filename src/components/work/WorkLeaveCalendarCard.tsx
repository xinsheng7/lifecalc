'use client';

import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, MouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  formatHolidayDate,
  isCompanyOrReplacementHoliday,
  isMeetingRescheduleHoliday,
} from '@/src/data/workHolidays';
import {
  CALENDAR_FULL_MONTHS,
  CALENDAR_MONTH_LABELS,
  CALENDAR_WEEKDAY_HEADERS,
  buildHolidayDateMap,
  calculateLeaveMetrics,
  calculateTotalScheduledAl,
  enumerateIsoDates,
  findBestLongWeekendSuggestions,
  formatAlDaysValue,
  formatLeaveRange,
  getFixedMonthSlots,
  groupSelectedDatesIntoRanges,
  isIsoWeekend,
  normalizeDateRange,
} from '@/src/data/workLeave';
import type { LeaveSuggestion } from '@/src/data/workLeave';
import type { WorkHoliday, WorkLeaveBalance, WorkLeaveEntry } from '@/src/types/work';

type CalendarViewMode = '2m' | '1m' | 'year';

const MINI_WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

interface WorkLeaveCalendarCardProps {
  holidays: WorkHoliday[];
  leaveBalance: WorkLeaveBalance;
  leaveEntries: WorkLeaveEntry[];
  todayIso: string;
  onUpdateLeaveBalance: (balance: WorkLeaveBalance) => Promise<boolean>;
  onSaveLeaveEntries: (entries: WorkLeaveEntry[], replaceId?: string | null) => Promise<boolean>;
  onDeleteLeaveEntry: (entry: WorkLeaveEntry) => Promise<boolean>;
}

interface MonthDescriptor {
  year: number;
  month: number;
}

function createLeaveId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `leave-${crypto.randomUUID()}`;
  }
  return `leave-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function addMonths(year: number, month: number, delta: number): MonthDescriptor {
  const shifted = new Date(Date.UTC(year, month + delta, 1));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() };
}

function getDefaultCalendarMonth(holidays: WorkHoliday[], todayIso: string): MonthDescriptor {
  const upcoming = [...holidays]
    .sort((a, b) => a.date.localeCompare(b.date))
    .find((holiday) => holiday.date >= todayIso);
  const anchor = upcoming?.date ?? holidays[0]?.date ?? '2027-01-01';
  const year = Number(anchor.slice(0, 4));
  const month = Number(anchor.slice(5, 7)) - 1;
  if (Number.isInteger(year) && Number.isInteger(month) && month >= 0 && month <= 11) {
    return { year, month };
  }
  return { year: 2027, month: 0 };
}

export function WorkLeaveCalendarCard({
  holidays,
  leaveBalance,
  leaveEntries,
  todayIso,
  onUpdateLeaveBalance,
  onSaveLeaveEntries,
  onDeleteLeaveEntry,
}: WorkLeaveCalendarCardProps) {
  const initialView = useMemo(() => getDefaultCalendarMonth(holidays, todayIso), [holidays, todayIso]);
  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('2m');

  const [selectedDates, setSelectedDates] = useState<Set<string>>(() => new Set());
  const [lastAnchorDate, setLastAnchorDate] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [dragAnchor, setDragAnchor] = useState<string | null>(null);
  const [dragCurrent, setDragCurrent] = useState<string | null>(null);
  const [dragMode, setDragMode] = useState<'add' | 'remove'>('add');
  const dragAnchorRef = useRef<string | null>(null);
  const dragCurrentRef = useRef<string | null>(null);
  const dragModeRef = useRef<'add' | 'remove'>('add');
  const dragMovedRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  const [editingBalance, setEditingBalance] = useState(false);
  const [balanceCurrentDraft, setBalanceCurrentDraft] = useState(String(leaveBalance.current));
  const [balanceNextYearDraft, setBalanceNextYearDraft] = useState(String(leaveBalance.nextYear));
  const [statusMessage, setStatusMessage] = useState<{ tone: 'neutral' | 'success' | 'error'; text: string }>({
    tone: 'neutral',
    text: 'Click multiple dates or drag across days (including across months).',
  });

  const holidayMap = useMemo(() => buildHolidayDateMap(holidays), [holidays]);
  const holidayDates = useMemo(() => new Set(holidayMap.keys()), [holidayMap]);

  const sortedEntries = useMemo(
    () => [...leaveEntries].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate)),
    [leaveEntries],
  );

  // Exclude the entry currently being edited so its dates can be modified freely.
  const lockedBookedByDate = useMemo(() => {
    const map = new Map<string, WorkLeaveEntry>();
    for (const entry of sortedEntries) {
      if (editingId && entry.id === editingId) continue;
      for (const date of enumerateIsoDates(entry.startDate, entry.endDate)) {
        map.set(date, entry);
      }
    }
    return map;
  }, [editingId, sortedEntries]);

  const lockedOffDates = useMemo(() => new Set(lockedBookedByDate.keys()), [lockedBookedByDate]);

  const totalAl = leaveBalance.current + leaveBalance.nextYear;
  const scheduledAl = useMemo(
    () => calculateTotalScheduledAl(sortedEntries, holidayDates),
    [holidayDates, sortedEntries],
  );
  const remainingAl = totalAl - scheduledAl;

  const editingExistingAlDays = useMemo(() => {
    if (!editingId) return 0;
    const existing = sortedEntries.find((entry) => entry.id === editingId);
    if (!existing) return 0;
    return calculateLeaveMetrics(existing.startDate, existing.endDate, holidayDates).alDays;
  }, [editingId, holidayDates, sortedEntries]);

  const visibleMonths = useMemo<MonthDescriptor[]>(() => {
    const first = { year: viewYear, month: viewMonth };
    return viewMode === '2m' ? [first, addMonths(viewYear, viewMonth, 1)] : [first];
  }, [viewMode, viewMonth, viewYear]);

  const yearSuggestions = useMemo(
    () => findBestLongWeekendSuggestions(viewYear, holidays, sortedEntries),
    [holidays, sortedEntries, viewYear],
  );

  const monthIndicators = useMemo(() => {
    const yearPrefix = `${String(viewYear).padStart(4, '0')}-`;
    const phCounts = new Array<number>(12).fill(0);
    const alCounts = new Array<number>(12).fill(0);
    const pendingCounts = new Array<number>(12).fill(0);

    for (const holiday of holidays) {
      if (!holiday.date.startsWith(yearPrefix)) continue;
      const monthIdx = Number(holiday.date.slice(5, 7)) - 1;
      if (monthIdx >= 0 && monthIdx < 12) phCounts[monthIdx] += 1;
    }

    const countedAlWorkdays = new Set<string>();
    for (const entry of sortedEntries) {
      for (const date of enumerateIsoDates(entry.startDate, entry.endDate)) {
        if (!date.startsWith(yearPrefix)) continue;
        if (isIsoWeekend(date) || holidayDates.has(date) || countedAlWorkdays.has(date)) continue;
        countedAlWorkdays.add(date);
        const monthIdx = Number(date.slice(5, 7)) - 1;
        if (monthIdx >= 0 && monthIdx < 12) alCounts[monthIdx] += 1;
      }
    }

    for (const date of selectedDates) {
      if (!date.startsWith(yearPrefix)) continue;
      const monthIdx = Number(date.slice(5, 7)) - 1;
      if (monthIdx >= 0 && monthIdx < 12) pendingCounts[monthIdx] += 1;
    }

    return { phCounts, alCounts, pendingCounts };
  }, [holidayDates, holidays, selectedDates, sortedEntries, viewYear]);

  const activeDragRange = useMemo(() => {
    if (!dragAnchor || !dragCurrent) return null;
    return normalizeDateRange(dragAnchor, dragCurrent);
  }, [dragAnchor, dragCurrent]);

  // Live effective selection combines committed multi-clicks with any active pointer drag.
  const effectiveSelectedDates = useMemo(() => {
    if (!activeDragRange) return selectedDates;
    const next = new Set(selectedDates);
    const span = enumerateIsoDates(activeDragRange[0], activeDragRange[1]);
    for (const date of span) {
      if (dragMode === 'remove') {
        next.delete(date);
      } else if (!isIsoWeekend(date) && !holidayDates.has(date) && !lockedBookedByDate.has(date)) {
        next.add(date);
      }
    }
    return next;
  }, [activeDragRange, dragMode, holidayDates, lockedBookedByDate, selectedDates]);

  const groupedRanges = useMemo(
    () => groupSelectedDatesIntoRanges(effectiveSelectedDates, holidayDates, lockedOffDates),
    [effectiveSelectedDates, holidayDates, lockedOffDates],
  );

  // Dates bridged inside any grouped range (weekends/PHs connecting selected AL days).
  const bridgedPreviewDates = useMemo(() => {
    const bridged = new Set<string>();
    for (const range of groupedRanges) {
      for (const date of enumerateIsoDates(range.startDate, range.endDate)) {
        if (!effectiveSelectedDates.has(date)) bridged.add(date);
      }
    }
    return bridged;
  }, [effectiveSelectedDates, groupedRanges]);

  const selectedAlDays = effectiveSelectedDates.size;
  const projectedRemaining = remainingAl + editingExistingAlDays - selectedAlDays;

  const isWorkdayAvailable = (dateIso: string) =>
    !isIsoWeekend(dateIso) && !holidayDates.has(dateIso) && !lockedBookedByDate.has(dateIso);

  const openEditBooking = (entry: WorkLeaveEntry, jumpCalendar = false) => {
    const workdays = enumerateIsoDates(entry.startDate, entry.endDate).filter(
      (date) => !isIsoWeekend(date) && !holidayDates.has(date),
    );
    setEditingId(entry.id);
    setSelectedDates(new Set(workdays));
    setNoteDraft(entry.note);
    setLastAnchorDate(workdays[workdays.length - 1] ?? entry.startDate);
    if (jumpCalendar) {
      setViewYear(Number(entry.startDate.slice(0, 4)));
      setViewMonth(Number(entry.startDate.slice(5, 7)) - 1);
    }
    setStatusMessage({
      tone: 'neutral',
      text: `Editing ${formatLeaveRange(entry.startDate, entry.endDate)}. Click dates to add or remove days.`,
    });
  };

  useEffect(() => {
    if (!dragAnchor) return;

    const finalizeDrag = () => {
      const start = dragAnchorRef.current;
      const end = dragCurrentRef.current ?? start;
      const mode = dragModeRef.current;
      const moved = dragMovedRef.current;

      dragAnchorRef.current = null;
      dragCurrentRef.current = null;
      dragMovedRef.current = false;
      setDragAnchor(null);
      setDragCurrent(null);

      if (!start || !end) return;
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 0);

      if (!moved) {
        const existingLocked = lockedBookedByDate.get(start);
        if (existingLocked) {
          if (selectedDates.size === 0 && !editingId) {
            const workdays = enumerateIsoDates(existingLocked.startDate, existingLocked.endDate).filter(
              (date) => !isIsoWeekend(date) && !holidayDates.has(date),
            );
            setEditingId(existingLocked.id);
            setSelectedDates(new Set(workdays));
            setNoteDraft(existingLocked.note);
            setLastAnchorDate(workdays[workdays.length - 1] ?? existingLocked.startDate);
            setStatusMessage({
              tone: 'neutral',
              text: `Editing ${formatLeaveRange(existingLocked.startDate, existingLocked.endDate)}. Click dates to add or remove days.`,
            });
          } else {
            setStatusMessage({
              tone: 'neutral',
              text: `${formatHolidayDate(start)} is already booked. Clear selection to edit that booking.`,
            });
          }
          return;
        }

        const primaryHoliday = holidayMap.get(start)?.[0];
        if (primaryHoliday) {
          setStatusMessage({
            tone: 'neutral',
            text: `${formatHolidayDate(start)} is ${primaryHoliday.name} (0 AL needed).`,
          });
          return;
        }

        if (isIsoWeekend(start)) {
          setStatusMessage({
            tone: 'neutral',
            text: `${formatHolidayDate(start)} is a weekend (0 AL needed).`,
          });
          return;
        }

        setSelectedDates((current) => {
          const next = new Set(current);
          if (next.has(start)) next.delete(start);
          else next.add(start);
          return next;
        });
        setLastAnchorDate(start);
        setStatusMessage({
          tone: 'neutral',
          text: 'Click more dates or drag across days to add to this selection.',
        });
        return;
      }

      const [rangeStart, rangeEnd] = normalizeDateRange(start, end);
      const span = enumerateIsoDates(rangeStart, rangeEnd);
      let addedCount = 0;
      let skippedBooked = 0;

      setSelectedDates((current) => {
        const next = new Set(current);
        for (const date of span) {
          if (mode === 'remove') {
            next.delete(date);
          } else if (lockedBookedByDate.has(date)) {
            skippedBooked += 1;
          } else if (!isIsoWeekend(date) && !holidayDates.has(date)) {
            if (!next.has(date)) addedCount += 1;
            next.add(date);
          }
        }
        return next;
      });
      setLastAnchorDate(end);

      if (mode === 'remove') {
        setStatusMessage({
          tone: 'neutral',
          text: `Removed dates in ${formatLeaveRange(rangeStart, rangeEnd)} from selection.`,
        });
      } else if (addedCount === 0 && skippedBooked > 0) {
        setStatusMessage({
          tone: 'neutral',
          text: 'Those dates are already booked as AL.',
        });
      } else if (addedCount === 0) {
        setStatusMessage({
          tone: 'neutral',
          text: 'Selected span only covers weekends or public holidays (0 AL needed).',
        });
      } else {
        setStatusMessage({
          tone: 'neutral',
          text: skippedBooked > 0
            ? `Added ${addedCount} AL ${addedCount === 1 ? 'day' : 'days'} (skipped already-booked dates).`
            : `Selected ${formatLeaveRange(rangeStart, rangeEnd)}. Click more dates or confirm AL.`,
        });
      }
    };

    window.addEventListener('pointerup', finalizeDrag);
    window.addEventListener('pointercancel', finalizeDrag);
    return () => {
      window.removeEventListener('pointerup', finalizeDrag);
      window.removeEventListener('pointercancel', finalizeDrag);
    };
  }, [dragAnchor, editingId, holidayDates, holidayMap, lockedBookedByDate, selectedDates.size]);

  const handleCellPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, dateIso: string) => {
    if (event.button !== 0) return;
    if (event.shiftKey && lastAnchorDate) return;
    event.preventDefault();

    const mode: 'add' | 'remove' = selectedDates.has(dateIso) ? 'remove' : 'add';
    dragAnchorRef.current = dateIso;
    dragCurrentRef.current = dateIso;
    dragModeRef.current = mode;
    dragMovedRef.current = false;
    setDragMode(mode);
    setDragAnchor(dateIso);
    setDragCurrent(dateIso);
  };

  const handleCellPointerEnter = (dateIso: string) => {
    if (!dragAnchorRef.current) return;
    if (dateIso !== dragAnchorRef.current) dragMovedRef.current = true;
    dragCurrentRef.current = dateIso;
    setDragCurrent(dateIso);
  };

  const handleGridPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragAnchorRef.current || event.pointerType !== 'touch') return;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const cellButton = hit?.closest<HTMLElement>('[data-calendar-date]');
    const hitDate = cellButton?.dataset.calendarDate;
    if (hitDate && hitDate !== dragCurrentRef.current) {
      if (hitDate !== dragAnchorRef.current) dragMovedRef.current = true;
      dragCurrentRef.current = hitDate;
      setDragCurrent(hitDate);
    }
  };

  const handleCellClick = (event: MouseEvent<HTMLButtonElement>, dateIso: string) => {
    if (suppressNextClickRef.current) return;

    if (event.shiftKey && lastAnchorDate) {
      const [rangeStart, rangeEnd] = normalizeDateRange(lastAnchorDate, dateIso);
      const span = enumerateIsoDates(rangeStart, rangeEnd);
      setSelectedDates((current) => {
        const next = new Set(current);
        for (const date of span) {
          if (isWorkdayAvailable(date)) next.add(date);
        }
        return next;
      });
      setLastAnchorDate(dateIso);
      setStatusMessage({
        tone: 'neutral',
        text: `Selected range ${formatLeaveRange(rangeStart, rangeEnd)}.`,
      });
      return;
    }

    const existingLocked = lockedBookedByDate.get(dateIso);
    if (existingLocked) {
      if (selectedDates.size === 0 && !editingId) {
        openEditBooking(existingLocked, false);
      } else {
        setStatusMessage({
          tone: 'neutral',
          text: `${formatHolidayDate(dateIso)} is already booked. Clear selection to edit that booking.`,
        });
      }
      return;
    }

    const primaryHoliday = holidayMap.get(dateIso)?.[0];
    if (primaryHoliday) {
      setStatusMessage({
        tone: 'neutral',
        text: `${formatHolidayDate(dateIso)} is ${primaryHoliday.name} (0 AL needed).`,
      });
      return;
    }

    if (isIsoWeekend(dateIso)) {
      setStatusMessage({
        tone: 'neutral',
        text: `${formatHolidayDate(dateIso)} is a weekend (0 AL needed).`,
      });
      return;
    }

    setSelectedDates((current) => {
      const next = new Set(current);
      if (next.has(dateIso)) next.delete(dateIso);
      else next.add(dateIso);
      return next;
    });
    setLastAnchorDate(dateIso);
    setStatusMessage({
      tone: 'neutral',
      text: 'Click more dates or drag across days to add to this selection.',
    });
  };

  const shiftPeriod = (delta: number) => {
    if (viewMode === 'year') {
      setViewYear((current) => current + delta);
      return;
    }
    const next = addMonths(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const jumpToDate = (dateIso: string) => {
    setViewYear(Number(dateIso.slice(0, 4)));
    setViewMonth(Number(dateIso.slice(5, 7)) - 1);
    if (viewMode === 'year') setViewMode('2m');
  };

  const applySuggestion = (suggestion: LeaveSuggestion) => {
    const availableDates = suggestion.alDates.filter((date) => !lockedBookedByDate.has(date));
    if (availableDates.length === 0) {
      setStatusMessage({
        tone: 'neutral',
        text: `${suggestion.holidayNames.join(' + ')} dates are already scheduled.`,
      });
      return;
    }

    setEditingId(null);
    setSelectedDates(new Set(availableDates));
    setLastAnchorDate(availableDates[availableDates.length - 1]);
    setNoteDraft((current) => current.trim() || `${suggestion.holidayNames.join(' + ')} break`);
    setViewYear(Number(availableDates[0].slice(0, 4)));
    setViewMonth(Number(availableDates[0].slice(5, 7)) - 1);
    if (viewMode === 'year') setViewMode('2m');
    setStatusMessage({
      tone: 'neutral',
      text: `Loaded ${availableDates.length} suggested AL ${availableDates.length === 1 ? 'day' : 'days'} (${suggestion.consecutiveDaysOff} days off). Review and click Confirm AL.`,
    });
  };

  const clearSelection = () => {
    setSelectedDates(new Set());
    setEditingId(null);
    setNoteDraft('');
    setLastAnchorDate(null);
    setStatusMessage({
      tone: 'neutral',
      text: 'Selection cleared. Click or drag dates on the calendar to plan AL.',
    });
  };

  const handleConfirmSelection = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ranges = groupSelectedDatesIntoRanges(selectedDates, holidayDates, lockedOffDates);
    if (ranges.length === 0) {
      setStatusMessage({
        tone: 'error',
        text: 'Select at least one working day on the calendar before confirming.',
      });
      return;
    }

    const note = noteDraft.trim();
    const newEntries: WorkLeaveEntry[] = ranges.map((range, index) => ({
      id: editingId && index === 0 ? editingId : createLeaveId(),
      startDate: range.startDate,
      endDate: range.endDate,
      note,
    }));

    const totalDays = ranges.reduce((sum, item) => sum + item.alDays, 0);
    const persisted = await onSaveLeaveEntries(newEntries, editingId);
    setSelectedDates(new Set());
    setEditingId(null);
    setNoteDraft('');
    setLastAnchorDate(null);
    setStatusMessage({
      tone: persisted ? 'success' : 'neutral',
      text: persisted
        ? `${editingId ? 'Updated' : 'Scheduled'} ${totalDays} ${totalDays === 1 ? 'AL day' : 'AL days'} across ${newEntries.length} ${newEntries.length === 1 ? 'booking' : 'bookings'}.`
        : 'AL updated, but saving is not confirmed.',
    });
  };

  const handleDeleteBooking = async (entry: WorkLeaveEntry) => {
    if (!window.confirm(`Remove scheduled AL (${formatLeaveRange(entry.startDate, entry.endDate)})?`)) return;
    const persisted = await onDeleteLeaveEntry(entry);
    if (editingId === entry.id) {
      setSelectedDates(new Set());
      setEditingId(null);
      setNoteDraft('');
      setLastAnchorDate(null);
    }
    setStatusMessage({
      tone: persisted ? 'success' : 'neutral',
      text: persisted
        ? `Removed AL (${formatLeaveRange(entry.startDate, entry.endDate)}).`
        : 'AL removal is not confirmed saved.',
    });
  };

  const openBalanceEditor = () => {
    setBalanceCurrentDraft(String(leaveBalance.current));
    setBalanceNextYearDraft(String(leaveBalance.nextYear));
    setEditingBalance(true);
  };

  const handleSaveBalance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const current = Number(balanceCurrentDraft);
    const nextYear = Number(balanceNextYearDraft);
    if (!Number.isFinite(current) || current < 0 || !Number.isFinite(nextYear) || nextYear < 0) {
      setStatusMessage({ tone: 'error', text: 'Enter non-negative AL days for current and next year.' });
      return;
    }
    const persisted = await onUpdateLeaveBalance({
      current: Math.round(current * 10) / 10,
      nextYear: Math.round(nextYear * 10) / 10,
    });
    setEditingBalance(false);
    setStatusMessage({
      tone: persisted ? 'success' : 'neutral',
      text: persisted
        ? `Updated AL balance to ${formatAlDaysValue(current + nextYear)} total days.`
        : 'Updated AL balance, but saving is not confirmed.',
    });
  };

  const isDragging = dragAnchor !== null;
  const headingRangeLabel = viewMode === 'year'
    ? `${viewYear} Overview`
    : visibleMonths.length === 2
      ? visibleMonths[0].year === visibleMonths[1].year
        ? `${CALENDAR_MONTH_LABELS[visibleMonths[0].month]} – ${CALENDAR_MONTH_LABELS[visibleMonths[1].month]} ${visibleMonths[0].year}`
        : `${CALENDAR_MONTH_LABELS[visibleMonths[0].month]} ${visibleMonths[0].year} – ${CALENDAR_MONTH_LABELS[visibleMonths[1].month]} ${visibleMonths[1].year}`
      : `${CALENDAR_FULL_MONTHS[visibleMonths[0].month]} ${visibleMonths[0].year}`;

  return (
    <section
      id="work-leave-calendar"
      className="work-leave-calendar-card"
      aria-labelledby="work-leave-calendar-title"
    >
      <div className="work-log-card-heading">
        <div>
          <p className="eyebrow">Annual leave planner</p>
          <h2 id="work-leave-calendar-title">AL Calendar</h2>
          <p className="work-log-holidays-subtitle">
            Click multiple dates or drag across days and months to plan AL around public holidays.
          </p>
        </div>

        <div className="work-leave-header-controls">
          <div className="work-leave-balance-pill">
            <CalendarDays size={15} aria-hidden="true" />
            <span>
              <strong>{formatAlDaysValue(remainingAl)}</strong> of {formatAlDaysValue(totalAl)} AL left
            </span>
          </div>
          <div className="work-leave-year-switcher" role="group" aria-label="Calendar view mode">
            <button
              type="button"
              className={`work-leave-year-btn${viewMode === '2m' ? ' is-active' : ''}`}
              aria-pressed={viewMode === '2m'}
              onClick={() => setViewMode('2m')}
            >
              2 months
            </button>
            <button
              type="button"
              className={`work-leave-year-btn${viewMode === '1m' ? ' is-active' : ''}`}
              aria-pressed={viewMode === '1m'}
              onClick={() => setViewMode('1m')}
            >
              1 month
            </button>
            <button
              type="button"
              className={`work-leave-year-btn${viewMode === 'year' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'year'}
              onClick={() => setViewMode('year')}
            >
              Year
            </button>
          </div>
        </div>
      </div>

      <div className="work-leave-nav">
        <div className="work-leave-month-heading">
          <button
            type="button"
            className="work-log-tool-button work-leave-nav-arrow"
            onClick={() => shiftPeriod(-1)}
            aria-label={viewMode === 'year' ? 'Previous year' : 'Previous month'}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <h3 className="work-leave-month-title">{headingRangeLabel}</h3>
          <button
            type="button"
            className="work-log-tool-button work-leave-nav-arrow"
            onClick={() => shiftPeriod(1)}
            aria-label={viewMode === 'year' ? 'Next year' : 'Next month'}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="work-leave-year-switcher" role="group" aria-label="Select calendar year">
          {[2026, 2027, 2028].map((year) => (
            <button
              key={year}
              type="button"
              className={`work-leave-year-btn${viewYear === year ? ' is-active' : ''}`}
              aria-pressed={viewYear === year}
              onClick={() => setViewYear(year)}
            >
              {year}
            </button>
          ))}
        </div>
      </div>

      <div className="work-leave-month-strip" role="group" aria-label={`Months in ${viewYear}`}>
        {CALENDAR_MONTH_LABELS.map((label, monthIndex) => {
          const hasPh = monthIndicators.phCounts[monthIndex] > 0;
          const hasAl = monthIndicators.alCounts[monthIndex] > 0;
          const hasPending = monthIndicators.pendingCounts[monthIndex] > 0;
          const isPrimaryVisible = viewMode !== 'year' && viewMonth === monthIndex;
          const isSecondaryVisible = viewMode === '2m'
            && visibleMonths[1]?.year === viewYear
            && visibleMonths[1]?.month === monthIndex;
          return (
            <button
              key={label}
              type="button"
              className={`work-leave-month-pill${isPrimaryVisible ? ' is-active' : isSecondaryVisible ? ' is-secondary-active' : ''}`}
              aria-pressed={isPrimaryVisible}
              onClick={() => {
                setViewMonth(monthIndex);
                if (viewMode === 'year') setViewMode('2m');
              }}
            >
              <span>{label}</span>
              <span className="work-leave-month-dots" aria-hidden="true">
                {hasPh ? <i className="work-leave-dot work-leave-dot-ph" /> : null}
                {hasAl || hasPending ? <i className="work-leave-dot work-leave-dot-al" /> : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="work-leave-legend" aria-label="Calendar legend">
        <span><i className="work-leave-swatch work-leave-swatch-ph" aria-hidden="true" /> Public holiday</span>
        <span><i className="work-leave-swatch work-leave-swatch-company" aria-hidden="true" /> Replacement / company</span>
        <span><i className="work-leave-swatch work-leave-swatch-al" aria-hidden="true" /> Scheduled AL</span>
        <span><i className="work-leave-swatch work-leave-swatch-selected" aria-hidden="true" /> Selected (unsaved)</span>
        <span><i className="work-leave-swatch work-leave-swatch-weekend" aria-hidden="true" /> Weekend</span>
      </div>

      <div className="work-leave-workspace">
        <div
          className={`work-leave-calendar-panel${isDragging ? ' is-dragging' : ''}`}
          onPointerMove={handleGridPointerMove}
        >
          {viewMode === 'year' ? (
            <div className="work-leave-year-grid" aria-label={`${viewYear} full year calendar`}>
              {CALENDAR_FULL_MONTHS.map((monthName, monthIdx) => {
                const slots = getFixedMonthSlots(viewYear, monthIdx);
                const phCount = monthIndicators.phCounts[monthIdx];
                const alCount = monthIndicators.alCounts[monthIdx];
                return (
                  <div key={monthName} className="work-leave-mini-month">
                    <div className="work-leave-mini-month-head">
                      <button
                        type="button"
                        className="work-leave-mini-month-title"
                        onClick={() => {
                          setViewMonth(monthIdx);
                          setViewMode('2m');
                        }}
                      >
                        {monthName}
                      </button>
                      <div className="work-leave-mini-month-counts">
                        {phCount > 0 ? <span className="work-leave-mini-count is-ph">{phCount} PH</span> : null}
                        {alCount > 0 ? <span className="work-leave-mini-count is-al">{alCount} AL</span> : null}
                      </div>
                    </div>

                    <div className="work-leave-mini-weekdays" aria-hidden="true">
                      {MINI_WEEKDAY_LETTERS.map((letter, idx) => (
                        <span key={`${monthName}-${idx}`} className={idx >= 5 ? 'is-weekend' : undefined}>
                          {letter}
                        </span>
                      ))}
                    </div>

                    <div className="work-leave-mini-days" role="grid" aria-label={`${monthName} ${viewYear}`}>
                      {slots.map((slot) => {
                        if (!slot.dateIso || slot.dayNumber === null) {
                          return <span key={slot.key} className="work-leave-mini-spacer" aria-hidden="true" />;
                        }
                        const dateIso = slot.dateIso;
                        const primaryHoliday = holidayMap.get(dateIso)?.[0] ?? null;
                        const isCompanyPh = primaryHoliday ? isCompanyOrReplacementHoliday(primaryHoliday) : false;
                        const bookedEntry = lockedBookedByDate.get(dateIso) ?? null;
                        const isBookedWorkday = Boolean(bookedEntry) && !slot.isWeekend && !primaryHoliday;
                        const isSelectedWorkday = effectiveSelectedDates.has(dateIso);
                        const isToday = dateIso === todayIso;

                        const miniClasses = [
                          'work-leave-mini-day',
                          slot.isWeekend ? 'is-weekend' : '',
                          primaryHoliday ? (isCompanyPh ? 'is-company-ph' : 'is-ph') : '',
                          isBookedWorkday ? 'is-booked-al' : '',
                          isSelectedWorkday ? 'is-selecting' : '',
                          isToday ? 'is-today' : '',
                        ].filter(Boolean).join(' ');

                        const tooltipParts = [formatHolidayDate(dateIso)];
                        if (primaryHoliday) tooltipParts.push(primaryHoliday.name);
                        if (isBookedWorkday) tooltipParts.push(bookedEntry?.note ? `AL: ${bookedEntry.note}` : 'Scheduled AL');
                        if (isSelectedWorkday) tooltipParts.push('Selected for AL');

                        return (
                          <button
                            key={slot.key}
                            type="button"
                            data-calendar-date={dateIso}
                            className={miniClasses}
                            title={tooltipParts.join(' — ')}
                            aria-label={tooltipParts.join(', ')}
                            aria-pressed={isSelectedWorkday || isBookedWorkday}
                            onClick={(event) => handleCellClick(event, dateIso)}
                          >
                            {slot.dayNumber}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="work-leave-months">
            {visibleMonths.map((monthInfo) => {
              const slots = getFixedMonthSlots(monthInfo.year, monthInfo.month);
              const monthTitle = `${CALENDAR_FULL_MONTHS[monthInfo.month]} ${monthInfo.year}`;
              return (
                <div key={`${monthInfo.year}-${monthInfo.month}`} className="work-leave-month-block">
                  <div className="work-leave-month-block-head">
                    <h4>{monthTitle}</h4>
                  </div>

                  <div className="work-leave-weekdays" aria-hidden="true">
                    {CALENDAR_WEEKDAY_HEADERS.map((day, idx) => (
                      <span key={day} className={idx >= 5 ? 'is-weekend' : undefined}>{day}</span>
                    ))}
                  </div>

                  <div
                    className={`work-leave-grid${isDragging ? ' is-dragging' : ''}`}
                    role="grid"
                    aria-label={`${monthTitle} holiday and AL calendar`}
                  >
                    {slots.map((slot) => {
                      if (!slot.dateIso || slot.dayNumber === null) {
                        return <div key={slot.key} className="work-leave-day-spacer" aria-hidden="true" />;
                      }

                      const dateIso = slot.dateIso;
                      const cellHolidays = holidayMap.get(dateIso) ?? [];
                      const primaryHoliday = cellHolidays[0] ?? null;
                      const isCompanyPh = primaryHoliday ? isCompanyOrReplacementHoliday(primaryHoliday) : false;
                      const isMeetingPh = primaryHoliday ? isMeetingRescheduleHoliday(primaryHoliday) : false;
                      const bookedEntry = lockedBookedByDate.get(dateIso) ?? null;
                      const isBookedWorkday = Boolean(bookedEntry) && !slot.isWeekend && !primaryHoliday;
                      const isSelectedWorkday = effectiveSelectedDates.has(dateIso);
                      const isBridgedPreview = bridgedPreviewDates.has(dateIso);
                      const isInActiveDrag = Boolean(
                        activeDragRange
                        && dateIso >= activeDragRange[0]
                        && dateIso <= activeDragRange[1],
                      );
                      const isToday = dateIso === todayIso;

                      const cellClasses = [
                        'work-leave-day',
                        slot.isWeekend ? 'is-weekend' : '',
                        primaryHoliday ? (isCompanyPh ? 'is-company-ph' : 'is-ph') : '',
                        bookedEntry ? (isBookedWorkday ? 'is-booked-al' : 'is-booked-bridge') : '',
                        isSelectedWorkday ? 'is-selecting' : '',
                        isBridgedPreview ? 'is-preview-bridge' : '',
                        isInActiveDrag && !isSelectedWorkday ? 'is-drag-over' : '',
                        isToday ? 'is-today' : '',
                      ].filter(Boolean).join(' ');

                      const ariaParts = [formatHolidayDate(dateIso)];
                      if (primaryHoliday) ariaParts.push(`${primaryHoliday.name} public holiday`);
                      if (slot.isWeekend) ariaParts.push('weekend');
                      if (isBookedWorkday) ariaParts.push(bookedEntry?.note ? `scheduled AL: ${bookedEntry.note}` : 'scheduled AL');
                      if (isSelectedWorkday) ariaParts.push('selected for AL');

                      return (
                        <button
                          key={slot.key}
                          type="button"
                          data-calendar-date={dateIso}
                          className={cellClasses}
                          aria-label={ariaParts.join(', ')}
                          aria-pressed={isSelectedWorkday || isBookedWorkday}
                          title={primaryHoliday ? `${primaryHoliday.name}${primaryHoliday.remarks ? ` (${primaryHoliday.remarks})` : ''}` : undefined}
                          onPointerDown={(event) => handleCellPointerDown(event, dateIso)}
                          onPointerEnter={() => handleCellPointerEnter(dateIso)}
                          onClick={(event) => handleCellClick(event, dateIso)}
                        >
                          <span className="work-leave-day-top">
                            <span className="work-leave-day-num">{slot.dayNumber}</span>
                            {isToday ? <span className="work-leave-day-today">Today</span> : null}
                          </span>

                          <span className="work-leave-day-tags">
                            {primaryHoliday ? (
                              <span
                                className={`work-leave-day-tag ${
                                  isCompanyPh
                                    ? 'work-leave-day-tag-company'
                                    : isMeetingPh
                                      ? 'work-leave-day-tag-meeting'
                                      : 'work-leave-day-tag-ph'
                                }`}
                              >
                                {primaryHoliday.name}
                              </span>
                            ) : null}

                            {isBookedWorkday ? (
                              <span className="work-leave-day-tag work-leave-day-tag-al">
                                {bookedEntry?.note ? `AL: ${bookedEntry.note}` : 'AL'}
                              </span>
                            ) : null}

                            {isSelectedWorkday ? (
                              <span className="work-leave-day-tag work-leave-day-tag-preview">
                                {editingId ? 'Editing AL' : 'Selected'}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>

        <aside className="work-leave-sidebar" aria-label="Annual leave planner panel">
          <div className="work-leave-balance-card">
            <div className="work-leave-card-row-head">
              <h4>AL balance</h4>
              <button
                type="button"
                className="work-log-holidays-metric-link"
                onClick={() => (editingBalance ? setEditingBalance(false) : openBalanceEditor())}
                aria-expanded={editingBalance}
              >
                {editingBalance ? 'Cancel' : 'Edit AL balance'}
              </button>
            </div>

            {editingBalance ? (
              <form className="work-leave-balance-inline-form" onSubmit={handleSaveBalance}>
                <div className="work-leave-balance-inline-inputs">
                  <label className="work-log-field" htmlFor="work-leave-current">
                    <span>Current AL days</span>
                    <input
                      id="work-leave-current"
                      type="number"
                      min="0"
                      max="365"
                      step="0.5"
                      value={balanceCurrentDraft}
                      onChange={(event) => setBalanceCurrentDraft(event.currentTarget.value)}
                      required
                    />
                  </label>
                  <label className="work-log-field" htmlFor="work-leave-next-year">
                    <span>Next year AL days</span>
                    <input
                      id="work-leave-next-year"
                      type="number"
                      min="0"
                      max="365"
                      step="0.5"
                      value={balanceNextYearDraft}
                      onChange={(event) => setBalanceNextYearDraft(event.currentTarget.value)}
                      required
                    />
                  </label>
                </div>
                <button type="submit" className="work-log-save-button work-leave-balance-save-btn">
                  Save balance
                </button>
              </form>
            ) : (
              <dl className="work-leave-balance-breakdown">
                <div>
                  <dt>Current</dt>
                  <dd>{formatAlDaysValue(leaveBalance.current)}</dd>
                </div>
                <div>
                  <dt>Next year</dt>
                  <dd>{formatAlDaysValue(leaveBalance.nextYear)}</dd>
                </div>
                <div>
                  <dt>Total</dt>
                  <dd>{formatAlDaysValue(totalAl)}</dd>
                </div>
                <div>
                  <dt>Scheduled</dt>
                  <dd>{formatAlDaysValue(scheduledAl)}</dd>
                </div>
                <div className={remainingAl < 0 ? 'is-over-limit' : 'is-remaining'}>
                  <dt>Remaining</dt>
                  <dd>{formatAlDaysValue(remainingAl)}</dd>
                </div>
              </dl>
            )}
          </div>

          <form className="work-leave-composer" onSubmit={handleConfirmSelection}>
            <div className="work-leave-card-row-head">
              <div>
                <p className="eyebrow">{editingId ? 'Edit scheduled AL' : 'Schedule AL'}</p>
                <h4>
                  {selectedAlDays > 0
                    ? `${selectedAlDays} ${selectedAlDays === 1 ? 'AL day' : 'AL days'} selected`
                    : 'No dates selected'}
                </h4>
              </div>
              <button
                type="button"
                className="work-log-tool-button"
                disabled={selectedDates.size === 0 && !editingId}
                onClick={clearSelection}
              >
                Clear
              </button>
            </div>

            <div className="work-leave-selection-preview">
              {groupedRanges.length === 0 ? (
                <p className="work-leave-selection-empty">
                  Click multiple workdays or drag across dates. Weekends and public holidays are automatically skipped.
                </p>
              ) : (
                <div className="work-leave-selected-ranges">
                  {groupedRanges.map((range) => (
                    <div key={`${range.startDate}-${range.endDate}`} className="work-leave-selected-range-row">
                      <button
                        type="button"
                        className="work-leave-booking-jump"
                        onClick={() => jumpToDate(range.startDate)}
                      >
                        {formatLeaveRange(range.startDate, range.endDate)}
                      </button>
                      <div className="work-leave-booking-chips">
                        <span className="work-leave-metric-chip work-leave-metric-chip-al">
                          {range.alDays} {range.alDays === 1 ? 'AL day' : 'AL days'}
                        </span>
                        {range.consecutiveDaysOff > range.alDays ? (
                          <span className="work-leave-metric-chip work-leave-metric-chip-break">
                            {range.consecutiveDaysOff} days off in a row
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label className="work-log-field" htmlFor="work-leave-note">
              <span>Note <small>optional</small></span>
              <input
                id="work-leave-note"
                type="text"
                maxLength={80}
                placeholder="e.g. Extended CNY break, Japan trip"
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.currentTarget.value)}
              />
            </label>

            <p
              className={`work-leave-composer-hint${
                selectedAlDays > 0 && projectedRemaining < 0
                  ? ' is-warning'
                  : statusMessage.tone === 'success'
                    ? ' is-success'
                    : statusMessage.tone === 'error'
                      ? ' is-warning'
                      : ''
              }`}
              role="status"
              aria-live="polite"
            >
              {selectedAlDays > 0 && projectedRemaining < 0
                ? `Exceeds available AL by ${formatAlDaysValue(Math.abs(projectedRemaining))} days.`
                : selectedAlDays > 0
                  ? `Remaining after saving: ${formatAlDaysValue(projectedRemaining)} days.`
                  : statusMessage.text}
            </p>

            <button
              type="submit"
              className="work-log-save-button work-leave-confirm-btn"
              disabled={selectedAlDays === 0}
            >
              {editingId ? 'Save AL changes' : 'Confirm AL'}
            </button>
          </form>

          <div className="work-leave-bookings-card">
            <div className="work-leave-list-header">
              <h4>Scheduled AL</h4>
              <span className="work-log-count">{sortedEntries.length}</span>
            </div>

            {sortedEntries.length === 0 ? (
              <p className="work-leave-list-empty">
                No AL scheduled yet. Click or drag dates on the calendar to build your plan.
              </p>
            ) : (
              <div className="work-leave-bookings">
                {sortedEntries.map((entry) => {
                  const otherDates = new Set<string>();
                  for (const other of sortedEntries) {
                    if (other.id === entry.id) continue;
                    for (const date of enumerateIsoDates(other.startDate, other.endDate)) {
                      otherDates.add(date);
                    }
                  }
                  const metrics = calculateLeaveMetrics(entry.startDate, entry.endDate, holidayDates, otherDates);
                  const isEditingEntry = editingId === entry.id;
                  return (
                    <article
                      key={entry.id}
                      className={`work-leave-booking${isEditingEntry ? ' is-editing' : ''}`}
                    >
                      <div className="work-leave-booking-top">
                        <button
                          type="button"
                          className="work-leave-booking-jump"
                          onClick={() => jumpToDate(entry.startDate)}
                        >
                          {formatLeaveRange(entry.startDate, entry.endDate)}
                        </button>
                        <div className="work-leave-booking-actions">
                          <button
                            type="button"
                            className="work-leave-booking-icon-btn"
                            onClick={() => openEditBooking(entry, true)}
                            aria-label={`Edit AL ${formatLeaveRange(entry.startDate, entry.endDate)}`}
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="work-leave-booking-icon-btn is-danger"
                            onClick={() => void handleDeleteBooking(entry)}
                            aria-label={`Delete AL ${formatLeaveRange(entry.startDate, entry.endDate)}`}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      {entry.note ? <p className="work-leave-booking-note">{entry.note}</p> : null}
                      <div className="work-leave-booking-chips">
                        <span className="work-leave-metric-chip work-leave-metric-chip-al">
                          {metrics.alDays} {metrics.alDays === 1 ? 'AL day' : 'AL days'}
                        </span>
                        {metrics.consecutiveDaysOff > metrics.alDays ? (
                          <span className="work-leave-metric-chip work-leave-metric-chip-break">
                            {metrics.consecutiveDaysOff} days off
                          </span>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {yearSuggestions.length > 0 ? (
        <div className="work-leave-optimizer" aria-labelledby="work-leave-optimizer-title">
          <div className="work-leave-optimizer-head">
            <div>
              <p className="eyebrow">AL Optimizer</p>
              <h3 id="work-leave-optimizer-title">Best {viewYear} long-weekend breaks</h3>
            </div>
            <span className="work-leave-optimizer-meta">
              Highest days off per AL used
            </span>
          </div>

          <div className="work-leave-suggestions-grid">
            {yearSuggestions.map((suggestion) => {
              const alDateLabels = suggestion.alDates.map((date) => formatHolidayDate(date).slice(0, 6)).join(', ');
              return (
                <article
                  key={suggestion.id}
                  className={`work-leave-suggestion-card${suggestion.alreadyBooked ? ' is-booked' : ''}`}
                >
                  <div className="work-leave-suggestion-top">
                    <h4>{suggestion.holidayNames.join(' + ')}</h4>
                    <div className="work-leave-booking-chips">
                      <span className="work-leave-metric-chip work-leave-metric-chip-al">
                        {suggestion.alDays} {suggestion.alDays === 1 ? 'AL day' : 'AL days'}
                      </span>
                      <span className="work-leave-metric-chip work-leave-metric-chip-break">
                        {suggestion.consecutiveDaysOff} days off
                      </span>
                    </div>
                  </div>
                  <p className="work-leave-suggestion-dates">
                    Break: <strong>{formatLeaveRange(suggestion.breakStartDate, suggestion.breakEndDate)}</strong>
                  </p>
                  <p className="work-leave-suggestion-take">
                    Take AL on {alDateLabels}
                  </p>
                  <div className="work-leave-suggestion-actions">
                    {suggestion.alreadyBooked ? (
                      <span className="work-leave-suggestion-booked-tag">Already scheduled</span>
                    ) : (
                      <button
                        type="button"
                        className="work-log-tool-button work-leave-suggestion-btn"
                        onClick={() => applySuggestion(suggestion)}
                      >
                        <Sparkles size={13} aria-hidden="true" />
                        Select on calendar
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
