import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TravelMoneyInput } from '@/src/components/travel/TravelMoneyInput';
import { TripBudgetCard } from '@/src/components/travel/TripBudgetCard';
import { DEFAULT_TRAVEL_STATE } from '@/src/state/defaults';
import { calculateTripBudget } from '@/src/utils/travelCalculator';

afterEach(cleanup);

it('formats money without rounding the stored value and restores precision on focus', () => {
  const changed = vi.fn();
  render(<TravelMoneyInput id="money" label="Amount" value={12345.6789} currency="MYR" hint="Per trip" onChange={changed} />);
  const input = screen.getByLabelText('Amount');
  expect(input).toHaveValue('12,345.68');
  fireEvent.focus(input);
  expect(input).toHaveValue('12345.6789');
  fireEvent.blur(input);
  expect(input).toHaveValue('12,345.68');
  expect(changed).not.toHaveBeenCalled();
});

it('accepts pasted grouped amounts, preserves intermediate edits and rejects invalid amounts', () => {
  const changed = vi.fn();
  render(<TravelMoneyInput id="money" label="Amount" value={50} currency="MYR" hint="Per trip" onChange={changed} />);
  const input = screen.getByLabelText('Amount');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: '1,234.5678' } });
  expect(changed).toHaveBeenLastCalledWith(1234.5678);
  fireEvent.change(input, { target: { value: '1234.' } });
  expect(input).toHaveValue('1234.');
  changed.mockClear();
  fireEvent.change(input, { target: { value: '-2' } });
  expect(input).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(input, { target: { value: '' } });
  expect(changed).not.toHaveBeenCalled();
  fireEvent.blur(input);
  expect(input).toHaveValue('50.00');
});

it('keeps MYR trip cost and transport equivalent when changing entry or destination currency', () => {
  function Planner() {
    const [budget, setBudget] = useState(DEFAULT_TRAVEL_STATE.budget);
    const calculation = calculateTripBudget(budget);
    return <><output data-testid="total">{calculation.totalTripCostMyr}</output>
      <TripBudgetCard budget={budget} calculation={calculation} onChange={setBudget} /></>;
  }
  render(<Planner />);
  fireEvent.click(screen.getByText(/Currency settings/, { selector: 'summary > span' }));
  const before = screen.getByTestId('total').textContent;
  fireEvent.click(screen.getByRole('button', { name: 'Ringgit (RM)' }));
  expect(screen.getByTestId('total')).toHaveTextContent(before!);
  expect(screen.getByLabelText('Hotel / Accommodation (per night)')).toHaveValue('496.00');
  expect(screen.getByLabelText('Flights & long-distance transit')).toHaveValue('3,200.00');
  fireEvent.change(screen.getByLabelText('Expense currency'), { target: { value: 'MYR' } });
  expect(screen.getByTestId('total')).toHaveTextContent(before!);
  expect(screen.queryByRole('group', { name: 'Currency entry mode' })).not.toBeInTheDocument();
});
