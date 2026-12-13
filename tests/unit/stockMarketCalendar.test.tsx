import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StockMarketCalendar } from '@/src/components/stocks/StockMarketCalendar';

const SAMPLE_RESPONSE = {
  upcoming: [
    {
      symbol: 'NYSE:ORCL',
      ticker: 'ORCL',
      name: 'Oracle Corporation',
      releaseAt: '2026-12-14T12:00:00.000Z',
      tradingDate: '2026-12-14',
      timing: 'tba',
      hasExactTime: false,
      epsForecast: 1.89,
      revenueForecast: 21_318_000_000,
      marketCap: 300_000_000_000,
    },
    {
      symbol: 'NASDAQ:MU',
      ticker: 'MU',
      name: 'Micron Technology, Inc.',
      releaseAt: '2026-12-17T21:01:00.000Z',
      tradingDate: '2026-12-17',
      timing: 'after-close',
      hasExactTime: true,
      epsForecast: 38.28,
      revenueForecast: 61_831_000_000,
      marketCap: 909_000_000_000,
    },
  ],
  tracked: [
    {
      symbol: 'NASDAQ:MU',
      ticker: 'MU',
      name: 'Micron Technology, Inc.',
      releaseAt: '2026-12-17T21:01:00.000Z',
      tradingDate: '2026-12-17',
      timing: 'after-close',
      hasExactTime: true,
      epsForecast: 38.28,
      revenueForecast: 61_831_000_000,
      marketCap: 909_000_000_000,
    },
    {
      symbol: 'NASDAQ:AAPL',
      ticker: 'AAPL',
      name: 'Apple Inc.',
      releaseAt: '2027-02-04T12:00:00.000Z',
      tradingDate: '2027-02-04',
      timing: 'tba',
      hasExactTime: false,
      epsForecast: 2.9,
      revenueForecast: 130_500_000_000,
      marketCap: 3_500_000_000_000,
    },
  ],
  fetchedAt: '2026-12-11T03:00:00.000Z',
  source: 'TradingView US screener',
  windowDays: 14,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('StockMarketCalendar', () => {
  it('renders MacroMicro link, TradingView economic calendar widget, and US earnings schedule', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SAMPLE_RESPONSE));
    const onSelectSymbol = vi.fn();

    render(
      <StockMarketCalendar
        heldSymbols={['NASDAQ:MU']}
        watchedSymbols={['NASDAQ:AAPL']}
        onSelectSymbol={onSelectSymbol}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Market Calendar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open MacroMicro/i })).toHaveAttribute(
      'href',
      'https://www.macromicro.me/cal',
    );
    expect(screen.getByRole('link', { name: /Open Economic Calendar on TradingView/i })).toHaveAttribute(
      'href',
      'https://www.tradingview.com/economic-calendar/',
    );
    expect(screen.getByRole('link', { name: /Open US Earnings on TradingView/i })).toHaveAttribute(
      'href',
      'https://www.tradingview.com/markets/stocks-usa/earnings/',
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'MU' })).toBeInTheDocument());
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/stocks/earnings?days=14&symbols=NASDAQ%3AAAPL%2CNASDAQ%3AMU'),
      expect.any(Object),
    );
    expect(screen.getByText('Mon, 14 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('Thu, 17 Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('Held')).toBeInTheDocument();
    expect(screen.getByText('After close')).toBeInTheDocument();
    expect(screen.getByText('Time TBA')).toBeInTheDocument();
    expect(screen.getByText('US$38.28')).toBeInTheDocument();
    expect(screen.getByText('US$61.83B')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'MU' }));
    expect(onSelectSymbol).toHaveBeenCalledWith('NASDAQ:MU');

    // Switch to My Stocks scope and confirm tracked AAPL earnings appear.
    fireEvent.click(screen.getByRole('button', { name: /My Stocks/i }));
    expect(screen.getByRole('button', { name: 'AAPL' })).toBeInTheDocument();
    expect(screen.getByText('Watchlist')).toBeInTheDocument();
    expect(screen.getByText('Thu, 4 Feb 2027')).toBeInTheDocument();

    // Switch layout modes cleanly.
    fireEvent.click(screen.getByRole('button', { name: 'Fed & Macro' }));
    expect(screen.queryByRole('heading', { name: 'US Company Earnings' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fed & Economic Data' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'US Earnings' }));
    expect(screen.queryByRole('heading', { name: 'Fed & Economic Data' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'US Company Earnings' })).toBeInTheDocument();
  });

  it('shows a clear fallback and retry control when earnings fail to load', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 502 }));

    render(<StockMarketCalendar heldSymbols={[]} watchedSymbols={[]} />);

    await waitFor(() =>
      expect(screen.getByText(/Unable to load upcoming US earnings right now/i)).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Retry earnings' })).toBeInTheDocument();
  });
});
