import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TravelMoneyInput } from '@/src/components/travel/TravelMoneyInput';
import { TripAirportCard } from '@/src/components/travel/TripAirportCard';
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

  // Trip details and Currency settings both open as popout dialogs.
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Trip details/i }));
  expect(screen.getByRole('dialog', { name: 'Trip details' })).toBeInTheDocument();
  expect(screen.getByLabelText('Destination')).toHaveValue('Tokyo, Japan');
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Currency settings/i }));
  expect(screen.getByRole('dialog', { name: 'Currency settings' })).toBeInTheDocument();
  const before = screen.getByTestId('total').textContent;
  fireEvent.click(screen.getByRole('button', { name: 'Ringgit (RM)' }));
  expect(screen.getByTestId('total')).toHaveTextContent(before!);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));

  fireEvent.click(screen.getByRole('button', { name: /Flights & accommodation/i }));
  expect(screen.getByLabelText('Hotel / Accommodation (per night)')).toHaveValue('496.00');
  expect(screen.getByLabelText('Flights & long-distance transit')).toHaveValue('3,200.00');
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));

  fireEvent.click(screen.getByRole('button', { name: /Currency settings/i }));
  fireEvent.change(screen.getByLabelText('Expense currency'), { target: { value: 'MYR' } });
  expect(screen.getByTestId('total')).toHaveTextContent(before!);
  expect(screen.queryByRole('group', { name: 'Currency entry mode' })).not.toBeInTheDocument();
});

it('opens Your flight route as a popout dialog and keeps summary copy grouped beside the action button', () => {
  function RouteCard() {
    const [itinerary, setItinerary] = useState(DEFAULT_TRAVEL_STATE.itinerary);
    return <TripAirportCard itinerary={itinerary} onChange={setItinerary} />;
  }
  const { container } = render(<RouteCard />);

  const summary = container.querySelector('.budget-flight-summary');
  expect(summary?.querySelector('.budget-flight-copy .travel-itinerary-note')).toHaveTextContent('Route details do not change your budget.');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Add route' }));
  expect(screen.getByRole('dialog', { name: 'Your flight route' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Departure airport'), { target: { value: 'KUL' } });
  fireEvent.change(screen.getByLabelText('Arrival airport'), { target: { value: 'NRT' } });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit route' })).toBeInTheDocument();
  expect(container.querySelector('.budget-flight-title')).toHaveTextContent('KUL → Tokyo');
});
