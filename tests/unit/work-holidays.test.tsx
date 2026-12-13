import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkDashboardCard } from '@/src/components/dashboard/WorkDashboardCard';
import {
  DEFAULT_WORK_HOLIDAYS_2027,
  formatHolidayCountdown,
  formatHolidayDate,
  getHolidayWeekday,
  isCompanyOrReplacementHoliday,
  isMeetingRescheduleHoliday,
  isWeekendHoliday,
  suggestUsEasternDates,
} from '@/src/data/workHolidays';
import {
  calculateLeaveMetrics,
  calculateTotalScheduledAl,
  findBestLongWeekendSuggestions,
  formatLeaveRange,
  getFixedMonthSlots,
  groupSelectedDatesIntoRanges,
} from '@/src/data/workLeave';
import {
  DEFAULT_COMMUTE_STATE,
  DEFAULT_FINANCE_STATE,
  DEFAULT_TRAVEL_STATE,
  DEFAULT_WORK_LOG_STATE,
  normalizeWorkLogState,
} from '@/src/state/defaults';
import { createCommuteScenarioCollection, createTravelScenarioCollection } from '@/src/state/scenarios';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';
import { WorkLogPage } from '@/src/views/WorkLogPage';

describe('work log 2027 company holidays', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('includes all 25 Penang 2027 company holidays with accurate dates and categories', () => {
    expect(DEFAULT_WORK_HOLIDAYS_2027).toHaveLength(25);
    expect(DEFAULT_WORK_HOLIDAYS_2027.filter((item) => !isWeekendHoliday(item))).toHaveLength(19);
    expect(DEFAULT_WORK_HOLIDAYS_2027.filter((item) => isWeekendHoliday(item))).toHaveLength(6);
    expect(DEFAULT_WORK_HOLIDAYS_2027.filter((item) => isCompanyOrReplacementHoliday(item))).toHaveLength(7);
    expect(DEFAULT_WORK_HOLIDAYS_2027.filter((item) => isMeetingRescheduleHoliday(item))).toHaveLength(3);

    expect(formatHolidayDate('2027-01-01')).toBe('01 Jan 2027');
    expect(getHolidayWeekday('2027-01-01')).toBe('Fri');
    expect(suggestUsEasternDates('2027-01-01')).toBe('Thu 31 Dec 2026 - Fri 01 Jan');
    expect(suggestUsEasternDates('2027-12-25')).toBe('Fri 24 Dec - Sat 25 Dec');

    expect(formatHolidayCountdown('2027-01-01', Date.parse('2026-12-09T18:31:12+08:00'))).toMatchObject({
      status: 'upcoming',
      text: '22d 05:28:48',
    });
    expect(formatHolidayCountdown('2027-01-01', Date.parse('2027-01-01T10:00:00+08:00'))).toMatchObject({
      status: 'today',
      text: 'Today',
    });
    expect(formatHolidayCountdown('2027-01-01', Date.parse('2027-01-02T00:00:00+08:00'))).toMatchObject({
      status: 'past',
      text: 'Passed',
    });
  });

  it('defaults missing holidays in saved work log state while preserving explicit custom or empty lists', () => {
    const legacyState = normalizeWorkLogState({ entries: [], projects: [] });
    expect(legacyState.holidays).toHaveLength(25);

    const emptied = normalizeWorkLogState({ entries: [], projects: [], holidays: [] });
    expect(emptied.holidays).toEqual([]);

    const custom = normalizeWorkLogState({
      entries: [],
      holidays: [
        {
          id: 'custom-xmas',
          date: '2027-12-25',
          name: 'Christmas Day',
          usEasternDates: 'Fri 24 Dec - Sat 25 Dec',
          remarks: 'Weekend',
        },
        {
          id: 'invalid-date',
          date: '2027-02-30',
          name: 'Invalid',
          usEasternDates: '',
          remarks: '',
        },
      ],
    });
    expect(custom.holidays).toEqual([
      {
        id: 'custom-xmas',
        date: '2027-12-25',
        name: 'Christmas Day',
        usEasternDates: 'Fri 24 Dec - Sat 25 Dec',
        remarks: 'Weekend',
      },
    ]);
  });

  it('round-trips work holidays through LifeCalc backups and rejects invalid holiday records', () => {
    const workLogWithCustom = {
      ...DEFAULT_WORK_LOG_STATE,
      holidays: [
        ...DEFAULT_WORK_HOLIDAYS_2027,
        {
          id: 'holiday-2027-12-25-christmas',
          date: '2027-12-25',
          name: 'Christmas Day',
          usEasternDates: 'Fri 24 Dec - Sat 25 Dec',
          remarks: 'Mandatory / weekend',
        },
      ],
    };

    const backup = createLifeCalcBackup(
      DEFAULT_COMMUTE_STATE,
      DEFAULT_FINANCE_STATE,
      workLogWithCustom,
      DEFAULT_TRAVEL_STATE,
      new Date('2026-12-09T00:00:00Z'),
      createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE),
      createTravelScenarioCollection(DEFAULT_TRAVEL_STATE),
    );

    const parsed = parseLifeCalcBackup(backup);
    expect(parsed.workLog?.holidays).toHaveLength(26);
    expect(parsed.workLog?.holidays?.[25]).toMatchObject({
      date: '2027-12-25',
      name: 'Christmas Day',
    });
    expect(parsed.workLog?.leaveBalance).toEqual({ current: 11, nextYear: 12 });

    const withLeaveBackup = createLifeCalcBackup(
      DEFAULT_COMMUTE_STATE,
      DEFAULT_FINANCE_STATE,
      {
        ...workLogWithCustom,
        leaveBalance: { current: 10, nextYear: 14 },
        leaveEntries: [
          { id: 'leave-1', startDate: '2027-10-29', endDate: '2027-10-29', note: 'Deepavali bridge' },
        ],
      },
      DEFAULT_TRAVEL_STATE,
      new Date('2026-12-09T00:00:00Z'),
      createCommuteScenarioCollection(DEFAULT_COMMUTE_STATE),
      createTravelScenarioCollection(DEFAULT_TRAVEL_STATE),
    );
    const parsedWithLeave = parseLifeCalcBackup(withLeaveBackup);
    expect(parsedWithLeave.workLog?.leaveBalance).toEqual({ current: 10, nextYear: 14 });
    expect(parsedWithLeave.workLog?.leaveEntries).toEqual([
      { id: 'leave-1', startDate: '2027-10-29', endDate: '2027-10-29', note: 'Deepavali bridge' },
    ]);

    const corrupted = structuredClone(backup) as unknown as Record<string, unknown>;
    corrupted['lifecalc.workLog'] = {
      entries: [],
      projects: [],
      holidays: [{ id: 'bad', date: 'not-a-date', name: 'Broken', usEasternDates: '', remarks: '' }],
    };
    expect(() => parseLifeCalcBackup(corrupted)).toThrow('work log data');

    const corruptedLeave = structuredClone(backup) as unknown as Record<string, unknown>;
    corruptedLeave['lifecalc.workLog'] = {
      entries: [],
      leaveEntries: [{ id: 'bad-leave', startDate: '2027-10-30', endDate: '2027-10-28', note: '' }],
    };
    expect(() => parseLifeCalcBackup(corruptedLeave)).toThrow('work log data');
  });

  it('calculates AL days skipping weekends and public holidays and computes consecutive days off', () => {
    const holidayDates = new Set(DEFAULT_WORK_HOLIDAYS_2027.map((item) => item.date));

    // Fri 14 May -> Tue 18 May crosses Sat 15, Sun 16, and Mon 17 (Hari Raya Haji)
    const mayMetrics = calculateLeaveMetrics('2027-05-14', '2027-05-18', holidayDates);
    expect(mayMetrics.alDays).toBe(2);
    expect(mayMetrics.weekendDays).toBe(2);
    expect(mayMetrics.publicHolidayDays).toBe(1);
    expect(mayMetrics.consecutiveDaysOff).toBe(5);

    // Fri 29 Oct next to Deepavali (Thu 28 Oct) + Sat/Sun 30-31 Oct = 1 AL day for 4 days off
    const deepavaliBridge = calculateLeaveMetrics('2027-10-29', '2027-10-29', holidayDates);
    expect(deepavaliBridge.alDays).toBe(1);
    expect(deepavaliBridge.consecutiveDaysOff).toBe(4);
    expect(deepavaliBridge.breakStartDate).toBe('2027-10-28');
    expect(deepavaliBridge.breakEndDate).toBe('2027-10-31');

    // Reversed drag range normalizes cleanly
    const reversed = calculateLeaveMetrics('2027-05-21', '2027-05-18', holidayDates);
    expect(reversed.startDate).toBe('2027-05-18');
    expect(reversed.endDate).toBe('2027-05-21');
    expect(reversed.alDays).toBe(3); // 18, 19, 21 (skips Thu 20 Wesak Day)
    expect(reversed.consecutiveDaysOff).toBe(9); // Sat 15 May -> Sun 23 May

    expect(formatLeaveRange('2027-05-18', '2027-05-21')).toBe('18 – 21 May 2027');
    expect(calculateTotalScheduledAl([
      { id: '1', startDate: '2027-05-18', endDate: '2027-05-21', note: '' },
      { id: '2', startDate: '2027-10-29', endDate: '2027-10-29', note: '' },
    ], holidayDates)).toBe(4);

    // Fixed 6-row grid always renders 42 slots
    expect(getFixedMonthSlots(2027, 0)).toHaveLength(42);
    expect(getFixedMonthSlots(2027, 1)).toHaveLength(42);

    // Multi-date grouping merges weekend/PH-bridged cross-month dates and splits disconnected dates
    const grouped = groupSelectedDatesIntoRanges(
      ['2027-01-29', '2027-02-01', '2027-02-02', '2027-02-18'],
      holidayDates,
    );
    expect(grouped).toHaveLength(2);
    expect(grouped[0]).toMatchObject({
      startDate: '2027-01-29',
      endDate: '2027-02-02',
      alDays: 3,
      consecutiveDaysOff: 5,
    });
    expect(grouped[1]).toMatchObject({
      startDate: '2027-02-18',
      endDate: '2027-02-18',
      alDays: 1,
    });
  });

  it('shows 11 + 12 = 23 AL in summary and supports multi-date clicking and cross-month dragging', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    try {
      render(<WorkLogPage />);

      // Middle summary metric shows AL balance (11 current + 12 next year = 23 days)
      const holidaysSection = screen.getByRole('region', { name: '2027 Public Holidays' });
      expect(within(holidaysSection).getByText('Annual leave (AL)')).toBeInTheDocument();
      expect(within(holidaysSection).getByText('23 days')).toBeInTheDocument();
      expect(within(holidaysSection).getByText('11 current + 12 next year')).toBeInTheDocument();

      // Default 2-month view shows January 2027 and February 2027 simultaneously with stable composer already rendered
      const calendarSection = screen.getByRole('region', { name: 'AL Calendar' });
      expect(within(calendarSection).getByText('January 2027')).toBeInTheDocument();
      expect(within(calendarSection).getByText('February 2027')).toBeInTheDocument();
      expect(within(calendarSection).getByRole('button', { name: 'Confirm AL' })).toBeDisabled();

      // Click multiple dates across Jan and Feb (Fri 29 Jan + Mon 01 Feb + Tue 02 Feb + Thu 18 Feb)
      const jan29 = calendarSection.querySelector<HTMLButtonElement>('[data-calendar-date="2027-01-29"]')!;
      const feb01 = calendarSection.querySelector<HTMLButtonElement>('[data-calendar-date="2027-02-01"]')!;
      const feb02 = calendarSection.querySelector<HTMLButtonElement>('[data-calendar-date="2027-02-02"]')!;
      const feb18 = calendarSection.querySelector<HTMLButtonElement>('[data-calendar-date="2027-02-18"]')!;

      fireEvent.click(jan29);
      fireEvent.click(feb01);
      fireEvent.click(feb02);
      fireEvent.click(feb18);

      expect(within(calendarSection).getByText('4 AL days selected')).toBeInTheDocument();
      expect(within(calendarSection).getByRole('button', { name: '29 Jan – 02 Feb 2027' })).toBeInTheDocument();
      expect(within(calendarSection).getByRole('button', { name: '18 Feb 2027' })).toBeInTheDocument();

      // Toggle 18 Feb back off with a second click -> leaves only the 3-day cross-month range
      fireEvent.click(feb18);
      expect(within(calendarSection).getByText('3 AL days selected')).toBeInTheDocument();

      fireEvent.change(within(calendarSection).getByLabelText(/Note/), { target: { value: 'Cross-month break' } });
      fireEvent.click(within(calendarSection).getByRole('button', { name: 'Confirm AL' }));

      expect(await within(calendarSection).findByText(/Scheduled 3 AL days/)).toBeInTheDocument();
      expect(within(holidaysSection).getByText('20 of 23 days left')).toBeInTheDocument();
      expect(within(calendarSection).getByText('Cross-month break')).toBeInTheDocument();

      // Switch to May 2027 (shows May + June) and drag Tue 18 May -> Fri 21 May (skips Wesak Day)
      fireEvent.click(within(calendarSection).getByRole('button', { name: 'May' }));
      expect(within(calendarSection).getByText('May 2027')).toBeInTheDocument();
      expect(within(calendarSection).getByText('June 2027')).toBeInTheDocument();

      const startCell = calendarSection.querySelector<HTMLButtonElement>('[data-calendar-date="2027-05-18"]')!;
      const endCell = calendarSection.querySelector<HTMLButtonElement>('[data-calendar-date="2027-05-21"]')!;
      fireEvent.pointerDown(startCell, { button: 0 });
      fireEvent.pointerEnter(endCell);
      fireEvent.pointerUp(window);

      expect(within(calendarSection).getByText('3 AL days selected')).toBeInTheDocument();
      expect(within(calendarSection).getByText('9 days off in a row')).toBeInTheDocument();
      fireEvent.click(within(calendarSection).getByRole('button', { name: 'Confirm AL' }));
      expect(await within(calendarSection).findByText(/Scheduled 3 AL days/)).toBeInTheDocument();
      expect(within(holidaysSection).getByText('17 of 23 days left')).toBeInTheDocument();

      // Update AL balance in-place inside sidebar (12 + 12 = 24 total -> 18 left)
      fireEvent.click(within(calendarSection).getByRole('button', { name: 'Edit AL balance' }));
      fireEvent.change(within(calendarSection).getByLabelText('Current AL days'), { target: { value: '12' } });
      fireEvent.click(within(calendarSection).getByRole('button', { name: 'Save balance' }));
      expect(await within(calendarSection).findByText(/Updated AL balance to 24 total days/)).toBeInTheDocument();
      expect(within(holidaysSection).getByText('18 of 24 days left')).toBeInTheDocument();

      // Delete both scheduled AL bookings
      fireEvent.click(within(calendarSection).getByRole('button', { name: 'Delete AL 29 Jan – 02 Feb 2027' }));
      expect(await within(calendarSection).findByText(/Removed AL/)).toBeInTheDocument();
      fireEvent.click(within(calendarSection).getByRole('button', { name: 'Delete AL 18 – 21 May 2027' }));
      expect(await within(calendarSection).findByText(/Removed AL/)).toBeInTheDocument();
      expect(within(holidaysSection).getByText('24 days')).toBeInTheDocument();
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it('finds best 2027 long-weekend suggestions, applies one on the calendar, and toggles Year view', async () => {
    const suggestions = findBestLongWeekendSuggestions(2027, DEFAULT_WORK_HOLIDAYS_2027, []);
    expect(suggestions.length).toBeGreaterThanOrEqual(5);

    const mayMegaBreak = suggestions.find((item) => item.alDates.includes('2027-05-18'));
    expect(mayMegaBreak).toMatchObject({
      alDays: 3,
      consecutiveDaysOff: 9,
      breakStartDate: '2027-05-15',
      breakEndDate: '2027-05-23',
    });

    const deepavaliBridge = suggestions.find((item) => item.alDates.includes('2027-10-29'));
    expect(deepavaliBridge).toMatchObject({
      alDays: 1,
      consecutiveDaysOff: 4,
    });

    render(<WorkLogPage />);
    const calendarSection = screen.getByRole('region', { name: 'AL Calendar' });

    // Switch to Year-at-a-glance view -> all 12 months render simultaneously
    fireEvent.click(within(calendarSection).getByRole('button', { name: 'Year' }));
    expect(within(calendarSection).getByText('2027 Overview')).toBeInTheDocument();
    expect(within(calendarSection).getByRole('button', { name: 'December' })).toBeInTheDocument();

    // Clicking a month title in Year view opens 2-month view on that month
    fireEvent.click(within(calendarSection).getByRole('button', { name: 'October' }));
    expect(within(calendarSection).getByText('October 2027')).toBeInTheDocument();
    expect(within(calendarSection).getByText('November 2027')).toBeInTheDocument();

    // Apply a suggestion from AL Optimizer -> loads dates into selection and confirms AL
    const selectButtons = within(calendarSection).getAllByRole('button', { name: 'Select on calendar' });
    expect(selectButtons.length).toBeGreaterThan(0);
    fireEvent.click(selectButtons[0]);
    expect(within(calendarSection).getByRole('button', { name: 'Confirm AL' })).not.toBeDisabled();
    fireEvent.click(within(calendarSection).getByRole('button', { name: 'Confirm AL' }));
    expect(await within(calendarSection).findByText(/Scheduled \d+ AL/)).toBeInTheDocument();
    expect(within(calendarSection).getByText('Already scheduled')).toBeInTheDocument();
  });

  it('renders the Home Dashboard Work glance card with countdown, next AL, and remaining balance', () => {
    const onOpen = vi.fn();
    render(
      <WorkDashboardCard
        workLog={{
          entries: [],
          projects: [],
          holidays: DEFAULT_WORK_HOLIDAYS_2027,
          leaveBalance: { current: 11, nextYear: 12 },
          leaveEntries: [
            { id: 'leave-may', startDate: '2027-05-18', endDate: '2027-05-21', note: 'May holiday' },
          ],
        }}
        onOpen={onOpen}
      />,
    );

    const card = screen.getByRole('region', { name: 'Holidays & annual leave' });
    expect(within(card).getByText("New Year's Day")).toBeInTheDocument();
    expect(within(card).getByRole('timer')).toBeInTheDocument();
    expect(within(card).getByText('18 – 21 May 2027')).toBeInTheDocument();
    expect(within(card).getByText(/3 AL days, 9 days off \(May holiday\)/)).toBeInTheDocument();
    expect(within(card).getByText('20 of 23 days')).toBeInTheDocument();

    fireEvent.click(within(card).getByRole('button', { name: 'Open Work workspace' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('supports project status badges, tagging versions to projects, and filtering releases per project', async () => {
    render(<WorkLogPage />);
    fireEvent.click(screen.getByRole('tab', { name: /Work Log/ }));

    // Add two projects via the Add project sidebar drawer
    fireEvent.click(screen.getByRole('button', { name: 'Add project' }));
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Vault Client' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save project' }));

    fireEvent.click(screen.getByRole('button', { name: 'Add project' }));
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Goose Reader' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save project' }));

    // Update Vault Client status to On hold
    const vaultStatus = screen.getByLabelText('Status for Vault Client');
    expect(vaultStatus).toHaveValue('active');
    fireEvent.change(vaultStatus, { target: { value: 'on-hold' } });
    expect(vaultStatus).toHaveValue('on-hold');

    // Tag v1.0.0 to Vault Client and v2.0.0 to Goose Reader
    const versionForm = screen.getByRole('region', { name: 'Log a version' });
    const projectSelect = within(versionForm).getByLabelText(/Project/);
    const vaultOption = within(projectSelect).getByRole('option', { name: 'Vault Client' }) as HTMLOptionElement;
    const gooseOption = within(projectSelect).getByRole('option', { name: 'Goose Reader' }) as HTMLOptionElement;

    fireEvent.change(screen.getByLabelText('Version'), { target: { value: 'v1.0.0' } });
    fireEvent.change(projectSelect, { target: { value: vaultOption.value } });
    fireEvent.click(screen.getByRole('button', { name: 'Add version' }));
    expect(await screen.findByText('Added v1.0.0.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Version'), { target: { value: 'v2.0.0' } });
    fireEvent.change(projectSelect, { target: { value: gooseOption.value } });
    fireEvent.click(screen.getByRole('button', { name: 'Add version' }));
    expect(await screen.findByText('Added v2.0.0.')).toBeInTheDocument();

    // Filter releases by Vault Client -> only v1.0.0 shown
    const filterSelect = screen.getByLabelText('Filter releases by project');
    fireEvent.change(filterSelect, { target: { value: vaultOption.value } });
    expect(screen.getByText('v1.0.0')).toBeInTheDocument();
    expect(screen.queryByText('v2.0.0')).not.toBeInTheDocument();

    // Verify persistence and backup round-trip
    const stored = JSON.parse(window.localStorage.getItem('lifecalc.workLog') ?? '{}');
    const savedVault = stored.projects.find((p: { name: string }) => p.name === 'Vault Client');
    expect(savedVault.status).toBe('on-hold');
    const savedV1 = stored.entries.find((e: { version: string }) => e.version === 'v1.0.0');
    expect(savedV1.projectId).toBe(savedVault.id);
  });

  it('renders, filters, adds, edits, deletes, and restores company holidays in WorkLogPage', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    try {
      render(<WorkLogPage />);

      const holidaysTab = screen.getByRole('tab', { name: /Public Holidays/ });
      const workLogTab = screen.getByRole('tab', { name: /Work Log/ });
      expect(holidaysTab).toHaveAttribute('aria-selected', 'true');
      expect(workLogTab).toHaveAttribute('aria-selected', 'false');
      expect(screen.getByRole('tabpanel', { name: /Public Holidays/ })).toBeVisible();
      expect(screen.queryByRole('tabpanel', { name: /Work Log/ })).not.toBeInTheDocument();

      fireEvent.click(workLogTab);
      expect(workLogTab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tabpanel', { name: /Work Log/ })).toBeVisible();

      fireEvent.click(holidaysTab);
      expect(holidaysTab).toHaveAttribute('aria-selected', 'true');

      const section = screen.getByRole('region', { name: '2027 Public Holidays' });
      const table = within(section).getByRole('table');
      expect(within(table).getAllByRole('row')).toHaveLength(26); // 1 header + 25 holidays
      expect(within(table).getAllByRole('timer')).toHaveLength(25);
      expect(within(table).getByText("New Year's Day")).toBeInTheDocument();
      expect(within(table).getByText('George Town World Heritage City Day')).toBeInTheDocument();
      expect(within(table).getByText('Deepavali')).toBeInTheDocument();

      // Tue / Wed / Thu PH rows and day labels get midweek highlight; Mon / Fri / Sat / Sun (including replacements) do not
      const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
      const highlightedRows = bodyRows.filter((row) => row.classList.contains('is-midweek'));
      const nonHighlightedRows = bodyRows.filter((row) => !row.classList.contains('is-midweek'));
      expect(bodyRows.some((row) => row.classList.contains('is-highlighted'))).toBe(false);
      expect(highlightedRows.length).toBeGreaterThan(0);
      expect(
        highlightedRows.every((row) => ['Tue', 'Wed', 'Thu'].includes(row.querySelector('.work-log-holiday-day')?.textContent ?? '')),
      ).toBe(true);
      expect(
        nonHighlightedRows.every((row) => ['Mon', 'Fri', 'Sat', 'Sun'].includes(row.querySelector('.work-log-holiday-day')?.textContent ?? '')),
      ).toBe(true);

      const dayLabels = Array.from(table.querySelectorAll('.work-log-holiday-day'));
      const midweekDays = dayLabels.filter((el) => el.classList.contains('is-midweek')).map((el) => el.textContent);
      const otherDays = dayLabels.filter((el) => !el.classList.contains('is-midweek')).map((el) => el.textContent);
      expect(midweekDays.every((day) => ['Tue', 'Wed', 'Thu'].includes(day ?? ''))).toBe(true);
      expect(otherDays.every((day) => ['Mon', 'Fri', 'Sat', 'Sun'].includes(day ?? ''))).toBe(true);
      expect(midweekDays.length).toBeGreaterThan(0);

      // Filter by meeting reschedule days
      fireEvent.click(within(section).getByRole('button', { name: /Reschedule meeting/ }));
      expect(within(table).getAllByRole('row')).toHaveLength(4); // 1 header + 3 meeting reschedule rows
      expect(within(table).getByText('Nuzul Al-Quran')).toBeInTheDocument();

      // Return to All and search
      fireEvent.click(within(section).getByRole('button', { name: /^All/ }));
      fireEvent.change(within(section).getByLabelText('Search company holidays'), { target: { value: 'Agong' } });
      expect(within(table).getAllByRole('row')).toHaveLength(2);
      fireEvent.click(within(section).getByRole('button', { name: 'Clear holiday search' }));

      // Add a new holiday (Christmas Day)
      fireEvent.click(within(section).getByRole('button', { name: 'Add holiday' }));
      fireEvent.change(within(section).getByLabelText('Malaysia date'), { target: { value: '2027-12-25' } });
      fireEvent.change(within(section).getByLabelText('Public holiday'), { target: { value: 'Christmas Day' } });
      fireEvent.change(within(section).getByLabelText(/Remarks/), { target: { value: 'Mandatory / weekend' } });

      // US Eastern dates should auto-suggest from Malaysia date
      expect(within(section).getByLabelText(/US Eastern dates/)).toHaveValue('Fri 24 Dec - Sat 25 Dec');

      const form = within(section).getByLabelText('Malaysia date').closest('form');
      expect(form).not.toBeNull();
      fireEvent.submit(form!);

      expect(await within(section).findByText(/Added Christmas Day/)).toBeInTheDocument();
      expect(within(table).getAllByRole('row')).toHaveLength(27);
      expect(within(table).getByText('Christmas Day')).toBeInTheDocument();

      // Edit the newly added holiday via the ... actions menu
      fireEvent.click(within(table).getByRole('button', { name: 'Actions for Christmas Day on 25 Dec 2027' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Edit holiday' }));
      fireEvent.change(within(section).getByLabelText(/Remarks/), { target: { value: 'Replacement' } });
      fireEvent.click(within(section).getByRole('button', { name: 'Save holiday' }));
      expect(await within(section).findByText(/Updated Christmas Day/)).toBeInTheDocument();

      // Delete the holiday via the ... actions menu
      fireEvent.click(within(table).getByRole('button', { name: 'Actions for Christmas Day on 25 Dec 2027' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete holiday' }));
      expect(await within(section).findByText(/Removed Christmas Day/)).toBeInTheDocument();
      expect(within(table).queryByText('Christmas Day')).not.toBeInTheDocument();
      expect(within(table).getAllByRole('row')).toHaveLength(26);

      // Delete one default holiday and restore default list
      fireEvent.click(within(table).getByRole('button', { name: 'Actions for Deepavali on 28 Oct 2027' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete holiday' }));
      expect(await within(section).findByText(/Removed Deepavali/)).toBeInTheDocument();
      expect(within(table).queryByText('Deepavali')).not.toBeInTheDocument();

      fireEvent.click(within(section).getByRole('button', { name: 'Restore 2027 list' }));
      expect(await within(section).findByText(/Restored the default 2027 company holiday list/)).toBeInTheDocument();
      expect(within(table).getByText('Deepavali')).toBeInTheDocument();
      expect(within(table).getAllByRole('row')).toHaveLength(26);
    } finally {
      confirmSpy.mockRestore();
    }
  });
});
