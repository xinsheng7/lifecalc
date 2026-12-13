import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmergencyRunwayCard } from '@/src/components/finance/EmergencyRunwayCard';
import { WorkScenarioDialog } from '@/src/components/finance/WorkScenarioDialog';
import { calculateEmergencyRunway } from '@/src/utils/runwayCalculator';
import type { RunwaySettings } from '@/src/types/finance';
import type { WorkScenarioSettings } from '@/src/utils/workScenario';

afterEach(() => {
  cleanup();
});

describe('EmergencyRunwayCard survival & buffer estimator', () => {
  const baseRunway: RunwaySettings = {
    monthlyBaseExpenses: 900,
    monthlyHouseholdContribution: 300,
    monthlyInvestment: 0,
    includeSubscriptions: true,
    targetRunwayMonths: 6,
  };

  it('opens the separate Survival & buffer estimator drawer when clicking the hero banner and saves custom buffer + daily expense', async () => {
    const onChange = vi.fn().mockResolvedValue(true);
    const onIncomeChange = vi.fn().mockResolvedValue(true);
    const calculation = calculateEmergencyRunway(30000, baseRunway, 100, 0);

    render(
      <EmergencyRunwayCard
        runway={baseRunway}
        calculation={calculation}
        monthlySubscriptions={100}
        liquidCash={30000}
        fixedDepositCash={15000}
        monthlyIncome={5000}
        onIncomeChange={onIncomeChange}
        onChange={onChange}
      />,
    );

    // Edit budget drawer is separate and closed initially.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Clicking the hero banner card opens the Survival & buffer estimator drawer.
    fireEvent.click(screen.getByRole('button', { name: /Adjust buffer period and job-loss daily expenses/i }));
    const dialog = screen.getByRole('dialog', { name: 'Survival & buffer estimator' });
    expect(dialog).toBeInTheDocument();

    const customBufferInput = within(dialog).getByLabelText('Custom buffer period');
    fireEvent.change(customBufferInput, { target: { value: '18' } });
    expect(within(dialog).getByText(/Target \(18 months\)/)).toBeVisible();

    const dailyInput = within(dialog).getByLabelText('Job-loss daily living expense');
    fireEvent.change(dailyInput, { target: { value: '40' } });

    // Live preview updates immediately: 40*30 + 300 household + 100 subs = 1600/mo -> 30000/1600 = 18.8 months
    expect(within(dialog).getByText('18.8')).toBeVisible();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save estimate' }));

    expect(onIncomeChange).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      targetRunwayMonths: 18,
      useSurvivalMode: true,
      survivalDailyExpense: 40,
      monthlyBaseExpenses: 900,
    }));
  });

  it('accepts exact non-rounded currency values in Edit budget without stepMismatch', async () => {
    const onChange = vi.fn().mockResolvedValue(true);
    const onIncomeChange = vi.fn().mockResolvedValue(true);
    const calculation = calculateEmergencyRunway(30000, baseRunway, 100, 0);

    render(
      <EmergencyRunwayCard
        runway={baseRunway}
        calculation={calculation}
        monthlySubscriptions={100}
        liquidCash={30000}
        fixedDepositCash={15000}
        monthlyIncome={5000}
        onIncomeChange={onIncomeChange}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit budget', exact: true }));
    const dialog = screen.getByRole('dialog', { name: 'Edit budget' });
    const form = within(dialog).getByRole('form', { name: 'Edit budget' }) as HTMLFormElement;
    const incomeInput = within(dialog).getByLabelText('Monthly take-home income') as HTMLInputElement;
    const expensesInput = within(dialog).getByLabelText('Base Monthly Living Expenses') as HTMLInputElement;

    fireEvent.change(incomeInput, { target: { value: '4380' } });
    fireEvent.change(expensesInput, { target: { value: '1234.56' } });

    expect(incomeInput.checkValidity()).toBe(true);
    expect(expensesInput.checkValidity()).toBe(true);
    expect(form.checkValidity()).toBe(true);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save budget' }));

    await waitFor(() => {
      expect(onIncomeChange).toHaveBeenCalledWith(4380);
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
        monthlyBaseExpenses: 1234.56,
      }));
    });
  });

  it('accepts decimal daily living expenses in Survival & buffer estimator without stepMismatch', async () => {
    const onChange = vi.fn().mockResolvedValue(true);
    const onIncomeChange = vi.fn().mockResolvedValue(true);
    const calculation = calculateEmergencyRunway(30000, baseRunway, 100, 0);

    render(
      <EmergencyRunwayCard
        runway={baseRunway}
        calculation={calculation}
        monthlySubscriptions={100}
        liquidCash={30000}
        fixedDepositCash={15000}
        monthlyIncome={5000}
        onIncomeChange={onIncomeChange}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Adjust buffer period and job-loss daily expenses/i }));
    const dialog = screen.getByRole('dialog', { name: 'Survival & buffer estimator' });
    const form = within(dialog).getByRole('form', { name: 'Survival & buffer estimator' }) as HTMLFormElement;
    const dailyInput = within(dialog).getByLabelText('Job-loss daily living expense') as HTMLInputElement;

    fireEvent.change(dailyInput, { target: { value: '33.33' } });

    expect(dailyInput.checkValidity()).toBe(true);
    expect(form.checkValidity()).toBe(true);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save estimate' }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
        survivalDailyExpense: 33.33,
      }));
    });
  });

  it('accepts exact currency and percentage values in WorkScenarioDialog without stepMismatch', () => {
    const initial: WorkScenarioSettings = {
      employment: 'employed',
      monthlySalary: 4380,
      annualRaisePercent: 2.25,
      bonusMonths: 1.25,
      bonusMonth: 12,
      monthlyBaseExpenses: 1234.56,
      monthlyHouseholdContribution: 300,
      monthlyInvestment: 250.5,
      includeSubscriptions: true,
      changes: [{ id: 'c1', kind: 'salary', month: '2026-12', value: 4580 }],
    };
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      <WorkScenarioDialog
        initial={initial}
        defaults={initial}
        followsSaved={false}
        firstMonth="2026-11"
        lastMonth="2036-10"
        onApply={onApply}
        onClose={onClose}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Work scenario settings' });
    const form = within(dialog).getByRole('form', { name: 'Work scenario settings' }) as HTMLFormElement;

    expect((within(dialog).getByLabelText('Monthly take-home salary') as HTMLInputElement).checkValidity()).toBe(true);
    expect((within(dialog).getByLabelText('Annual salary adjustment') as HTMLInputElement).checkValidity()).toBe(true);
    expect((within(dialog).getByLabelText('Annual bonus months') as HTMLInputElement).checkValidity()).toBe(true);
    expect((within(dialog).getByLabelText('Monthly living expenses') as HTMLInputElement).checkValidity()).toBe(true);
    expect((within(dialog).getByLabelText('New monthly salary') as HTMLInputElement).checkValidity()).toBe(true);
    expect(form.checkValidity()).toBe(true);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply scenario' }));

    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({
      monthlySalary: 4380,
      annualRaisePercent: 2.25,
      bonusMonths: 1.25,
      monthlyBaseExpenses: 1234.56,
    }));
  });
});
