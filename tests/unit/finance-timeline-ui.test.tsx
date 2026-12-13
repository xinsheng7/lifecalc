import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '@/src/state/defaults';
import { LISTS_KEY } from '@/src/state/lists';
import { FinanceTimeline } from '@/src/components/finance/FinanceTimeline';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('balance timeline dashboard presentation', () => {
  it('renders 3-column KPI summary cards, prominent projected balance, and interactive elements', () => {
    const onChange = vi.fn().mockResolvedValue(true);
    const finance = {
      ...DEFAULT_FINANCE_STATE,
      timelinePurchases: [{ id: 'p-1', name: 'Existing Item', amount: 1500, month: '2027-05' }]
    };

    render(<FinanceTimeline finance={finance} goals={DEFAULT_GOALS_STATE} onChange={onChange} />);

    // Check heading
    expect(screen.getByRole('heading', { level: 2, name: 'Balance timeline' })).toBeInTheDocument();

    // Check 3 KPI cards
    expect(screen.getByText('Starting liquid cash')).toBeInTheDocument();
    expect(screen.getByText(/Projected after 12 months/i)).toBeInTheDocument();
    expect(screen.getByText('Projected Net Change')).toBeInTheDocument();

    // Chart element
    expect(screen.getByRole('img', { name: /Projected liquid balance/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Liquid cash trajectory' })).toBeInTheDocument();

    // Monthly breakdown collapsible card
    expect(screen.getByRole('heading', { level: 3, name: 'Monthly breakdown' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Projected cash flow by month' })).toBeInTheDocument();

    // Methodology collapsible card
    expect(screen.getByText('Forecast methodology & assumptions')).toBeInTheDocument();
    expect(screen.getByText(/Forecast, not transaction history/)).toBeInTheDocument();

    // Planned purchases card
    expect(screen.getByRole('heading', { level: 3, name: 'Planned Purchases' })).toBeInTheDocument();
    expect(screen.getAllByText(/Existing Item/)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/RM1,500.00/)[0]).toBeInTheDocument();
  });

  it('allows changing forecast length and adding new planned purchase', async () => {
    let state = {
      ...DEFAULT_FINANCE_STATE,
      timelinePurchases: []
    };
    const onChange = vi.fn().mockImplementation(async update => {
      state = update(state);
      return true;
    });

    render(<FinanceTimeline finance={state} goals={DEFAULT_GOALS_STATE} onChange={onChange} />);

    // Change forecast length
    const select = screen.getByLabelText('Forecast length');
    fireEvent.change(select, { target: { value: '24' } });
    expect(screen.getByText(/Projected after 24 months/i)).toBeInTheDocument();

    // Add purchase
    fireEvent.click(screen.getByRole('button', {name:'Add other one-time purchase'}));
    const nameInput = screen.getByLabelText('Purchase name');
    const priceInput = screen.getByLabelText('Price (RM)');
    fireEvent.change(nameInput, { target: { value: 'New Test Phone' } });
    fireEvent.change(priceInput, { target: { value: '2500' } });

    fireEvent.click(screen.getByRole('button', { name: 'Add purchase' }));
    expect(onChange).toHaveBeenCalled();
  });

  it('reveals breakdown details when inspecting table values', () => {
    const onChange = vi.fn().mockResolvedValue(true);
    const finance = {
      ...DEFAULT_FINANCE_STATE,
      subscriptions: [
        { id: 'sub-1', name: 'Genshin', amount: 20, billingCycle: 'monthly' as const, category: 'utilities', renewalDate: null, isActive: true, notes: '' },
        { id: 'sub-2', name: 'ZZZ', amount: 20, billingCycle: 'monthly' as const, category: 'utilities', renewalDate: null, isActive: true, notes: '' }
      ],
      timelinePurchases: [{ id: 'p-1', name: 'MacBook', amount: 7800, month: '2026-12' }]
    };

    render(<FinanceTimeline finance={finance} goals={DEFAULT_GOALS_STATE} onChange={onChange} />);

    // Check popover content for Expenses containing the active subscriptions
    expect(screen.getAllByText('Expenses Breakdown').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Genshin/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ZZZ/).length).toBeGreaterThan(0);

    // Check popover content for Planned Purchases
    expect(screen.getAllByText('Planned Purchases').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/MacBook/).length).toBeGreaterThan(0);

    // Check popover content for Interest
    expect(screen.getAllByText('Interest Yield').length).toBeGreaterThan(0);
  });

  it('switches monthly breakdown between table and cards views', () => {
    const onChange = vi.fn().mockResolvedValue(true);
    render(<FinanceTimeline finance={DEFAULT_FINANCE_STATE} goals={DEFAULT_GOALS_STATE} onChange={onChange} />);

    const tableBtn = screen.getByRole('button', { name: 'Table', exact: true });
    const cardsBtn = screen.getByRole('button', { name: 'Cards', exact: true });
    const region = screen.getByRole('region', { name: 'Monthly breakdown table, scroll horizontally' });

    expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
    expect(cardsBtn).toHaveAttribute('aria-pressed', 'false');
    expect(region).toHaveAttribute('data-view', 'table');

    fireEvent.click(cardsBtn);
    expect(tableBtn).toHaveAttribute('aria-pressed', 'false');
    expect(cardsBtn).toHaveAttribute('aria-pressed', 'true');
    expect(region).toHaveAttribute('data-view', 'cards');

    fireEvent.click(tableBtn);
    expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
    expect(region).toHaveAttribute('data-view', 'table');
  });

  it('adds Planned Trips with amount and automatically counts them in the monthly breakdown', async () => {
    window.localStorage.setItem(
      LISTS_KEY,
      JSON.stringify([{ id: 'legacy-trip', name: 'JAPAN TRIP', kind: 'todo', price: null, done: false }]),
    );
    const onChange = vi.fn().mockResolvedValue(true);
    render(<FinanceTimeline finance={DEFAULT_FINANCE_STATE} goals={DEFAULT_GOALS_STATE} onChange={onChange} />);

    const tripRegion = screen.getByRole('region', { name: 'Planned Trips' });
    expect(within(tripRegion).getByText('JAPAN TRIP')).toBeInTheDocument();
    expect(within(tripRegion).getByText('Add amount')).toBeInTheDocument();

    fireEvent.click(within(tripRegion).getByRole('button', { name: 'Edit JAPAN TRIP' }));
    const editDialog = screen.getByRole('dialog', { name: 'Edit trip' });
    fireEvent.change(within(editDialog).getByLabelText('Total amount (RM)'), { target: { value: '5000' } });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save trip' }));

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(tripRegion).getByText('Selected for forecast')).toBeInTheDocument();
    expect(within(tripRegion).getByText('Total planned trips')).toBeInTheDocument();
    expect(within(tripRegion).getByText('1 of 1 trip included')).toBeInTheDocument();
    expect(within(tripRegion).getAllByText('RM5,000.00')).toHaveLength(3);

    const breakdownTable = screen.getByRole('table', { name: 'Projected cash flow by month' });
    expect(within(breakdownTable).getAllByRole('button', { name: /Purchases details/ })[0]).toHaveTextContent('RM5,000.00');
    expect(JSON.parse(window.localStorage.getItem(LISTS_KEY)!)).toEqual([
      expect.objectContaining({ id: 'legacy-trip', name: 'JAPAN TRIP', kind: 'trip', price: 5000, done: false }),
    ]);

    fireEvent.click(within(tripRegion).getByRole('checkbox', { name: 'JAPAN TRIP' }));
    await vi.waitFor(() => {
      expect(within(breakdownTable).queryAllByRole('button', { name: /Purchases details/ })).toHaveLength(0);
      expect(within(tripRegion).getByRole('button', { name: 'Remove JAPAN TRIP' })).toBeEnabled();
    });
    expect(within(tripRegion).queryByText(/Trip plan saved/i)).not.toBeInTheDocument();

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(within(tripRegion).getByRole('button', { name: 'Remove JAPAN TRIP' }));
    await vi.waitFor(() => expect(within(tripRegion).queryByText('JAPAN TRIP')).not.toBeInTheDocument());
  });
});
