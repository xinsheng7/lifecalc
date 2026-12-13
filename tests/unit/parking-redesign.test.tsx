import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ParkingSamanPage } from '@/src/views/ParkingSamanPage';
import { ParkingAnalysisCard } from '@/src/components/parking/ParkingAnalysisCard';
import { normalizeParkingState } from '@/src/state/parking';
import type { ParkingSamanRecord } from '@/src/types/parking';
import { calculateSamanAnalysis, calculateWinRateAnalysis, countTrackedWorkDays, getRecordTimePeriod } from '@/src/utils/samanCalculator';
import { DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE } from '@/src/state/defaults';
import { createLifeCalcBackup, parseLifeCalcBackup } from '@/src/utils/backup';

const makeRecord = (id = 'first', date = new Date(2026, 7, 27, 20, 29), extra: Partial<ParkingSamanRecord> = {}): ParkingSamanRecord => ({
  id, occurredAt: date.toISOString(), createdAt: new Date(2026, 7, 28, 9).toISOString(), amount: 10, note: 'Bangsar', ...extra,
});
const store = (records: ParkingSamanRecord[]) => localStorage.setItem('lifecalc.parkingSaman', JSON.stringify({ records }));
const savedRecords = (): ParkingSamanRecord[] => JSON.parse(localStorage.getItem('lifecalc.parkingSaman') ?? '{}').records;
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('parking data accuracy', () => {
  it.each([[0, 'overnight'], [5, 'overnight'], [6, 'morning'], [11, 'morning'], [12, 'midday'], [13, 'midday'], [14, 'afternoon'], [17, 'afternoon'], [18, 'evening'], [20, 'evening'], [23, 'evening']] as const)('classifies confirmed hour %s as %s', (hour, period) => {
    const record = makeRecord('known', new Date(2026, 7, 27, hour, 29), { incidentTimeStatus: 'known' });
    expect(getRecordTimePeriod(record)).toBe(period);
    const analysis = calculateSamanAnalysis([record]);
    expect(analysis.timeOfDayStats.find(stat => stat.period === period)?.count).toBe(1);
    expect(analysis.timeOfDayStats.reduce((sum, stat) => sum + stat.count, 0)).toBe(1);
  });
  it.each([undefined, 'captured', 'unknown', 'unverified'] as const)('never infers incident time from provenance %s', incidentTimeStatus => {
    const record = makeRecord('legacy', undefined, { incidentTimeStatus });
    const analysis = calculateSamanAnalysis([record]);
    expect(getRecordTimePeriod(record)).toBe('unknown');
    expect(analysis.peakTimePeriod).toBeNull();
    expect(analysis.timeOfDayStats.find(stat => stat.period === 'unknown')?.count).toBe(1);
    expect(normalizeParkingState({ records: [record] }).records[0].occurredAt).toBe(record.occurredAt);
  });
  it('keeps ticket-share and attendance denominators separate and uses distinct ticket dates', () => {
    const records = [makeRecord('1', new Date(2026, 9, 1, 8)), makeRecord('2', new Date(2026, 9, 1, 20)), makeRecord('3', new Date(2026, 9, 6, 10))];
    const analysis = calculateSamanAnalysis(records, new Date(2026, 9, 8, 23));
    expect(analysis.dayOfWeekStats.find(day => day.dayIndex === 4)?.percentage).toBeCloseTo(200 / 3);
    const thursday = analysis.winRateAnalysis.dayOdds.find(day => day.dayIndex === 4)!;
    expect(thursday).toMatchObject({ totalDays: 2, samanCount: 2, ticketDays: 1, cleanCount: 1, winRate: 50 });
    expect(analysis.winRateAnalysis).toMatchObject({ totalOfficeDays: 4, samanOfficeDays: 2, cleanOfficeDays: 2, overallWinRate: 50 });
    expect(analysis.winRateAnalysis.legalParkingTotal).toBeCloseTo(33.6);
    expect(analysis.winRateAnalysis.netSavings).toBeCloseTo(3.6);
  });
  it('does not invent an office day when no selected day occurs', () => {
    const record = makeRecord('off', new Date(2026, 9, 3, 10));
    const analysis = calculateSamanAnalysis([record], new Date(2026, 9, 3, 20), []);
    expect(countTrackedWorkDays(record.occurredAt, record.occurredAt, [])).toBe(0);
    expect(analysis.averagePerWorkDay).toBe(0);
    expect(analysis.winRateAnalysis.totalOfficeDays).toBe(0);
    expect(analysis.winRateAnalysis.netSavings).toBe(-10);
  });
  it('keeps future-dated and invalid records out of elapsed office-day counts', () => {
    const now = new Date(2026, 9, 1, 12);
    const future = makeRecord('future', new Date(2026, 9, 8, 12));
    expect(calculateWinRateAnalysis([future], [2,3,4], 8.4, now).totalOfficeDays).toBe(0);
    expect(calculateWinRateAnalysis([{ ...future, occurredAt: 'invalid' }], [2,3,4], 8.4, now).totalOfficeDays).toBe(0);
  });
  it('round-trips historical timestamps and optional provenance through backup without changing the schema', () => {
    const state = normalizeParkingState({ records: [makeRecord(), makeRecord('known', undefined, { incidentTimeStatus: 'known' })], workDays: [2,3,4], benchmarkDailyRate: 8.4 });
    const backup = createLifeCalcBackup(DEFAULT_COMMUTE_STATE, DEFAULT_FINANCE_STATE, undefined, undefined, undefined, undefined, undefined, undefined, state);
    expect(parseLifeCalcBackup(JSON.parse(JSON.stringify(backup))).parkingSaman).toEqual(state);
    expect(state.records[0]).not.toHaveProperty('incidentTimeStatus');
    const invalid = { ...backup, 'lifecalc.parkingSaman': { ...state, records: [{ ...state.records[0], incidentTimeStatus: 'invented' }] } };
    expect(() => parseLifeCalcBackup(invalid)).toThrow('parking saman');
  });
});

describe('parking record interactions', () => {
  it('captures RM10 at click time, rejects rapid duplicates, and safely undoes capture', async () => {
    render(<ParkingSamanPage />);
    const before = Date.now();
    const capture = screen.getByRole('button', { name: /Add now/ });
    fireEvent.click(capture); fireEvent.click(capture);
    expect(savedRecords()).toHaveLength(1);
    expect(Date.parse(savedRecords()[0].occurredAt)).toBeGreaterThanOrEqual(before);
    expect(savedRecords()[0]).toMatchObject({ amount: 10, incidentTimeStatus: 'captured', note: '' });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('RM10.00 recorded'));
    fireEvent.click(screen.getByRole('button', { name: 'Undo capture' }));
    await waitFor(() => expect(savedRecords()).toHaveLength(0));
    expect(screen.getByRole('status')).toHaveTextContent('Quick capture undone');
  });
  it('adds, edits and confirms a record; deletion requires confirmation', async () => {
    render(<ParkingSamanPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Add manually' }));
    expect(screen.getByRole('dialog', { name: 'Manual entry' })).toBeInTheDocument();
    expect(document.querySelector('.parking-editor-card')).toBeNull();
    expect(screen.getByLabelText('Amount (RM)')).toHaveValue(10);
    fireEvent.change(screen.getByLabelText('Incident date and time'), { target: { value: '2026-08-30T20:29' } });
    fireEvent.change(screen.getByLabelText(/Location or note/), { target: { value: 'City centre' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Manual record added'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(savedRecords()[0].incidentTimeStatus).toBe('known');
    const addedAt = savedRecords()[0].createdAt;
    fireEvent.click(screen.getByLabelText(/^Actions for record on /));
    fireEvent.click(screen.getByRole('button', { name: 'Edit record' }));
    expect(screen.getByRole('dialog', { name: 'Edit record' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Amount (RM)'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(savedRecords()[0].amount).toBe(50));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(savedRecords()[0].createdAt).toBe(addedAt);
    fireEvent.click(screen.getByLabelText(/^Actions for record on /));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete record' }));
    expect(savedRecords()).toHaveLength(1);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByLabelText(/^Actions for record on /));
    fireEvent.click(screen.getByRole('button', { name: 'Delete record' }));
    await waitFor(() => expect(savedRecords()).toHaveLength(0));
  });
  it('preserves legacy timestamps, precision and notes when editing only the amount', async () => {
    const record = makeRecord('legacy', undefined, { occurredAt: '2026-08-27T20:29:23.123+08:00' });
    store([record]); render(<ParkingSamanPage />);
    expect(screen.getByText(/unverified/, { selector: 'time' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/^Actions for record on /));
    fireEvent.click(screen.getByRole('button', { name: 'Edit record' }));
    fireEvent.change(screen.getByLabelText('Amount (RM)'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(savedRecords()[0]).toEqual({ ...record, amount: 30 }));
  });
  it('closes an open record action menu when clicking outside or opening another row menu', () => {
    store([
      makeRecord('first', new Date(2026, 8, 10, 15, 40)),
      makeRecord('second', new Date(2026, 8, 8, 9, 23)),
    ]);
    render(<ParkingSamanPage />);
    const summaries = screen.getAllByLabelText(/^Actions for record on /);
    fireEvent.click(summaries[0]);
    const firstMenu = summaries[0].closest('details')!;
    const secondMenu = summaries[1].closest('details')!;
    expect(firstMenu).toHaveAttribute('open');
    expect(secondMenu).not.toHaveAttribute('open');

    // Opening another row's menu closes the previously open one.
    fireEvent.click(summaries[1]);
    expect(secondMenu).toHaveAttribute('open');
    expect(firstMenu).not.toHaveAttribute('open');

    // Clicking outside closes the open popover.
    fireEvent.pointerDown(screen.getByRole('heading', { name: 'Your records' }));
    expect(secondMenu).not.toHaveAttribute('open');
  });
  it('keeps all 17 historical records untouched when loading and adding a new record', async () => {
    const records = Array.from({ length: 17 }, (_, i) => makeRecord(`legacy-${i}`, new Date(2026, 8, i + 1, 20, 29)));
    store(records); render(<ParkingSamanPage />);
    expect(savedRecords()).toEqual(records);
    fireEvent.click(screen.getByRole('button', { name: /Add now/ }));
    await waitFor(() => expect(savedRecords()).toHaveLength(18));
    expect(savedRecords().slice(1)).toEqual(records);
  });
  it('searches notes, filters dates and sorts records, then clears combined filters', () => {
    store([makeRecord('old', new Date(2026, 7, 1, 10), { note: 'SS15' }), makeRecord('new', new Date(2026, 7, 27, 10))]);
    render(<ParkingSamanPage />);
    fireEvent.change(screen.getByLabelText('Sort by date'), { target: { value: 'oldest' } });
    expect(document.querySelector('.parking-record')?.textContent).toContain('SS15');
    fireEvent.change(screen.getByLabelText('Search locations or notes'), { target: { value: 'bang' } });
    expect(document.querySelectorAll('.parking-record')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2026-08-02' } });
    expect(screen.getByText('No matching records')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(document.querySelectorAll('.parking-record')).toHaveLength(2);
  });
  it('uses the same Unknown time classification in charts and History filters', () => {
    store([makeRecord(), makeRecord('confirmed', new Date(2026, 7, 28, 20, 29), { incidentTimeStatus: 'known', note: 'Known evening' })]);
    render(<ParkingSamanPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Analysis' }));
    fireEvent.click(screen.getByTitle(/Unknown time: 1 of 2/));
    expect(screen.getByRole('tab', { name: 'Records' })).toHaveFocus();
    expect(document.querySelectorAll('.parking-record')).toHaveLength(1);
    expect(document.querySelector('.parking-record')).toHaveTextContent('Bangsar');
  });
  it('supports keyboard tabs without losing the manual-entry draft', () => {
    render(<ParkingSamanPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Add manually' }));
    fireEvent.change(screen.getByLabelText(/Location or note/), { target: { value: 'Draft location' } });
    const records = screen.getByRole('tab', { name: 'Records' }); records.focus();
    fireEvent.keyDown(records, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Analysis' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Analysis' }), { key: 'ArrowLeft' });
    expect(screen.getByLabelText(/Location or note/)).toHaveValue('Draft location');
  });
  it('shows total amount and working-day divided average (Tue, Wed, Thu) from the first saman through today in Analysis', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 10, 12, 0));
    store([
      makeRecord('first', new Date(2026, 8, 1, 10, 0), { amount: 20 }),
      makeRecord('second', new Date(2026, 8, 5, 10, 0), { amount: 40 }),
    ]);
    render(<ParkingSamanPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Analysis' }));
    const summary = screen.getByLabelText('Analysis summary');
    // 1 Sept (Tue) through 10 Sept (Thu) inclusive has 6 Tue/Wed/Thu working days; total RM60.00 -> RM10.00 / day
    expect(summary).toHaveTextContent('Total recorded finesRM60.00');
    expect(summary).toHaveTextContent('Average / working dayRM10.00 / day');
    expect(summary).toHaveTextContent('RM60.00 ÷ 6 working days (Tue, Wed, Thu)');
  });
  it('advances the inclusive period and zero-ticket months without writing historical data', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 30, 23, 59));
    store([makeRecord('one', new Date(2026, 8, 28, 10))]);
    const initial = localStorage.getItem('lifecalc.parkingSaman');
    render(<ParkingSamanPage />); fireEvent.click(screen.getByRole('tab', { name: 'Analysis' }));
    expect(screen.getByText(/3 calendar days/)).toBeVisible();
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText(/4 calendar days/)).toBeVisible();
    expect(screen.getByTitle(/Oct 2026.*0 tickets/)).toHaveTextContent('So far');
    vi.setSystemTime(new Date(2026, 9, 5, 10)); fireEvent(window, new Event('focus'));
    expect(screen.getByText(/8 calendar days/)).toBeVisible();
    vi.setSystemTime(new Date(2026, 9, 6, 10)); fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByText(/9 calendar days/)).toBeVisible();
    expect(localStorage.getItem('lifecalc.parkingSaman')).toBe(initial);
  });
  it('shows estimate terminology, denominator explanations and working weekday callbacks', () => {
    const onSelectFilter = vi.fn(); const onToggleWorkDay = vi.fn();
    render(<ParkingAnalysisCard analysis={calculateSamanAnalysis([makeRecord()], new Date(2026, 8, 1))} now={new Date(2026, 8, 1)} activeFilter={null} onSelectFilter={onSelectFilter} onToggleWorkDay={onToggleWorkDay} />);
    expect(screen.getByText('Estimated ticket-free rate')).toBeVisible();
    expect(screen.queryByText(/Win Rate|Patrol hours|Peak risk/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle(/Thursday: 1 of 1/));
    expect(onSelectFilter).toHaveBeenCalledWith({ type: 'day', value: 4, label: 'Thursday' });
    fireEvent.click(screen.getByRole('button', { name: 'Mon', exact: true }));
    expect(onToggleWorkDay).toHaveBeenCalledWith(1);
  });
});
