import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/src/App';
import { RouteErrorBoundary } from '@/src/components/common/RouteErrorBoundary';
import { SelectInput } from '@/src/components/common/SelectInput';
import { CashHoldingsCard } from '@/src/components/finance/CashHoldingsCard';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { PERSISTENCE_EVENT } from '@/src/hooks/useLocalStorage';
import type { CashHolding } from '@/src/types/finance';
import { WorkLogPage } from '@/src/views/WorkLogPage';

afterEach(() => {
  cleanup();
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
      const currencySelect = screen.getByLabelText('Destination currency');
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

  it('applies an update to the value read inside the cross-tab lock', async () => {
    const request = vi.fn(async (_name: string, callback: () => boolean) => {
      window.localStorage.setItem('test.locked', JSON.stringify({ first: 9, second: 0 }));
      return callback();
    });
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });

    function Harness() {
      const [, setValue] = useLocalStorage('test.locked', { first: 0, second: 0 }, (value) => value as { first: number; second: number });
      return <button onClick={() => setValue((current) => ({ ...current, second: 2 }))}>Update locked value</button>;
    }

    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Update locked value' }));

    await waitFor(() => expect(JSON.parse(window.localStorage.getItem('test.locked') ?? '{}')).toEqual({ first: 9, second: 2 }));
    expect(request).toHaveBeenCalledWith('lifecalc-storage:test.locked', expect.any(Function));
  });

  it('keeps the application in session-only mode until the failed key is saved', () => {
    render(<App />);

    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, { detail: { key: 'lifecalc.travel', persisted: false } }));
    expect(document.querySelector('.storage-note-session')).toHaveTextContent('Session only');

    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, { detail: { key: 'lifecalc.finance', persisted: true } }));
    expect(document.querySelector('.storage-note-session')).toHaveTextContent('Session only');

    fireEvent(window, new CustomEvent(PERSISTENCE_EVENT, { detail: { key: 'lifecalc.travel', persisted: true } }));
    expect(document.querySelector('.storage-note-saved')).toHaveTextContent('Saved locally');
  });
});

describe('fixed deposit state', () => {
  it('persists a local placement date when a fixed deposit is added', () => {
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
    fireEvent.click(screen.getByRole('button', { name: '+ Add FD' }));

    expect(nextHoldings[1]).toMatchObject({ fixedDepositTenureMonths: 12, placementDate: today });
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

    expect(screen.getAllByRole('listitem')).toHaveLength(50);
    expect(screen.getByText('Page 1 of 2 · 1–50 of 75')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(25);
    expect(screen.getByText('Page 2 of 2 · 51–75 of 75')).toBeInTheDocument();
  });
});
