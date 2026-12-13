import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TripCostPieChart } from '@/src/components/travel/TripCostPieChart';
import { TravelTradeOffCard } from '@/src/components/travel/TravelTradeOffCard';
import { TravelRateControl } from '@/src/components/travel/TravelRateControl';
import { DEFAULT_TRAVEL_STATE } from '@/src/state/defaults';
import { clearDailyExchangeRateAttempts, ensureDailyExchangeRate, isExchangeRateDueForDailyUpdate } from '@/src/utils/exchangeRates';
import { getTravelDisplayRate, formatTravelEquivalent } from '@/src/utils/travelDisplayCurrency';
import { getPlannedExpenseBreakdown } from '@/src/utils/travelBudgetBreakdown';
import { calculateTripBudget, calculateTravelTradeOffs } from '@/src/utils/travelCalculator';

afterEach(() => {
  cleanup();
  localStorage.clear();
  clearDailyExchangeRateAttempts();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('does not invent an equivalent from an undated preset and uses an existing dated yen cache for ringgit Japan budgets', () => {
  expect(getTravelDisplayRate(DEFAULT_TRAVEL_STATE.budget)).toBeNull();
  const budget = { ...DEFAULT_TRAVEL_STATE.budget, currencyCode: 'MYR' as const };
  localStorage.setItem('lifecalc.exchangeRate.JPY', JSON.stringify({ currencyCode: 'JPY', rateToMyr: .032,
    rateDate: '2026-10-09', fetchedAt: new Date().toISOString(), source: 'Test reference source' }));
  const rate = getTravelDisplayRate(budget)!;
  expect(rate).toMatchObject({ code: 'JPY', rateToMyr: .032, date: '2026-10-09' });
  expect(formatTravelEquivalent(100, rate)).toBe('≈ ¥3,125.00');
  expect(getTravelDisplayRate({ ...budget, destinationName: 'Penang' })).toBeNull();
});

it('prefers the trip’s recorded rate and date without changing its amounts', () => {
  const budget = { ...DEFAULT_TRAVEL_STATE.budget, exchangeRateToMyr: .0295,
    exchangeRateSource: 'Manual entry', exchangeRateUpdatedAt: '2026-10-10T00:00:00Z' };
  const before = structuredClone(budget);
  expect(getTravelDisplayRate(budget)).toMatchObject({ rateToMyr: .0295, source: 'Manual entry', date: '2026-10-10T00:00:00Z' });
  expect(budget).toEqual(before);
});

it('discloses unrounded daily yield and equations in one shared assumptions section', () => {
  const dailyEarnings = 4.000123456789;
  render(<TravelTradeOffCard tripCostMyr={8192} dailyEarnings={dailyEarnings} hourlyTimeValue={30}
    weightedYield={3.65} monthsUntilTrip={4} onMonthsChange={() => {}}
    tradeOffs={calculateTravelTradeOffs(8192, dailyEarnings, 30, 4, 3.65)} />);
  expect(document.querySelectorAll('article.travel-insight')).toHaveLength(4);
  expect(document.querySelectorAll('details')).toHaveLength(1);
  expect(screen.getByText('≈ 2,048 days')).toBeInTheDocument();
  expect(screen.getByText('≈ 5.6 years')).toBeInTheDocument();
  expect(document.querySelector('.travel-insights-grid input')).toBeNull();
  fireEvent.click(screen.getByText('Assumptions & calculation'));
  expect(document.querySelector('details')).toHaveAttribute('open');
  expect(document.querySelector('details')).toHaveTextContent(String(dailyEarnings));
  expect(document.querySelector('details')).toHaveTextContent('8192 ÷ 4.000123456789');
});


it('uses planned spending as the chart denominator while preserving the buffer and budget total', () => {
  const budget = structuredClone(DEFAULT_TRAVEL_STATE.budget);
  Object.assign(budget, { inputMode: 'MYR', currencyCode: 'MYR', durationDays: 3, durationNights: 2, paxCount: 2 });
  budget.expenses = { flightsAndTransport: 100, hotelPerNight: 50, foodDailyPerPax: 25, activities: 25, shoppingMisc: 25, contingencyPercent: 10 };
  const calculation = calculateTripBudget(budget);
  const before = structuredClone(calculation);
  const breakdown = getPlannedExpenseBreakdown(calculation);
  expect(calculation.subtotalCostMyr).toBe(400);
  expect(calculation.contingencyCostMyr).toBe(40);
  expect(calculation.totalTripCostMyr).toBe(440);
  expect(breakdown).toHaveLength(5);
  expect(breakdown.find(category => category.key === 'transport')!.percentage).toBe(25);
  expect(breakdown.reduce((sum, category) => sum + category.percentage, 0)).toBe(100);
  expect(calculation.percentages.transport).toBeCloseTo(100 / 440 * 100);
  expect(calculation).toEqual(before);
  const { container } = render(<TripCostPieChart calculation={calculation} />);
  expect(screen.getByRole('img')).toHaveAccessibleName(/excluding safety buffer.*Transport RM100.00, 25.0%/);
  expect(container.querySelectorAll('circle[data-category]')).toHaveLength(5);
  expect(container.querySelector('.travel-pie-caption')).toHaveTextContent('Food & daily');
  expect(container.querySelector('.travel-pie-heading')).toHaveTextContent('37.5%');
  const empty = getPlannedExpenseBreakdown(calculateTripBudget({ ...budget, expenses: { ...budget.expenses, flightsAndTransport: 0, hotelPerNight: 0, foodDailyPerPax: 0, activities: 0, shoppingMisc: 0 } }));
  expect(empty.every(category => category.percentage === 0)).toBe(true);
});

it('auto-updates display exchange rate at most once per day and skips manual-only budgets', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-20T10:30:00+08:00'));

  const fetchMock = vi.fn().mockImplementation(() => Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ rate: 0.0256, date: '2026-11-20' }),
  } as Response));
  vi.stubGlobal('fetch', fetchMock);

  // Yesterday's cached rate is due for a daily update.
  localStorage.setItem('lifecalc.exchangeRate.JPY', JSON.stringify({
    currencyCode: 'JPY',
    rateToMyr: 0.025777,
    rateDate: '2026-11-19',
    fetchedAt: '2026-11-19T12:00:00Z',
    source: 'Bank Negara Malaysia via Frankfurter',
    stale: false,
  }));
  expect(isExchangeRateDueForDailyUpdate('JPY')).toBe(true);

  const onChange = vi.fn();
  render(<TravelRateControl budget={{ ...DEFAULT_TRAVEL_STATE.budget, currencyCode: 'MYR' }} onChange={onChange} />);

  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalled();
  expect(isExchangeRateDueForDailyUpdate('JPY')).toBe(false);

  // Calling ensureDailyExchangeRate again on the same day does not re-fetch.
  expect(await ensureDailyExchangeRate('JPY')).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);

  // Next day triggers one new auto-update when tab becomes visible.
  vi.setSystemTime(new Date('2026-11-21T08:00:00+08:00'));
  expect(isExchangeRateDueForDailyUpdate('JPY')).toBe(true);
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);

  // Manual exchange rate trips without a separate display currency are not overwritten automatically.
  cleanup();
  localStorage.clear();
  clearDailyExchangeRateAttempts();
  fetchMock.mockClear();
  render(
    <TravelRateControl
      budget={{ ...DEFAULT_TRAVEL_STATE.budget, currencyCode: 'JPY', exchangeRateMode: 'manual' }}
      onChange={vi.fn()}
    />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
