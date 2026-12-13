import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/src/App';
import { RouteErrorBoundary } from '@/src/components/common/RouteErrorBoundary';
import { SelectInput } from '@/src/components/common/SelectInput';
import { TextInput } from '@/src/components/common/TextInput';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { PurchaseOpportunityCard } from '@/src/components/finance/PurchaseOpportunityCard';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { PERSISTENCE_EVENT } from '@/src/hooks/useLocalStorage';
import { WorkLogPage } from '@/src/views/WorkLogPage';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
  Reflect.deleteProperty(navigator, 'locks');
});

describe('shared controls', () => {
  it('connects select hints to the control', () => {
    render(
      <SelectInput
        id="currency"
        label="Currency"
        value="MYR"
        options={[{ value: 'MYR', label: 'Ringgit' }]}
        onChange={vi.fn()}
        hint="Used for trip expenses"
      />,
    );
    expect(screen.getByLabelText('Currency')).toHaveAccessibleDescription('Used for trip expenses');
  });

  it('contains a workspace render failure and offers recovery', () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function BrokenWorkspace(): never {
      throw new Error('route render failed');
    }

    try {
      render(
        <RouteErrorBoundary>
          <BrokenWorkspace />
        </RouteErrorBoundary>,
      );
      expect(screen.getByRole('alert')).toHaveTextContent('This workspace could not load.');
      expect(screen.getByRole('link', { name: 'Reload LifeCalc' })).toHaveAttribute('href', window.location.href);
    } finally {
      errorLog.mockRestore();
    }
  });

  it('does not run workspace shortcuts while a dropdown has focus', () => {
    window.history.replaceState({}, '', '/travel/budget');
    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /Currency settings/i }));
      const currencySelect = screen.getByLabelText('Expense currency');
      currencySelect.focus();

      fireEvent.keyDown(currencySelect, { key: 'c' });

      expect(window.location.pathname).toBe('/travel/budget');
      expect(currencySelect).toHaveFocus();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });
});

describe('local storage updates', () => {
  it('shows saving without a failure warning before database acknowledgement', () => {
    render(<App />);
    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, {
      detail: { key: 'lifecalc.finance', persisted: false, pending: true },
    }));
    expect(document.querySelector('.global-storage-status')).toHaveTextContent('Saving…');
    expect(screen.queryByText('Changes are not confirmed saved')).not.toBeInTheDocument();
    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, {
      detail: { key: 'lifecalc.finance', persisted: true },
    }));
    expect(document.querySelector('.global-storage-status')).toHaveTextContent('Saved locally');
  });

  it('applies functional updates to the newest stored value', () => {
    const normalize = (value: unknown) => value as { first: number; second: number };
    function Harness() {
      const [, setValue] = useLocalStorage('test.concurrent', { first: 0, second: 0 }, normalize);
      return <button onClick={() => setValue((current) => ({ ...current, second: 2 }))}>Update second</button>;
    }

    window.localStorage.setItem('test.concurrent', JSON.stringify({ first: 1, second: 0 }));
    render(<Harness />);
    window.localStorage.setItem('test.concurrent', JSON.stringify({ first: 9, second: 0 }));
    fireEvent.click(screen.getByRole('button', { name: 'Update second' }));

    expect(JSON.parse(window.localStorage.getItem('test.concurrent') ?? '{}')).toEqual({ first: 9, second: 2 });
  });

  it('applies updates synchronously and notifies storage listeners', () => {
    function Harness() {
      const [, setValue] = useLocalStorage('test.sync', { first: 0, second: 0 }, (value) => value as { first: number; second: number });
      return <button onClick={() => setValue((current) => ({ ...current, second: 2 }))}>Update sync value</button>;
    }

    window.localStorage.setItem('test.sync', JSON.stringify({ first: 9, second: 0 }));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Update sync value' }));

    expect(JSON.parse(window.localStorage.getItem('test.sync') ?? '{}')).toEqual({ first: 9, second: 2 });
  });

  it('shows SQLite as unavailable until the failed key is saved', () => {

    render(<App />);

    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, { detail: { key: 'lifecalc.travel', persisted: false } }));
    expect(document.querySelector('.storage-note-session')).toHaveTextContent('Save pending');

    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, { detail: { key: 'lifecalc.finance', persisted: true } }));
    expect(document.querySelector('.storage-note-session')).toHaveTextContent('Save pending');

    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, { detail: { key: 'lifecalc.travel', persisted: true } }));
    expect(document.querySelector('.storage-note-saved')).toHaveTextContent('Saved locally');
  });
});

describe('fixed deposit state', () => {
  it('adds a stock/share holding with its own type', async () => {
    const holdings: CashHolding[] = [{
      id: 'cash', name: 'Cash', balance: 100, annualRatePercent: 2,
      isEpf: false, fixedDepositTenureMonths: null,
    }];
    let nextHoldings = holdings;
    const onChange = vi.fn((update) => {
      nextHoldings = typeof update === 'function' ? update(nextHoldings) : update;
    });

    render(<CashHoldingsCard holdings={holdings} includeEpf={false} onIncludeEpfChange={vi.fn()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add Stock/Share' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }));

    await waitFor(() => expect(nextHoldings[1]).toMatchObject({ isStock: true, fixedDepositTenureMonths: null, annualRatePercent: 0, goalTag: 'investment' }));
  });

  it('persists a local placement date when a fixed deposit is added', async () => {
    const holdings: CashHolding[] = [{
      id: 'cash',
      name: 'Cash',
      balance: 100,
      annualRatePercent: 2,
      isEpf: false,
      fixedDepositTenureMonths: null,
    }];
    let nextHoldings = holdings;
    const onChange = vi.fn((update) => {
      nextHoldings = typeof update === 'function' ? update(nextHoldings) : update;
    });
    const now = new Date();
    const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

    render(<CashHoldingsCard holdings={holdings} includeEpf={false} onIncludeEpfChange={vi.fn()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add FD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }));

    await waitFor(() => expect(nextHoldings[1]).toMatchObject({ fixedDepositTenureMonths: 12, placementDate: today }));
  });

  it('reorders holdings from the compact balance view', () => {
    const holdings: CashHolding[] = [
      { id: 'alpha', name: 'Alpha', balance: 100, annualRatePercent: 2, isEpf: false, fixedDepositTenureMonths: null },
      { id: 'bravo', name: 'Bravo', balance: 200, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null },
    ];
    let nextHoldings = holdings;
    const onChange = vi.fn((update) => {
      nextHoldings = typeof update === 'function' ? update(nextHoldings) : update;
    });

    render(<CashHoldingsCard holdings={holdings} includeEpf={false} onIncludeEpfChange={vi.fn()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Alpha' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Move Alpha down' }));

    expect(nextHoldings.map((holding) => holding.id)).toEqual(['bravo', 'alpha']);
  });
});

describe('work log rendering', () => {
  it('renders large histories in bounded pages', () => {
    const entries = Array.from({ length: 75 }, (_, index) => ({
      id: `version-${index}`,
      version: `v${index + 1}`,
      releaseDate: new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10),
      notes: `Release notes ${index + 1}`,
    }));
    window.localStorage.setItem('lifecalc.workLog', JSON.stringify({ entries }));

    render(<WorkLogPage />);
    fireEvent.click(screen.getByRole('tab', { name: /Work Log/i }));
    const workLogPanel = screen.getByRole('tabpanel', { name: /Work Log/i });

    expect(within(workLogPanel).getAllByRole('listitem')).toHaveLength(50);
    expect(within(workLogPanel).getByText('Page 1 of 2 · 1–50 of 75')).toBeInTheDocument();

    fireEvent.click(within(workLogPanel).getByRole('button', { name: 'Next' }));
    expect(within(workLogPanel).getAllByRole('listitem')).toHaveLength(25);
    expect(within(workLogPanel).getByText('Page 2 of 2 · 51–75 of 75')).toBeInTheDocument();
  });
});

// Parking interaction regressions are in parking-redesign.test.tsx.

describe('goals page rendering', () => {
  it('renders goal outcome metrics with accessible structure', () => {
    window.history.replaceState({}, '', '/goals');
    try {
      render(<App />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/\S/);
      expect(screen.getByRole('heading', { name: 'Your plan' })).toBeInTheDocument();
      expect(screen.getByText('Target')).toBeInTheDocument();
      expect(screen.getAllByText('Available liquid cash').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Projected at date')).toBeInTheDocument();
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });
});

describe('purchase installment calculation', () => {
  it('automatically calculates monthly installment when number of months changes', () => {
    const purchase: Purchase = {
      name: 'Phone',
      price: 4599,
      paymentMode: 'installment',
      downPayment: 0,
      monthlyPayment: 400,
      installmentMonths: 6,
    };
    let nextPurchase = purchase;
    const onChange = vi.fn((update) => {
      nextPurchase = typeof update === 'function' ? update(nextPurchase) : update;
    });

    render(<PurchaseOpportunityCard holdings={[]} purchase={purchase} onChange={onChange} />);

    // Click on 12m preset
    fireEvent.click(screen.getByRole('button', { name: '12m' }));
    expect(nextPurchase.installmentMonths).toBe(12);
    expect(nextPurchase.monthlyPayment).toBe(383.25);
  });

  it('loads popular commitment presets and expands payoff schedule', () => {
    let currentPurchase: Purchase = {
      name: 'Phone',
      price: 4599,
      paymentMode: 'installment',
      downPayment: 0,
      monthlyPayment: 400,
      installmentMonths: 12,
    };
    const onChange = vi.fn((update) => {
      currentPurchase = typeof update === 'function' ? update(currentPurchase) : update;
    });

    const { rerender } = render(
      <PurchaseOpportunityCard
        holdings={[{ id: 'c1', name: 'Cash', balance: 20000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null }]}
        purchase={currentPurchase}
        monthlyIncome={6000}
        hourlyTimeValue={30}
        onChange={onChange}
      />
    );

    // Apply iPhone preset
    const presetBtn = screen.getByRole('button', { name: /\+ iPhone 16 Pro/i });
    fireEvent.click(presetBtn);
    expect(currentPurchase.name).toBe('iPhone 16 Pro');
    expect(currentPurchase.price).toBe(4999);
    expect(currentPurchase.installmentMonths).toBe(24);
    expect(currentPurchase.planType).toBe('zero_interest');

    // Rerender with updated purchase
    rerender(
      <PurchaseOpportunityCard
        holdings={[{ id: 'c1', name: 'Cash', balance: 20000, annualRatePercent: 3, isEpf: false, fixedDepositTenureMonths: null }]}
        purchase={currentPurchase}
        monthlyIncome={6000}
        hourlyTimeValue={30}
        onChange={onChange}
      />
    );

    // Click schedule toggle button
    const scheduleToggle = screen.getByRole('button', { name: /Payoff Schedule/i });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(scheduleToggle);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('🎉 Debt-Free')).toBeInTheDocument();
  });
});

describe('text input control', () => {
  it('propagates changes and updates controlled value', () => {
    function ControlledHarness() {
      const [val, setVal] = useState('Samsung');
      return <TextInput id="item-name" label="Item" value={val} onChange={setVal} />;
    }
    render(<ControlledHarness />);

    const input = screen.getByLabelText('Item') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'New Samsung' } });

    expect(input.value).toBe('New Samsung');
  });

  it('updates text input with useLocalStorage synchronously when adding characters in front', () => {
    function StorageHarness() {
      const [data, setData] = useLocalStorage<{ name: string }>(
        'test.typing',
        { name: 'World' },
        (val) => val as { name: string },
      );
      return (
        <TextInput
          id="storage-name"
          label="Name"
          value={data.name}
          onChange={(name) => setData({ name })}
        />
      );
    }

    render(<StorageHarness />);
    const input = screen.getByLabelText('Name') as HTMLInputElement;

    // Simulate typing "H" at front -> "HWorld"
    fireEvent.change(input, { target: { value: 'HWorld' } });
    expect(input.value).toBe('HWorld');

    // Simulate typing "e" after "H" -> "HeWorld"
    fireEvent.change(input, { target: { value: 'HeWorld' } });
    expect(input.value).toBe('HeWorld');

    // Simulate typing "llo " -> "Hello World"
    fireEvent.change(input, { target: { value: 'Hello World' } });
    expect(input.value).toBe('Hello World');

    expect(JSON.parse(window.localStorage.getItem('test.typing') ?? '{}')).toEqual({ name: 'Hello World' });
  });
});

describe('complete record reset', () => {
  it('includes parking records and settings', async () => {
    window.history.replaceState({}, '', '/');
    window.localStorage.setItem('lifecalc.parkingSaman', JSON.stringify({ records: [], workDays: [1], benchmarkDailyRate: 15 }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: 'Reset all data', hidden: true }));
      await waitFor(() => expect(window.localStorage.getItem('lifecalc.parkingSaman')).toBeNull());
      expect(screen.getByText(/All saved records, including parking saman, were reset/)).toBeInTheDocument();
    } finally { confirm.mockRestore(); }
  });

  it('renders Backup & restore controls with the Last exported badge inside the card footer', () => {
    window.history.replaceState({}, '', '/');
    window.localStorage.setItem('lifecalc.lastExported', '2026-09-02T04:00:00.000Z');
    render(<App />);

    const backupCard = screen.getByRole('region', { name: 'Backup & restore' });
    expect(within(backupCard).getByText('Local data')).toBeInTheDocument();
    expect(within(backupCard).getByRole('button', { name: 'Export data' })).toBeInTheDocument();
    expect(within(backupCard).getByRole('button', { name: 'Download JSON copy', hidden: true })).toBeInTheDocument();
    expect(within(backupCard).getByRole('button', { name: 'Import data', hidden: true })).toBeInTheDocument();
    expect(within(backupCard).getByRole('button', { name: 'Reset all data', hidden: true })).toBeInTheDocument();

    const footer = backupCard.querySelector('.dashboard-backup-footer');
    expect(footer).not.toBeNull();
    expect(within(footer as HTMLElement).getByText(/Exported JSON is not encrypted/)).toBeInTheDocument();
    expect(within(footer as HTMLElement).getByText(/Last exported:\s*2 Sept 2026/)).toBeInTheDocument();
  });
});
