import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ExternalLink, RefreshCw } from 'lucide-react';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { StockLogo } from '@/src/components/stocks/StockLogo';
import { useStockEarnings } from '@/src/hooks/useStockEarnings';
import type { EarningsTiming, StockEarningsEvent } from '@/src/types/stockCalendar';

type CalendarView = 'split' | 'macro' | 'earnings';
type MacroRegion = 'us' | 'global';
type MacroImpact = 'high' | 'high-med' | 'all';
type EarningsScope = 'upcoming' | 'tracked';

const MACROMICRO_CALENDAR_URL = 'https://www.macromicro.me/cal';
const TRADINGVIEW_ECONOMIC_URL = 'https://www.tradingview.com/economic-calendar/';
const TRADINGVIEW_EARNINGS_URL = 'https://www.tradingview.com/markets/stocks-usa/earnings/';

const REGION_FILTERS: Record<MacroRegion, string> = {
  us: 'us',
  global: 'us,eu,gb,jp,cn,my',
};

const IMPACT_FILTERS: Record<MacroImpact, string> = {
  high: '1',
  'high-med': '0,1',
  all: '-1,0,1',
};

const TIMING_LABELS: Record<EarningsTiming, string> = {
  'before-open': 'Before open',
  'after-close': 'After close',
  'during-market': 'Intraday',
  tba: 'Time TBA',
};

function formatTradingDateHeading(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatMytRelease(iso: string): string {
  return `${new Intl.DateTimeFormat('en-MY', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date(iso))} MYT`;
}

function formatMytClock(iso: string): string {
  return `${new Intl.DateTimeFormat('en-MY', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kuala_Lumpur',
  }).format(new Date(iso))} MYT`;
}

function formatEps(value: number): string {
  return `${value < 0 ? '−' : ''}US$${Math.abs(value).toFixed(2)}`;
}

function formatRevenue(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '−' : '';
  if (abs >= 1e12) return `${sign}US$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}US$${(abs / 1e9).toFixed(abs >= 1e11 ? 1 : 2)}B`;
  if (abs >= 1e6) return `${sign}US$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}US$${abs.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

function TradingViewEconomicCalendar({ region, impact }: { region: MacroRegion; impact: MacroImpact }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;
    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container__widget';
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-events.js';
    script.async = true;
    script.textContent = JSON.stringify({
      colorTheme: theme,
      isTransparent: true,
      width: '100%',
      height: '100%',
      locale: 'en',
      importanceFilter: IMPACT_FILTERS[impact],
      countryFilter: REGION_FILTERS[region],
    });
    const timer = window.setTimeout(() => {
      if (!container.querySelector('iframe')) setFailed(true);
    }, 15000);
    script.onerror = () => setFailed(true);
    script.onload = () => setFailed(false);
    container.replaceChildren(widget, script);
    return () => {
      clearTimeout(timer);
      script.onerror = null;
      script.onload = null;
      container.replaceChildren();
    };
  }, [theme, region, impact, retry]);

  return (
    <div className="stock-econ-body">
      <div className={failed ? 'stock-econ-frame is-failed' : 'stock-econ-frame'}>
        <div
          ref={hostRef}
          className="stock-econ-widget tradingview-widget-container"
          aria-label="Economic and Federal Reserve events calendar"
        />
      </div>
      {failed ? (
        <div className="stock-calendar-fallback" role="status">
          <p>Live economic calendar widget is unavailable right now.</p>
          <div className="stock-calendar-fallback-actions">
            <button
              type="button"
              className="ui-button ui-secondary"
              onClick={() => {
                setFailed(false);
                setRetry(value => value + 1);
              }}
            >
              Retry calendar
            </button>
            <a
              className="ui-button ui-secondary"
              href={MACROMICRO_CALENDAR_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Open MacroMicro</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function StockMarketCalendar({
  heldSymbols,
  watchedSymbols,
  onSelectSymbol,
}: {
  heldSymbols: string[];
  watchedSymbols: string[];
  onSelectSymbol?: (symbol: string) => void;
}) {
  const [view, setView] = useState<CalendarView>('split');
  const [region, setRegion] = useState<MacroRegion>('us');
  const [impact, setImpact] = useState<MacroImpact>('high-med');
  const [earningsScope, setEarningsScope] = useState<EarningsScope>('upcoming');

  const heldSet = useMemo(() => new Set(heldSymbols), [heldSymbols]);
  const watchedSet = useMemo(() => new Set(watchedSymbols), [watchedSymbols]);

  const trackedQuery = useMemo(() => {
    const merged = [...new Set([...heldSymbols, ...watchedSymbols])]
      .filter(symbol => /^(NASDAQ|NYSE|AMEX):[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol))
      .sort()
      .slice(0, 24);
    return merged.join(',');
  }, [heldSymbols, watchedSymbols]);

  const { data, loading, error, refresh } = useStockEarnings(trackedQuery, 14);

  const visibleEvents = useMemo<StockEarningsEvent[]>(() => {
    if (!data) return [];
    return earningsScope === 'tracked' ? data.tracked : data.upcoming;
  }, [data, earningsScope]);

  const groupedEvents = useMemo(() => {
    const groups = new Map<string, StockEarningsEvent[]>();
    for (const event of visibleEvents) {
      const existing = groups.get(event.tradingDate);
      if (existing) existing.push(event);
      else groups.set(event.tradingDate, [event]);
    }
    return [...groups.entries()];
  }, [visibleEvents]);

  const showMacro = view === 'split' || view === 'macro';
  const showEarnings = view === 'split' || view === 'earnings';

  return (
    <section className="stocks-panel stock-calendar-panel" aria-label="Market calendar">
      <div className="stock-calendar-head">
        <div className="stock-calendar-title-group">
          <div className="stock-calendar-heading-row">
            <h2>
              <CalendarDays size={18} className="stock-calendar-icon" aria-hidden="true" />
              <span>Market Calendar</span>
            </h2>
            <InfoTooltip
              label="Market calendar data sources"
              explanation="Economic releases and Fed speeches load live from TradingView's Economic Calendar. Upcoming US earnings and consensus EPS/revenue estimates come from TradingView's US screener; entries marked Time TBA are estimated dates without a confirmed release hour. Open MacroMicro (财经M平方) for a single unified external view of macro events, Fed schedules, and US earnings."
            />
          </div>
          <p className="ui-description">
            Fed speeches, US economic releases (CPI, NFP, FOMC), and upcoming US company earnings.
          </p>
        </div>

        <div className="stock-calendar-head-controls">
          <div className="stock-chart-switch stock-calendar-view-switch" role="group" aria-label="Calendar layout">
            <button
              type="button"
              className="ui-button"
              aria-pressed={view === 'split'}
              onClick={() => setView('split')}
            >
              Unified
            </button>
            <button
              type="button"
              className="ui-button"
              aria-pressed={view === 'macro'}
              onClick={() => setView('macro')}
            >
              Fed &amp; Macro
            </button>
            <button
              type="button"
              className="ui-button"
              aria-pressed={view === 'earnings'}
              onClick={() => setView('earnings')}
            >
              US Earnings
            </button>
          </div>
        </div>
      </div>

      <div className="stock-calendar-external-bar" aria-label="External unified market calendar">
        <div className="stock-calendar-external-copy">
          <span className="stock-calendar-external-badge">Free Unified Calendar</span>
          <strong>MacroMicro (财经M平方)</strong>
          <span>View Fed speeches, CPI/NFP macro releases, and US company earnings together on one calendar.</span>
        </div>
        <a
          className="ui-button ui-secondary stock-calendar-external-cta"
          href={MACROMICRO_CALENDAR_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>Open MacroMicro</span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>

      <div className={`stock-calendar-grid${view === 'split' ? ' is-split' : ' is-single'}`}>
        {showMacro ? (
          <div className="stock-calendar-pane stock-macro-pane" aria-label="Federal Reserve and economic data calendar">
            <div className="stock-calendar-pane-head">
              <h3>Fed &amp; Economic Data</h3>
              <div className="stock-calendar-filters">
                <div className="stock-chart-switch" role="group" aria-label="Economic calendar region">
                  <button
                    type="button"
                    className="ui-button"
                    aria-pressed={region === 'us'}
                    onClick={() => setRegion('us')}
                  >
                    US
                  </button>
                  <button
                    type="button"
                    className="ui-button"
                    aria-pressed={region === 'global'}
                    onClick={() => setRegion('global')}
                  >
                    Global
                  </button>
                </div>
                <div className="stock-chart-switch" role="group" aria-label="Economic event importance">
                  <button
                    type="button"
                    className="ui-button"
                    aria-pressed={impact === 'high-med'}
                    onClick={() => setImpact('high-med')}
                  >
                    High + Med
                  </button>
                  <button
                    type="button"
                    className="ui-button"
                    aria-pressed={impact === 'high'}
                    onClick={() => setImpact('high')}
                  >
                    High
                  </button>
                  <button
                    type="button"
                    className="ui-button"
                    aria-pressed={impact === 'all'}
                    onClick={() => setImpact('all')}
                  >
                    All
                  </button>
                </div>
              </div>
            </div>

            <TradingViewEconomicCalendar region={region} impact={impact} />

            <div className="stocks-source stock-calendar-source">
              <a href={TRADINGVIEW_ECONOMIC_URL} target="_blank" rel="noopener noreferrer">
                Open Economic Calendar on TradingView ↗
              </a>
              <span className="stock-calendar-source-meta">Includes FOMC, Fed speeches, CPI, NFP</span>
            </div>
          </div>
        ) : null}

        {showEarnings ? (
          <div className="stock-calendar-pane stock-earnings-pane" aria-label="US company earnings calendar">
            <div className="stock-calendar-pane-head">
              <h3>US Company Earnings</h3>
              <div className="stock-calendar-filters">
                <div className="stock-chart-switch" role="group" aria-label="Earnings list scope">
                  <button
                    type="button"
                    className="ui-button"
                    aria-pressed={earningsScope === 'upcoming'}
                    onClick={() => setEarningsScope('upcoming')}
                  >
                    Next 14d{data ? ` (${data.upcoming.length})` : ''}
                  </button>
                  <button
                    type="button"
                    className="ui-button"
                    aria-pressed={earningsScope === 'tracked'}
                    onClick={() => setEarningsScope('tracked')}
                  >
                    My Stocks{data ? ` (${data.tracked.length})` : ''}
                  </button>
                </div>
                <button
                  type="button"
                  className="ui-icon-button stock-calendar-refresh"
                  aria-label="Refresh earnings calendar"
                  title="Refresh earnings calendar"
                  disabled={loading}
                  onClick={refresh}
                >
                  <RefreshCw size={15} className={loading ? 'stock-spin' : undefined} aria-hidden="true" />
                </button>
              </div>
            </div>

            {data?.warning ? (
              <p role="status" className="stock-quote-notice stock-calendar-notice">
                {data.warning}
              </p>
            ) : null}

            <div className={`stock-earnings-scroll${view === 'split' ? ' is-split-pane scrollbar-subtle' : ''}`}>
              {error && !data ? (
                <div className="stock-calendar-fallback" role="status">
                  <p>{error}</p>
                  <div className="stock-calendar-fallback-actions">
                    <button type="button" className="ui-button ui-secondary" onClick={refresh}>
                      Retry earnings
                    </button>
                    <a
                      className="ui-button ui-secondary"
                      href={TRADINGVIEW_EARNINGS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>TradingView Earnings</span>
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
                  </div>
                </div>
              ) : loading && !data ? (
                <p className="ui-empty-state" role="status">
                  Loading upcoming US earnings schedule…
                </p>
              ) : groupedEvents.length ? (
                <div className="stock-earnings-groups">
                  {groupedEvents.map(([tradingDate, events]) => (
                    <div key={tradingDate} className="stock-earnings-day">
                      <div className="stock-earnings-day-head">
                        <strong>{formatTradingDateHeading(tradingDate)}</strong>
                        <span>
                          {events.length} {events.length === 1 ? 'company' : 'companies'}
                        </span>
                      </div>
                      <ul className="stock-earnings-list">
                        {events.map(event => {
                          const isHeld = heldSet.has(event.symbol);
                          const isWatched = watchedSet.has(event.symbol);
                          return (
                            <li key={event.symbol} className="stock-earnings-row">
                              <div className="stock-earnings-identity">
                                <StockLogo symbol={event.symbol} name={event.name} size="sm" />
                                <div className="stock-earnings-name">
                                  <div className="stock-earnings-ticker-line">
                                    <button
                                      type="button"
                                      className="stock-symbol-link"
                                      onClick={() => onSelectSymbol?.(event.symbol)}
                                    >
                                      {event.ticker}
                                    </button>
                                    {isHeld ? (
                                      <span className="stock-earnings-track-pill is-held">Held</span>
                                    ) : isWatched ? (
                                      <span className="stock-earnings-track-pill is-watched">Watchlist</span>
                                    ) : null}
                                  </div>
                                  <small title={event.name}>{event.name}</small>
                                </div>
                              </div>

                              <div className="stock-earnings-meta">
                                <div className="stock-earnings-timing-line">
                                  <span className={`stock-earnings-timing is-${event.timing}`}>
                                    {TIMING_LABELS[event.timing]}
                                  </span>
                                  <small>
                                    {event.hasExactTime ? formatMytRelease(event.releaseAt) : 'US date estimate'}
                                  </small>
                                </div>
                                <div className="stock-earnings-estimates">
                                  {event.epsForecast !== null ? (
                                    <span>
                                      EPS Est. <b>{formatEps(event.epsForecast)}</b>
                                    </span>
                                  ) : null}
                                  {event.revenueForecast !== null ? (
                                    <span>
                                      Rev Est. <b>{formatRevenue(event.revenueForecast)}</b>
                                    </span>
                                  ) : null}
                                  {event.epsForecast === null && event.revenueForecast === null ? (
                                    <span>Consensus estimate unavailable</span>
                                  ) : null}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="ui-empty-state">
                  {earningsScope === 'tracked'
                    ? trackedQuery
                      ? 'No scheduled upcoming earnings dates were returned for your US holdings or watchlist.'
                      : 'Add US holdings or watchlist tickers to track their next scheduled earnings here.'
                    : 'No major US company earnings scheduled in the next 14 days.'}
                </p>
              )}
            </div>

            <div className="stocks-source stock-calendar-source">
              <a href={TRADINGVIEW_EARNINGS_URL} target="_blank" rel="noopener noreferrer">
                Open US Earnings on TradingView ↗
              </a>
              <span className="stock-calendar-source-meta">
                {data?.fetchedAt ? `Estimates updated ${formatMytClock(data.fetchedAt)}` : 'TradingView US screener'}
              </span>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
