'use client';

import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  DEFAULT_WORK_HOLIDAYS_2027,
  WORK_HOLIDAY_2027_NOTES,
  WORK_HOLIDAY_2027_REGION_LABEL,
  formatHolidayCountdown,
  formatHolidayDate,
  getHolidayWeekday,
  isCompanyOrReplacementHoliday,
  isMeetingRescheduleHoliday,
  isWeekendHoliday,
  suggestUsEasternDates,
} from '@/src/data/workHolidays';
import { formatAlDaysValue } from '@/src/data/workLeave';
import { isValidWorkLogDate } from '@/src/state/defaults';
import type { WorkHoliday, WorkLeaveBalance } from '@/src/types/work';

type HolidayFilter = 'all' | 'weekday' | 'company' | 'meeting' | 'weekend';

interface HolidayDraft {
  date: string;
  name: string;
  usEasternDates: string;
  remarks: string;
  highlight: boolean;
}

interface WorkHolidaysCardProps {
  holidays: WorkHoliday[];
  leaveBalance: WorkLeaveBalance;
  scheduledAl: number;
  todayIso: string;
  onOpenCalendar?: () => void;
  onSaveHoliday: (holiday: WorkHoliday, isEdit: boolean) => Promise<boolean>;
  onDeleteHoliday: (holiday: WorkHoliday) => Promise<boolean>;
  onResetHolidays: () => Promise<boolean>;
}

function createHolidayId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `holiday-${crypto.randomUUID()}`;
  }
  return `holiday-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createEmptyHolidayDraft(defaultYear: string): HolidayDraft {
  const defaultDate = /^\d{4}$/.test(defaultYear) ? `${defaultYear}-01-01` : '2027-01-01';
  return {
    date: defaultDate,
    name: '',
    usEasternDates: suggestUsEasternDates(defaultDate),
    remarks: '',
    highlight: false,
  };
}

function getRemarkTone(holiday: WorkHoliday): 'company' | 'meeting' | 'mandatory' | 'weekend' | 'default' {
  if (isCompanyOrReplacementHoliday(holiday)) return 'company';
  if (isMeetingRescheduleHoliday(holiday)) return 'meeting';
  if (/mandatory/i.test(holiday.remarks)) return 'mandatory';
  if (/\bweekend\b/i.test(holiday.remarks)) return 'weekend';
  return 'default';
}

function isMatchingDefaultList(holidays: WorkHoliday[]): boolean {
  if (holidays.length !== DEFAULT_WORK_HOLIDAYS_2027.length) return false;
  return holidays.every((holiday, index) => {
    const baseline = DEFAULT_WORK_HOLIDAYS_2027[index];
    return baseline
      && holiday.id === baseline.id
      && holiday.date === baseline.date
      && holiday.name === baseline.name
      && holiday.usEasternDates === baseline.usEasternDates
      && holiday.remarks === baseline.remarks
      && Boolean(holiday.highlight) === Boolean(baseline.highlight);
  });
}

function menuPosition(rect: DOMRect) {
  const width = 184;
  const height = 96;
  const bottomNav = document.querySelector<HTMLElement>('.mobile-bottom-nav');
  const navRect = bottomNav?.getBoundingClientRect();
  const bottom = navRect && navRect.height > 0 ? Math.min(window.innerHeight, navRect.top) : window.innerHeight;
  const below = bottom - rect.bottom - 8;
  const above = rect.top - 8;
  const upwards = height > below && above > below;
  const maxHeight = Math.max(0, upwards ? above : below);
  return {
    left: Math.max(8, Math.min(rect.right - width, document.documentElement.clientWidth - width - 8)),
    top: upwards ? Math.max(8, rect.top - Math.min(height, maxHeight) - 4) : rect.bottom + 4,
    maxHeight,
  };
}

function HolidayRowActions({
  holidayLabel,
  onEdit,
  onDelete,
}: {
  holidayLabel: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<ReturnType<typeof menuPosition> | null>(null);
  const open = position !== null;

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) {
        setPosition(null);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPosition(null);
        trigger.current?.focus({ preventScroll: true });
      }
    };
    const focusOutside = (event: FocusEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) {
        setPosition(null);
      }
    };
    const reposition = () => {
      const rect = trigger.current?.getBoundingClientRect();
      setPosition(rect && rect.bottom >= 0 && rect.top <= window.innerHeight ? menuPosition(rect) : null);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    document.addEventListener('focusin', focusOutside);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('focusin', focusOutside);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="compact-actions-trigger work-log-holiday-more"
        aria-label={`Actions for ${holidayLabel}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setPosition(open ? null : menuPosition(trigger.current!.getBoundingClientRect()))}
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {position
        ? createPortal(
            <div
              ref={menu}
              className="holding-row-menu work-log-holiday-menu"
              role="menu"
              aria-label={`Actions for ${holidayLabel}`}
              style={position}
              onKeyDown={(event) => {
                const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
                const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                const next = event.key === 'ArrowDown'
                  ? (index + 1) % buttons.length
                  : event.key === 'ArrowUp'
                    ? (index + buttons.length - 1) % buttons.length
                    : event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? buttons.length - 1
                        : null;
                if (next !== null) {
                  event.preventDefault();
                  buttons[next]?.focus();
                }
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setPosition(null);
                  onEdit();
                }}
              >
                <span className="work-log-holiday-menu-label">
                  <Pencil size={15} aria-hidden="true" />
                  Edit holiday
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="holding-menu-remove"
                onClick={() => {
                  setPosition(null);
                  onDelete();
                  trigger.current?.focus({ preventScroll: true });
                }}
              >
                <span className="work-log-holiday-menu-label">
                  <Trash2 size={15} aria-hidden="true" />
                  Delete holiday
                </span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function WorkHolidaysCard({
  holidays,
  leaveBalance,
  scheduledAl,
  todayIso,
  onOpenCalendar,
  onSaveHoliday,
  onDeleteHoliday,
  onResetHolidays,
}: WorkHolidaysCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filter, setFilter] = useState<HolidayFilter>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [usDatesTouched, setUsDatesTouched] = useState(false);
  const [highlightTouched, setHighlightTouched] = useState(false);
  const [draft, setDraft] = useState<HolidayDraft>(() => createEmptyHolidayDraft('2027'));
  const [statusMessage, setStatusMessage] = useState<{ tone: 'neutral' | 'success' | 'error'; text: string } | null>(null);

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

  const sortedHolidays = useMemo(
    () => [...holidays].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)),
    [holidays],
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const holiday of sortedHolidays) {
      const year = holiday.date.slice(0, 4);
      if (/^\d{4}$/.test(year)) years.add(year);
    }
    return [...years].sort();
  }, [sortedHolidays]);

  const effectiveYear = selectedYear !== 'all' && availableYears.includes(selectedYear) ? selectedYear : 'all';

  const yearScopedHolidays = useMemo(
    () => (effectiveYear === 'all' ? sortedHolidays : sortedHolidays.filter((item) => item.date.startsWith(`${effectiveYear}-`))),
    [effectiveYear, sortedHolidays],
  );

  const counts = useMemo(() => {
    let weekday = 0;
    let company = 0;
    let meeting = 0;
    let weekend = 0;
    for (const holiday of yearScopedHolidays) {
      if (isWeekendHoliday(holiday)) weekend += 1;
      else weekday += 1;
      if (isCompanyOrReplacementHoliday(holiday)) company += 1;
      if (isMeetingRescheduleHoliday(holiday)) meeting += 1;
    }
    return { total: yearScopedHolidays.length, weekday, company, meeting, weekend };
  }, [yearScopedHolidays]);

  const nextUpcoming = useMemo(
    () => sortedHolidays.find((holiday) => holiday.date >= todayIso) ?? null,
    [sortedHolidays, todayIso],
  );

  const visibleHolidays = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return yearScopedHolidays.filter((holiday) => {
      if (filter === 'weekday' && isWeekendHoliday(holiday)) return false;
      if (filter === 'weekend' && !isWeekendHoliday(holiday)) return false;
      if (filter === 'company' && !isCompanyOrReplacementHoliday(holiday)) return false;
      if (filter === 'meeting' && !isMeetingRescheduleHoliday(holiday)) return false;
      if (!query) return true;
      const formattedDate = formatHolidayDate(holiday.date).toLowerCase();
      const weekday = getHolidayWeekday(holiday.date).toLowerCase();
      return (
        holiday.name.toLowerCase().includes(query)
        || holiday.remarks.toLowerCase().includes(query)
        || holiday.usEasternDates.toLowerCase().includes(query)
        || formattedDate.includes(query)
        || weekday.includes(query)
      );
    });
  }, [filter, searchQuery, yearScopedHolidays]);

  const headingTitle = effectiveYear !== 'all'
    ? `${effectiveYear} Public Holidays`
    : availableYears.length === 1
      ? `${availableYears[0]} Public Holidays`
      : 'Company Public Holidays';

  const showResetButton = useMemo(() => !isMatchingDefaultList(holidays), [holidays]);

  const openAddForm = () => {
    const targetYear = effectiveYear !== 'all' ? effectiveYear : (availableYears[availableYears.length - 1] ?? '2027');
    setEditingId(null);
    setDraft(createEmptyHolidayDraft(targetYear));
    setUsDatesTouched(false);
    setHighlightTouched(false);
    setIsFormOpen(true);
    setStatusMessage(null);
  };

  const openEditForm = (holiday: WorkHoliday) => {
    setEditingId(holiday.id);
    setDraft({
      date: holiday.date,
      name: holiday.name,
      usEasternDates: holiday.usEasternDates,
      remarks: holiday.remarks,
      highlight: Boolean(holiday.highlight),
    });
    setUsDatesTouched(true);
    setHighlightTouched(true);
    setIsFormOpen(true);
    setStatusMessage({ tone: 'neutral', text: `Editing ${holiday.name} (${formatHolidayDate(holiday.date)}).` });
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name || !isValidWorkLogDate(draft.date)) {
      setStatusMessage({ tone: 'error', text: 'Enter a valid Malaysia date and holiday name before saving.' });
      return;
    }

    const nextHoliday: WorkHoliday = {
      id: editingId ?? createHolidayId(),
      date: draft.date,
      name,
      usEasternDates: draft.usEasternDates.trim() || suggestUsEasternDates(draft.date),
      remarks: draft.remarks.trim(),
      ...(draft.highlight ? { highlight: true } : {}),
    };

    const persisted = await onSaveHoliday(nextHoliday, Boolean(editingId));
    setStatusMessage({
      tone: persisted ? 'success' : 'neutral',
      text: persisted
        ? `${editingId ? 'Updated' : 'Added'} ${name} (${formatHolidayDate(nextHoliday.date)}).`
        : `${editingId ? 'Updated' : 'Added'} ${name}, but saving is not confirmed.`,
    });
    closeForm();
  };

  const handleDelete = async (holiday: WorkHoliday) => {
    if (!window.confirm(`Remove “${holiday.name}” (${formatHolidayDate(holiday.date)}) from your holiday list?`)) return;
    const persisted = await onDeleteHoliday(holiday);
    if (editingId === holiday.id) closeForm();
    setStatusMessage({
      tone: persisted ? 'success' : 'neutral',
      text: persisted
        ? `Removed ${holiday.name}.`
        : `Removal of ${holiday.name} is not confirmed saved.`,
    });
  };

  const handleReset = async () => {
    if (!window.confirm('Restore the default 2027 Penang company holiday schedule?')) return;
    const persisted = await onResetHolidays();
    closeForm();
    setFilter('all');
    setSelectedYear('all');
    setSearchQuery('');
    setStatusMessage({
      tone: persisted ? 'success' : 'neutral',
      text: persisted
        ? 'Restored the default 2027 company holiday list.'
        : 'Restored default holidays, but saving is not confirmed.',
    });
  };

  const filterOptions: Array<{ id: HolidayFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.total },
    { id: 'weekday', label: 'Weekday off', count: counts.weekday },
    { id: 'company', label: 'Company & replacement', count: counts.company },
    { id: 'meeting', label: 'Reschedule meeting', count: counts.meeting },
    { id: 'weekend', label: 'Weekend', count: counts.weekend },
  ];

  return (
    <section className="work-log-holidays-card" aria-labelledby="work-log-holidays-title">
      <div className="work-log-card-heading">
        <div>
          <p className="eyebrow">Company calendar</p>
          <h2 id="work-log-holidays-title">{headingTitle}</h2>
          <p className="work-log-holidays-subtitle">{WORK_HOLIDAY_2027_REGION_LABEL}</p>
        </div>
        <div className="work-log-toolbar">
          {availableYears.length > 1 ? (
            <label className="work-log-holidays-year-picker">
              <span className="sr-only">Filter holidays by year</span>
              <select
                value={effectiveYear}
                onChange={(event) => setSelectedYear(event.currentTarget.value)}
                aria-label="Holiday year"
              >
                <option value="all">All years</option>
                {availableYears.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </label>
          ) : null}
          <button
            type="button"
            className="work-log-tool-button work-log-holidays-add-toggle"
            onClick={() => (isFormOpen && !editingId ? closeForm() : openAddForm())}
            aria-expanded={isFormOpen}
          >
            {isFormOpen && !editingId ? 'Close form' : 'Add holiday'}
          </button>
          {showResetButton ? (
            <button
              type="button"
              className="work-log-tool-button"
              onClick={() => void handleReset()}
            >
              Restore 2027 list
            </button>
          ) : null}
          <span className="work-log-count" aria-label={`${visibleHolidays.length} holidays shown`}>
            {visibleHolidays.length}
          </span>
        </div>
      </div>

      <dl className="work-log-holidays-summary" aria-label="Holiday schedule summary">
        <div className="work-log-holidays-metric">
          <dt>Weekday off-days</dt>
          <dd>{counts.weekday} days</dd>
        </div>
        <div className="work-log-holidays-metric work-log-holidays-metric-al">
          <div className="work-log-holidays-metric-head">
            <dt>Annual leave (AL)</dt>
            {onOpenCalendar ? (
              <button
                type="button"
                className="work-log-holidays-metric-link"
                onClick={onOpenCalendar}
              >
                Schedule AL
              </button>
            ) : null}
          </div>
          {(() => {
            const totalAl = leaveBalance.current + leaveBalance.nextYear;
            const remainingAl = totalAl - scheduledAl;
            return (
              <>
                <dd className={remainingAl < 0 ? 'is-over-limit' : undefined}>
                  {scheduledAl > 0
                    ? `${formatAlDaysValue(remainingAl)} of ${formatAlDaysValue(totalAl)} days left`
                    : `${formatAlDaysValue(totalAl)} days`}
                </dd>
                <small className="work-log-holidays-metric-sub">
                  {scheduledAl > 0
                    ? `${formatAlDaysValue(scheduledAl)} scheduled (${formatAlDaysValue(leaveBalance.current)} current + ${formatAlDaysValue(leaveBalance.nextYear)} next year)`
                    : `${formatAlDaysValue(leaveBalance.current)} current + ${formatAlDaysValue(leaveBalance.nextYear)} next year`}
                </small>
              </>
            );
          })()}
        </div>
        <div className="work-log-holidays-metric">
          <dt>Next upcoming</dt>
          <dd>
            {nextUpcoming
              ? `${nextUpcoming.name} (${formatHolidayDate(nextUpcoming.date)})`
              : 'No upcoming dates'}
          </dd>
        </div>
      </dl>

      {isFormOpen ? (
        <form className="work-log-holiday-form" onSubmit={handleSubmit}>
          <div className="work-log-holiday-form-grid">
            <label className="work-log-field" htmlFor="work-holiday-date">
              <span>Malaysia date</span>
              <input
                id="work-holiday-date"
                type="date"
                value={draft.date}
                min="0001-01-01"
                max="9999-12-31"
                required
                onChange={(event) => {
                  const nextDate = event.currentTarget.value;
                  setDraft((current) => ({
                    ...current,
                    date: nextDate,
                    usEasternDates: usDatesTouched ? current.usEasternDates : suggestUsEasternDates(nextDate),
                  }));
                }}
              />
            </label>
            <label className="work-log-field" htmlFor="work-holiday-name">
              <span>Public holiday</span>
              <input
                id="work-holiday-name"
                type="text"
                value={draft.name}
                maxLength={120}
                placeholder="e.g. Christmas Day"
                required
                onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
              />
            </label>
            <label className="work-log-field" htmlFor="work-holiday-us-dates">
              <span>US Eastern dates <small>optional</small></span>
              <input
                id="work-holiday-us-dates"
                type="text"
                value={draft.usEasternDates}
                maxLength={80}
                placeholder="e.g. Fri 24 Dec - Sat 25 Dec"
                onChange={(event) => {
                  setUsDatesTouched(true);
                  setDraft({ ...draft, usEasternDates: event.currentTarget.value });
                }}
              />
            </label>
            <label className="work-log-field" htmlFor="work-holiday-remarks">
              <span>Remarks <small>optional</small></span>
              <input
                id="work-holiday-remarks"
                type="text"
                value={draft.remarks}
                maxLength={120}
                placeholder="e.g. Replacement, Mandatory, Weekend"
                onChange={(event) => {
                  const nextRemarks = event.currentTarget.value;
                  setDraft((current) => ({
                    ...current,
                    remarks: nextRemarks,
                    highlight: highlightTouched ? current.highlight : /replacement|company/i.test(nextRemarks),
                  }));
                }}
              />
            </label>
          </div>

          <div className="work-log-holiday-form-footer">
            <label className="work-log-holiday-highlight-toggle" htmlFor="work-holiday-highlight">
              <input
                id="work-holiday-highlight"
                type="checkbox"
                checked={draft.highlight}
                onChange={(event) => {
                  setHighlightTouched(true);
                  setDraft({ ...draft, highlight: event.currentTarget.checked });
                }}
              />
              <span>Mark as replacement or additional company holiday</span>
            </label>
            <div className="work-log-holiday-form-actions">
              <button type="button" className="work-log-tool-button" onClick={closeForm}>
                Cancel
              </button>
              <button type="submit" className="work-log-save-button">
                {editingId ? 'Save holiday' : 'Add holiday'}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {statusMessage ? (
        <p className={`work-log-holidays-status work-log-status-${statusMessage.tone}`} role="status">
          {statusMessage.text}
        </p>
      ) : null}

      <div className="work-log-holidays-controls">
        <div className="work-log-holidays-filters" role="group" aria-label="Filter holidays">
          {filterOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`work-log-holiday-filter${filter === option.id ? ' is-active' : ''}`}
              aria-pressed={filter === option.id}
              onClick={() => setFilter(option.id)}
            >
              <span>{option.label}</span>
              <span className="work-log-holiday-filter-count">{option.count}</span>
            </button>
          ))}
        </div>

        <div className="work-log-holidays-search">
          <input
            type="search"
            className="work-log-search-input"
            placeholder="Search holidays, dates, or remarks…"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.currentTarget.value)}
            aria-label="Search company holidays"
          />
          {searchQuery ? (
            <button
              type="button"
              className="work-log-search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="Clear holiday search"
            >
              ×
            </button>
          ) : null}
        </div>
      </div>

      {visibleHolidays.length === 0 ? (
        <div className="work-log-holidays-empty">
          <h3>No holidays match this view</h3>
          <p>
            {holidays.length === 0
              ? 'Add a company holiday above or restore the default 2027 schedule.'
              : 'Try a different filter or clear the search text.'}
          </p>
        </div>
      ) : (
        <div className="work-log-holidays-table-wrap">
          <table className="work-log-holidays-table">
            <thead>
              <tr>
                <th scope="col" className="work-log-holiday-date-col">Malaysia date</th>
                <th scope="col" className="work-log-holiday-name-col">Public holiday</th>
                <th scope="col" className="work-log-holiday-countdown-col">Countdown</th>
                <th scope="col" className="work-log-holiday-us-col">US Eastern dates</th>
                <th scope="col" className="work-log-holiday-remarks-col">Remarks</th>
                <th scope="col" className="work-log-holidays-actions-col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleHolidays.map((holiday) => {
                const weekday = getHolidayWeekday(holiday.date);
                const weekend = isWeekendHoliday(holiday);
                const isMidweek = weekday === 'Tue' || weekday === 'Wed' || weekday === 'Thu';
                const isNext = nextUpcoming?.id === holiday.id;
                const countdown = formatHolidayCountdown(holiday.date, nowMs);
                const isPast = countdown.status === 'past';
                const isEditing = editingId === holiday.id;
                const remarkTone = getRemarkTone(holiday);
                const holidayLabel = `${holiday.name} on ${formatHolidayDate(holiday.date)}`;
                const rowClasses = [
                  isMidweek ? 'is-midweek' : '',
                  weekend ? 'is-weekend' : '',
                  isPast ? 'is-past' : '',
                  isEditing ? 'is-editing' : '',
                ].filter(Boolean).join(' ');
                const dayClasses = [
                  'work-log-holiday-day',
                  weekend ? 'is-weekend' : '',
                  isMidweek ? 'is-midweek' : '',
                ].filter(Boolean).join(' ');

                return (
                  <tr key={holiday.id} className={rowClasses || undefined}>
                    <td className="work-log-holiday-date-cell">
                      <div className="work-log-holiday-date-stack">
                        <time dateTime={holiday.date}>{formatHolidayDate(holiday.date)}</time>
                        <span className={dayClasses}>
                          {weekday}
                        </span>
                      </div>
                    </td>
                    <td className="work-log-holiday-name-cell">
                      <div className="work-log-holiday-name-wrap">
                        <span className="work-log-holiday-name">{holiday.name}</span>
                        {isNext ? <span className="work-log-holiday-next-pill">Next</span> : null}
                      </div>
                      {holiday.usEasternDates ? (
                        <span className="work-log-holiday-us-inline">
                          US Eastern: {holiday.usEasternDates}
                        </span>
                      ) : null}
                    </td>
                    <td className="work-log-holiday-countdown-cell">
                      <span
                        role="timer"
                        aria-live="off"
                        aria-label={`Countdown for ${holidayLabel}: ${countdown.ariaLabel}`}
                        title={`${formatHolidayDate(holiday.date)} (MYT)`}
                        className={`work-log-holiday-countdown work-log-holiday-countdown-${countdown.status}${isNext ? ' is-next' : ''}`}
                      >
                        {countdown.text}
                      </span>
                    </td>
                    <td className="work-log-holiday-us-cell">
                      {holiday.usEasternDates || <span className="work-log-holiday-muted">—</span>}
                    </td>
                    <td className={`work-log-holiday-remarks-cell${holiday.remarks ? '' : ' is-empty'}`}>
                      {holiday.remarks ? (
                        <span
                          className={`work-log-holiday-badge work-log-holiday-badge-${remarkTone}${holiday.remarks.length > 36 ? ' is-multiline' : ''}`}
                        >
                          {holiday.remarks}
                        </span>
                      ) : (
                        <span className="work-log-holiday-muted" aria-label="No remarks">—</span>
                      )}
                    </td>
                    <td className="work-log-holidays-actions-cell">
                      <HolidayRowActions
                        holidayLabel={holidayLabel}
                        onEdit={() => openEditForm(holiday)}
                        onDelete={() => void handleDelete(holiday)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="work-log-holidays-notes" aria-label="Holiday schedule reference notes">
        {WORK_HOLIDAY_2027_NOTES.map((note) => (
          <p key={note.label}>
            <strong>{note.label}:</strong> {note.text}
          </p>
        ))}
      </div>
    </section>
  );
}
