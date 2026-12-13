import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FinancePage } from '@/src/views/FinancePage';
import {
  formatSalaryMonth,
  getCurrentSalaryMonth,
  normalizeSalaryState,
  QUICK_ADD_SALARY_AMOUNT,
  SALARY_STORAGE_KEY,
  summarizeSalaryRecords,
} from '@/src/state/salary';
import { calculateMalaysiaStatutory } from '@/src/utils/malaysiaTax';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('salary state helpers', () => {
  it('normalizes valid records and drops invalid or duplicate entries', () => {
    const normalized = normalizeSalaryState({
      records: [
        { id: 'r1', month: '2026-10', amount: 5100, note: '  October pay  ', recordedAt: '2026-10-28T08:00:00.000Z' },
        { id: 'r1', month: '2026-11', amount: 5100, note: 'Duplicate id' },
        { id: 'r2', month: 'invalid-month', amount: 5100, note: '' },
        { id: 'r3', month: '2026-11', amount: -200, note: 'Negative clamped' },
        { id: 'r4', month: '2026-11', amount: Number.NaN, note: 'NaN dropped' },
      ],
    });

    expect(normalized.records).toHaveLength(2);
    expect(normalized.records[0]).toEqual({
      id: 'r1',
      month: '2026-10',
      amount: 5100,
      note: 'October pay',
      recordedAt: '2026-10-28T08:00:00.000Z',
    });
    expect(normalized.records[1].id).toBe('r3');
    expect(normalized.records[1].amount).toBe(0);
  });

  it('summarizes monthly salary and total accumulated income accurately', () => {
    const summary = summarizeSalaryRecords(
      [
        { id: '1', month: '2026-09', amount: 5100, note: '', recordedAt: '2026-09-28T00:00:00.000Z' },
        { id: '2', month: '2026-10', amount: 5100, note: '', recordedAt: '2026-10-28T00:00:00.000Z' },
        { id: '3', month: '2026-10', amount: 500, note: 'Allowance', recordedAt: '2026-10-29T00:00:00.000Z' },
      ],
      '2026-11',
    );

    expect(summary.totalAccumulated).toBe(10700);
    expect(summary.latestMonth).toBe('2026-10');
    expect(summary.monthlySalaryAmount).toBe(5600);
    expect(summary.latestMonthCount).toBe(2);
    expect(summary.distinctMonthsCount).toBe(2);
    expect(formatSalaryMonth('2026-10')).toBe('Oct 2026');
  });
});

describe('Finance Salary section', () => {
  it('renders Salary tab under Finance and directly adds RM5,100 on click without mutating other finance data', async () => {
    render(<FinancePage routeTab="salary" />);

    expect(screen.getByRole('tab', { name: 'Salary', selected: true })).toBeInTheDocument();

    const monthlyCard = screen.getByRole('heading', { name: 'Monthly salary' }).closest('section')!;
    const totalCard = screen.getByRole('heading', { name: 'Total accumulated income' }).closest('section')!;
    const pcbCard = screen.getByRole('heading', { name: 'Total PCB paid' }).closest('section')!;
    expect(within(monthlyCard).getByText('RM0.00')).toBeInTheDocument();
    expect(within(totalCard).getByText('RM0.00')).toBeInTheDocument();
    expect(within(pcbCard).getByText('RM0.00')).toBeInTheDocument();

    const quickAddButton = screen.getByRole('button', { name: /Add RM5,100/i });
    fireEvent.click(quickAddButton);

    const expectedSingleMonthPcb = calculateMalaysiaStatutory({ grossMonthly: 5100 }).estimatedMonthlyPcb;
    await waitFor(() => {
      expect(within(monthlyCard).getByText('RM5,100.00')).toBeInTheDocument();
      expect(within(totalCard).getByText('RM5,100.00')).toBeInTheDocument();
      expect(within(pcbCard).getByText(`RM${expectedSingleMonthPcb.toFixed(2)}`)).toBeInTheDocument();
    });

    // Clicking again adds another 5100 and accumulates total
    fireEvent.click(quickAddButton);
    await waitFor(() => {
      expect(within(monthlyCard).getByText('RM10,200.00')).toBeInTheDocument();
      expect(within(totalCard).getByText('RM10,200.00')).toBeInTheDocument();
    });

    // Stored in its own standalone key; lifecalc.finance was not written
    const saved = JSON.parse(localStorage.getItem(SALARY_STORAGE_KEY) ?? '{}') as { records?: Array<{ amount: number }> };
    expect(saved.records).toHaveLength(2);
    expect(saved.records?.every(entry => entry.amount === QUICK_ADD_SALARY_AMOUNT)).toBe(true);
    expect(localStorage.getItem('lifecalc.finance')).toBeNull();

    // Undo removes the most recently added 5100 record
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(within(totalCard).getByText('RM5,100.00')).toBeInTheDocument();
    });
  });

  it('supports adding a custom entry, editing, and deleting a salary record', async () => {
    render(<FinancePage routeTab="salary" />);

    fireEvent.click(screen.getByRole('button', { name: 'Add custom entry' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Month'), { target: { value: '2026-08' } });
    fireEvent.change(within(dialog).getByLabelText('Salary amount'), { target: { value: '4800' } });
    fireEvent.change(within(dialog).getByLabelText('Note (optional)'), { target: { value: 'August pay' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add record' }));

    const totalCard = screen.getByRole('heading', { name: 'Total accumulated income' }).closest('section')!;
    await waitFor(() => {
      expect(within(totalCard).getByText('RM4,800.00')).toBeInTheDocument();
      expect(screen.getByText('Aug 2026')).toBeInTheDocument();
    });

    // Edit the record
    fireEvent.click(screen.getByRole('button', { name: 'Edit Aug 2026 salary record' }));
    const editDialog = screen.getByRole('dialog');
    fireEvent.change(within(editDialog).getByLabelText('Salary amount'), { target: { value: '5100' } });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(within(totalCard).getByText('RM5,100.00')).toBeInTheDocument();
    });

    // Delete the record
    fireEvent.click(screen.getByRole('button', { name: 'Delete Aug 2026 salary record' }));
    await waitFor(() => {
      expect(within(totalCard).getByText('RM0.00')).toBeInTheDocument();
    });
  });

  it('tracks custom monthly PCB paid and accumulates PCB across distinct months', async () => {
    const currentMonth = getCurrentSalaryMonth();
    const priorMonth = currentMonth.endsWith('-01') ? '2025-12' : `${currentMonth.slice(0, 5)}${String(Number(currentMonth.slice(5, 7)) - 1).padStart(2, '0')}`;
    render(<FinancePage routeTab="salary" />);

    const pcbCard = screen.getByRole('heading', { name: 'Total PCB paid' }).closest('section')!;

    fireEvent.click(screen.getByRole('button', { name: 'Add custom entry' }));
    const dialog1 = screen.getByRole('dialog');
    fireEvent.change(within(dialog1).getByLabelText('Month'), { target: { value: priorMonth } });
    fireEvent.change(within(dialog1).getByLabelText('Salary amount'), { target: { value: '5100' } });
    fireEvent.change(within(dialog1).getByLabelText('Monthly PCB paid (optional)'), { target: { value: '125' } });
    fireEvent.click(within(dialog1).getByRole('button', { name: 'Add record' }));

    await waitFor(() => {
      expect(within(pcbCard).getByText('RM125.00')).toBeInTheDocument();
    });

    // Adding another month with RM5,100 auto-estimates PCB and sums into Total PCB paid
    fireEvent.click(screen.getByRole('button', { name: /Add RM5,100/i }));
    const est5100Pcb = calculateMalaysiaStatutory({ grossMonthly: 5100 }).estimatedMonthlyPcb;
    const expectedTotal = `RM${(125 + est5100Pcb).toFixed(2)}`;
    await waitFor(() => {
      expect(within(pcbCard).getByText(expectedTotal)).toBeInTheDocument();
    });
  });
});
