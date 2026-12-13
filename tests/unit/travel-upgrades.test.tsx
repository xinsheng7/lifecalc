import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GeneralItineraryPlanner } from '@/src/components/travel/GeneralItineraryPlanner';
import { TripTrackerPanel } from '@/src/components/travel/TripTrackerPanel';
import { DEFAULT_TRAVEL_STATE, DEFAULT_WORK_LOG_STATE } from '@/src/state/defaults';
import type { GeneralItineraryStop, TravelActualExpense, TravelChecklistItem } from '@/src/types/travel';
import { calculateTripBudget } from '@/src/utils/travelCalculator';
import { calculateTripActualComparison, calculateTripLeaveAlignment } from '@/src/utils/travelPlanner';
import { useState } from 'react';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Travel planner upgrade calculations', () => {
  it('computes actual vs estimated category variance accurately', () => {
    const budget = structuredClone(DEFAULT_TRAVEL_STATE.budget);
    budget.inputMode = 'MYR';
    budget.currencyCode = 'MYR';
    budget.durationDays = 4;
    budget.durationNights = 3;
    budget.paxCount = 1;
    budget.expenses = {
      flightsAndTransport: 1000,
      hotelPerNight: 200, // 600
      foodDailyPerPax: 100, // 400
      activities: 200,
      shoppingMisc: 300,
      contingencyPercent: 10, // subtotal 2500, total 2750
    };
    const calc = calculateTripBudget(budget);
    const actuals: TravelActualExpense[] = [
      { id: 'e1', date: '2026-10-01', category: 'transport', title: 'Flights', amount: 1150, currency: 'MYR', amountMyr: 1150 },
      { id: 'e2', date: '2026-10-02', category: 'stay', title: 'Hotel', amount: 500, currency: 'MYR', amountMyr: 500 },
    ];

    const summary = calculateTripActualComparison(calc, actuals);
    expect(summary.totalActualMyr).toBe(1650);
    expect(summary.totalEstimatedMyr).toBe(2750);
    expect(summary.remainingMyr).toBe(1100);
    expect(summary.categories.find(c => c.category === 'transport')?.varianceMyr).toBe(-150);
    expect(summary.categories.find(c => c.category === 'stay')?.varianceMyr).toBe(100);
  });

  it('calculates AL days required skipping weekends and Malaysian public holidays', () => {
    // 2027-01-01 is Friday (New Year's Day public holiday in DEFAULT_WORK_HOLIDAYS_2027)
    // Mon 2027-01-04 to Wed 2027-01-06 are 3 working days; 2027-01-01 (Fri) is PH, Sat/Sun weekend
    const alignment = calculateTripLeaveAlignment({
      startDate: '2027-01-01',
      endDate: '2027-01-06',
      workLog: DEFAULT_WORK_LOG_STATE,
      todayIso: '2026-12-11',
    });

    expect(alignment.hasDates).toBe(true);
    expect(alignment.calendarDays).toBe(6);
    expect(alignment.publicHolidayDays).toBe(1);
    expect(alignment.weekendDays).toBe(2);
    expect(alignment.alDaysRequired).toBe(3);
    expect(alignment.remainingAlAfterTrip).toBe(alignment.remainingAlBeforeTrip - 3);
    expect(alignment.suggestions.length).toBeGreaterThan(0);
  });
});

function TrackerHarness() {
  const [checklist, setChecklist] = useState<TravelChecklistItem[]>([]);
  const [actuals, setActuals] = useState<TravelActualExpense[]>([]);
  const budget = {
    ...DEFAULT_TRAVEL_STATE.budget,
    currencyCode: 'JPY' as const,
    exchangeRateToMyr: 0.03,
  };
  return (
    <TripTrackerPanel
      budget={budget}
      calculation={calculateTripBudget(budget)}
      checklist={checklist}
      actualExpenses={actuals}
      onChangeChecklist={setChecklist}
      onChangeActualExpenses={setActuals}
    />
  );
}

function GeneralItineraryHarness() {
  const [stops, setStops] = useState<GeneralItineraryStop[]>([]);
  const [syncedNights, setSyncedNights] = useState(5);
  return (
    <>
      <output data-testid="synced-nights">{syncedNights}</output>
      <GeneralItineraryPlanner
        destinationName="Taipei, Taiwan"
        budgetNights={syncedNights}
        stops={stops}
        onChange={setStops}
        onSyncBudgetNights={setSyncedNights}
      />
    </>
  );
}

describe('TripTrackerPanel and GeneralItineraryPlanner UI', () => {
  it('loads starter checklist, toggles completion, and logs foreign currency actual expense in MYR', async () => {
    render(<TrackerHarness />);

    fireEvent.click(screen.getByRole('button', { name: '+ International starter list' }));
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThanOrEqual(8);

    fireEvent.click(checkboxes[0]);
    expect(screen.getByText(/1 of \d+ ready/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Log actual spend' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Description'), { target: { value: 'Ramen dinner' } });
    fireEvent.change(within(dialog).getByLabelText('Amount (JPY)'), { target: { value: '2000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add expense' }));

    await waitFor(() => {
      expect(screen.getByText('Ramen dinner')).toBeInTheDocument();
      // 2000 JPY * 0.03 = RM60.00
      expect(screen.getAllByText('RM60.00').length).toBeGreaterThan(0);
    });
  });

  it('adds stops and syncs nights in GeneralItineraryPlanner', async () => {
    render(<GeneralItineraryHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Add stop' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('City, district, or stop name'), { target: { value: 'Taipei Ximending' } });
    fireEvent.change(within(dialog).getByLabelText('Nights staying (0 for day trip)'), { target: { value: '3' } });
    fireEvent.change(within(dialog).getByLabelText('Planned highlights and activities'), { target: { value: 'Night market and Taipei 101' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add stop' }));

    await waitFor(() => {
      expect(screen.getByText('Taipei Ximending')).toBeInTheDocument();
      expect(screen.getByText('Days 1–4')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Sync budget to 3 nights' }));
    expect(screen.getByTestId('synced-nights')).toHaveTextContent('3');
  });
});
