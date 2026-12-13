import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Bell, ChevronLeft, ChevronRight, ExternalLink, GripVertical, MoreHorizontal, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { PageHeader } from '@/src/components/common/PageHeader';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { StockIntradayChart } from '@/src/components/stocks/StockIntradayChart';
import { StockLogo } from '@/src/components/stocks/StockLogo';
import { StockMarketCalendar } from '@/src/components/stocks/StockMarketCalendar';
import { EMPTY_PORTFOLIO, isPositionSymbol, normalizeStockPortfolio } from '@/src/state/stockPortfolio';
import type { PositionQuote } from '@/src/state/stockPortfolio';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { EMPTY_STOCKS, evaluateWatchlistAlert, isNumericBursaSymbol, normalizeStocks, stockUrl, validStockSymbol } from '@/src/state/stocks';
import type { StockMarket, WatchedStock } from '@/src/state/stocks';
import './stocks.css';
import { StockPortfolio } from '@/src/components/stocks/StockPortfolio';
import { useStockQuotes } from '@/src/hooks/useStockQuotes';

const fmtPrice = (v: number, symbol: string, digits = 2) =>
  `${symbol.startsWith('MYX:') ? 'RM' : 'US$'}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits })}`;
const fmtClock = (iso: string) =>
  new Intl.DateTimeFormat('en-MY', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kuala_Lumpur' }).format(new Date(iso));

const MARKET_STATE_LABELS: Record<string, string> = {
  'pre-market': 'Pre-market',
  regular: 'Market open',
  'after-hours': 'After-hours',
  closed: 'Market closed',
};

function quoteDayChange(q?: PositionQuote) {
  if (!q) return null;
  const reg = q.regularPrice ?? q.price;
  const prev = q.previousClose;
  if (!prev || prev <= 0) return null;
  const diff = reg - prev;
  return { diff, pct: (diff / prev) * 100 };
}

function StockLiveHeader({
  symbol,
  name,
  quote,
  loading,
  chartMode,
  onChartMode,
  onRefresh,
  showChartSwitch = true,
  watchedStock,
  onOpenAlert,
}: {
  symbol: string;
  name?: string;
  quote?: PositionQuote;
  loading: boolean;
  chartMode: 'live' | 'tradingview';
  onChartMode: (mode: 'live' | 'tradingview') => void;
  onRefresh: () => void;
  showChartSwitch?: boolean;
  watchedStock?: WatchedStock;
  onOpenAlert?: () => void;
}) {
  const ticker = symbol.split(':')[1] ?? symbol;
  const regularPrice = quote?.regularPrice ?? quote?.price;
  const dayChange = quoteDayChange(quote);
  const ext = quote?.extendedQuote;
  const extBase = quote?.regularPrice ?? quote?.previousClose;
  const extDiff = ext && extBase && extBase > 0 ? ext.price - extBase : null;
  const extPct = extDiff !== null && extBase ? (extDiff / extBase) * 100 : null;
  const stateKey = quote?.marketState ?? quote?.session ?? 'closed';
  const stateLabel = MARKET_STATE_LABELS[stateKey] ?? 'Market';
  const alertHit = watchedStock ? evaluateWatchlistAlert(watchedStock, quote?.price) : null;
  const hasTargets = Boolean(watchedStock?.targetBuy || watchedStock?.targetSell);

  return (
    <div className="stock-live-header">
      <div className="stock-live-top">
        <div className="stock-live-identity">
          <StockLogo symbol={symbol} name={name} size="lg" />
          <h2>{ticker}</h2>
          {name && name !== ticker ? <span className="stock-live-name">{name}</span> : null}
          <span className={`stock-market-pill is-${stateKey}`}>
            <span className="stock-market-dot" aria-hidden="true" />
            {stateLabel}
          </span>
          {alertHit ? (
            <span className={`stock-alert-chip is-${alertHit}`}>
              {alertHit === 'buy-hit' ? 'Buy target hit' : 'Sell target hit'}
            </span>
          ) : null}
        </div>
        <div className="stock-live-controls">
          {onOpenAlert && watchedStock ? (
            <button
              type="button"
              className={`ui-button ui-secondary stock-alert-btn${hasTargets ? ' has-targets' : ''}`}
              onClick={onOpenAlert}
            >
              <Bell size={14} aria-hidden="true" />
              <span>{hasTargets ? 'Edit targets' : 'Price alert'}</span>
            </button>
          ) : null}
          {showChartSwitch ? (
            <div className="stock-chart-switch" role="group" aria-label="Chart mode">
              <button type="button" className="ui-button" aria-pressed={chartMode === 'live'} onClick={() => onChartMode('live')}>Live Pre/Post</button>
              <button type="button" className="ui-button" aria-pressed={chartMode === 'tradingview'} onClick={() => onChartMode('tradingview')}>TradingView</button>
            </div>
          ) : null}
          <button type="button" className="ui-icon-button" aria-label="Refresh quote" title="Refresh quote" disabled={loading} onClick={onRefresh}>
            <RefreshCw size={15} className={loading ? 'stock-spin' : undefined} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="stock-price-hero">
        <div className="stock-price-regular">
          <strong>{regularPrice !== undefined ? fmtPrice(regularPrice, symbol) : loading ? 'Loading…' : '—'}</strong>
          {dayChange ? (
            <span className={`stock-change-pill ${dayChange.diff >= 0 ? 'stock-profit' : 'stock-loss'}`}>
              {dayChange.diff >= 0 ? '+' : '−'}{fmtPrice(Math.abs(dayChange.diff), symbol)} ({dayChange.diff >= 0 ? '+' : '−'}{Math.abs(dayChange.pct).toFixed(2)}%)
            </span>
          ) : null}
        </div>

        {ext ? (
          <div className={`stock-ext-badge is-${ext.session}`}>
            <span className="stock-ext-label">{ext.session === 'pre-market' ? 'Pre-market' : 'After-hours'}</span>
            <strong>{fmtPrice(ext.price, symbol)}</strong>
            {extDiff !== null && extPct !== null ? (
              <span className={extDiff >= 0 ? 'stock-profit' : 'stock-loss'}>
                {extDiff >= 0 ? '+' : '−'}{Math.abs(extPct).toFixed(2)}%
              </span>
            ) : null}
            <small>{fmtClock(ext.asOf ?? ext.sessionStart)} MYT</small>
          </div>
        ) : null}
      </div>

      <div className="stock-live-stats">
        {quote?.previousClose !== undefined ? <span>Prev close <b>{fmtPrice(quote.previousClose, symbol)}</b></span> : null}
        {quote?.dayLow !== undefined && quote?.dayHigh !== undefined ? (
          <span>Day range <b>{fmtPrice(quote.dayLow, symbol)} – {fmtPrice(quote.dayHigh, symbol)}</b></span>
        ) : null}
        {watchedStock?.targetBuy ? <span>Buy target <b>{fmtPrice(watchedStock.targetBuy, symbol)}</b></span> : null}
        {watchedStock?.targetSell ? <span>Sell target <b>{fmtPrice(watchedStock.targetSell, symbol)}</b></span> : null}
        {quote?.asOf ? <span>Updated <b>{fmtClock(quote.asOf)} MYT</b></span> : null}
        <span className="stock-feed-tag">{quote?.source ?? 'Yahoo Finance'}</span>
      </div>
    </div>
  );
}

function StockChart({ symbol }: { symbol: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const container = host.current!;
    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container__widget';
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js';
    script.async = true;
    const palette=getComputedStyle(container);
    script.textContent = JSON.stringify({backgroundColor:palette.getPropertyValue('--paper').trim(),gridLineColor:palette.getPropertyValue('--line').trim(),widgetFontColor:palette.getPropertyValue('--ink').trim(),fontColor:palette.getPropertyValue('--muted').trim(), symbols: [[symbol, `${symbol}|1D`]], chartOnly: false, width: '100%', height: '100%', locale: 'en', colorTheme: theme, autosize: true, showVolume: true, showMA: false, hideDateRanges: false, hideMarketStatus: false, hideSymbolLogo: false, scalePosition: 'right', scaleMode: 'Normal', fontFamily: 'inherit', chartType: 'area', dateRanges: ['1d|1', '1m|30', '3m|60', '12m|1D', 'all|1W'] });
    const timer = window.setTimeout(() => { if (!container.querySelector('iframe')) setFailed(true); }, 15000);
    script.onerror = () => setFailed(true);
    script.onload = () => setFailed(false);
    container.replaceChildren(widget, script);
    return () => { clearTimeout(timer); script.onerror = null; script.onload = null; container.replaceChildren(); };
  }, [symbol, theme, retry]);
  return <><div className={failed ? 'stocks-chart-frame stocks-chart-failed' : 'stocks-chart-frame'}><div ref={host} className="stocks-chart tradingview-widget-container" aria-label={`${symbol} price and chart`} /></div>
    {failed && <p role="status">Chart unavailable. <button type="button" className="ui-button ui-secondary" onClick={() => { setFailed(false); setRetry(v => v + 1); }}>Retry chart</button> or use the TradingView link below.</p>}
    <div className="stocks-source"><a href={stockUrl(symbol)} target="_blank" rel="noopener noreferrer">Chart by TradingView ↗</a><InfoTooltip label="Chart data information" explanation="TradingView chart and screener snapshots refresh independently. Holdings use the screener regular-session quote every two minutes, with the reported delay. Pre/after-market chart lines can differ from the regular-session header price."/></div></>;
}

export function StocksPage() {
  const [stocks, saveStocks] = useLocalStorage('lifecalc.stocks', EMPTY_STOCKS, normalizeStocks);
  const [portfolio] = useLocalStorage('lifecalc.stockPortfolio', EMPTY_PORTFOLIO, normalizeStockPortfolio);
  const [market, setMarket] = useState<StockMarket>('US');
  const [selected, setSelected] = useState('NASDAQ:AAPL');
  const [chartMode, setChartMode] = useState<'live' | 'tradingview'>('live');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(false);
  const [exchange, setExchange] = useState('NASDAQ');
  const [ticker, setTicker] = useState('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const watchlistScrollerRef = useRef<HTMLUListElement>(null);
  const detailPanelRef = useRef<HTMLElement>(null);
  const panState = useRef<{ active: boolean; pointerId: number; startX: number; startScrollLeft: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [panning, setPanning] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [alertTarget, setAlertTarget] = useState<WatchedStock | null>(null);
  const [alertBuyDraft, setAlertBuyDraft] = useState('');
  const [alertSellDraft, setAlertSellDraft] = useState('');
  const [alertNotesDraft, setAlertNotesDraft] = useState('');
  const [arrangeDraft, setArrangeDraft] = useState<WatchedStock[]>([]);
  const [dragSymbol, setDragSymbol] = useState<string | null>(null);
  const [dropSymbol, setDropSymbol] = useState<string | null>(null);
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false });
  const visible = stocks.filter(s => s.market === market && `${s.symbol} ${s.name}`.toLowerCase().includes(search.toLowerCase()));
  const activeSymbol = market === 'US' ? (selected.startsWith('MYX:') ? 'NASDAQ:AAPL' : selected) : (selected.startsWith('MYX:') ? selected : null);
  const activeStock = stocks.find(s => s.symbol === activeSymbol);

  const measureWatchlistScroll = () => {
    const el = watchlistScrollerRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setScrollEdges(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  const scrollWatchlist = (direction: -1 | 1) => {
    const el = watchlistScrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: direction < 0 ? 0 : el.scrollWidth, behavior: 'smooth' });
  };

  const openArrangeDrawer = () => {
    setArrangeDraft(stocks.filter(s => s.market === market));
    setDragSymbol(null);
    setDropSymbol(null);
    setArranging(true);
  };

  const reorderDraft = (fromSymbol: string, toSymbol: string) => {
    if (!fromSymbol || !toSymbol || fromSymbol === toSymbol) return;
    setArrangeDraft(current => {
      const fromIndex = current.findIndex(s => s.symbol === fromSymbol);
      const toIndex = current.findIndex(s => s.symbol === toSymbol);
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return current;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const moveDraftBy = (index: number, delta: -1 | 1) => {
    setArrangeDraft(current => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  useEffect(() => {
    measureWatchlistScroll();
    const el = watchlistScrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measureWatchlistScroll);
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible.length, market]);

  const watchlistQuoteSymbols = useMemo(() => {
    const canFetchQuote = (sym: string) => market === 'US' ? isPositionSymbol(sym) && !sym.startsWith('MYX:') : isNumericBursaSymbol(sym);
    const candidates = [
      ...(activeSymbol && canFetchQuote(activeSymbol) ? [activeSymbol] : []),
      ...visible.map(s => s.symbol).filter(canFetchQuote),
    ];
    return [...new Set(candidates)].slice(0, 12).sort().join(',');
  }, [activeSymbol, visible, market]);

  const { quotes: watchQuotes, loading: watchLoading, refresh: refreshWatchQuotes } = useStockQuotes(watchlistQuoteSymbols);
  const activeQuote = activeSymbol ? watchQuotes[activeSymbol] : undefined;

  const triggeredAlerts = useMemo(() => {
    return visible
      .map(stock => {
        const q = watchQuotes[stock.symbol];
        const hit = evaluateWatchlistAlert(stock, q?.price);
        return hit && q ? { stock, hit, price: q.price } : null;
      })
      .filter((item): item is { stock: WatchedStock; hit: 'buy-hit' | 'sell-hit'; price: number } => item !== null);
  }, [visible, watchQuotes]);

  const openAlertEditor = (stock: WatchedStock) => {
    setAlertTarget(stock);
    setAlertBuyDraft(stock.targetBuy !== undefined ? String(stock.targetBuy) : '');
    setAlertSellDraft(stock.targetSell !== undefined ? String(stock.targetSell) : '');
    setAlertNotesDraft(stock.notes ?? '');
    setMessage('');
  };

  const heldUsSymbols = useMemo(
    () => portfolio.positions.map(p => p.symbol).filter(sym => !sym.startsWith('MYX:')),
    [portfolio.positions],
  );
  const watchedUsSymbols = useMemo(
    () => stocks.filter(s => s.market === 'US').map(s => s.symbol),
    [stocks],
  );

  const selectCalendarSymbol = (symbol: string) => {
    setMarket('US');
    setSelected(symbol);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    detailPanelRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  };

  return <div className="page-shell stocks-page">
    <PageHeader eyebrow="Markets" title="Stocks" description="Live US quotes, pre/after-market tracking, portfolio, charts, and market calendar." accent="green" control={<button className="ui-button ui-primary" onClick={() => { setExchange(market === 'MY' ? 'MYX' : 'NASDAQ'); setTicker(''); setName(''); setMessage(''); setEditing(true); }}><Plus size={16} aria-hidden="true" /><span>Add to watchlist</span></button>} />
    <div className="stocks-toolbar"><div className="stocks-markets" role="group" aria-label="Stock market">{(['US', 'MY'] as const).map(m => <button key={m} className="ui-button ui-secondary" aria-pressed={market === m} onClick={() => { setMarket(m); setSearch(''); }}>{m === 'US' ? 'US stocks · USD' : 'Malaysia · MYR'}</button>)}</div><label className="stocks-search">Filter watchlist<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or ticker" /></label></div>
    <StockPortfolio market={market} onSelectSymbol={setSelected} />
    <p role="status" className="stocks-status">{message}</p>
    {triggeredAlerts.length > 0 && (
      <section className="stock-alerts-banner" aria-label="Triggered price alerts">
        <div className="stock-alerts-banner-head">
          <Bell size={15} aria-hidden="true" />
          <strong>
            {triggeredAlerts.length} price {triggeredAlerts.length === 1 ? 'target' : 'targets'} reached
          </strong>
        </div>
        <div className="stock-alerts-chips">
          {triggeredAlerts.map(({ stock, hit, price }) => (
            <button
              key={stock.symbol}
              type="button"
              className={`stock-alert-chip is-${hit}`}
              onClick={() => setSelected(stock.symbol)}
            >
              <span>{stock.symbol.split(':')[1] ?? stock.symbol}</span>
              <span>{hit === 'buy-hit' ? 'Buy zone' : 'Sell zone'}</span>
              <strong>{fmtPrice(price, stock.symbol)}</strong>
            </button>
          ))}
        </div>
      </section>
    )}
    <div className="stocks-layout"><section className="stocks-panel stocks-watchlist-panel" aria-label="Watchlist">
      <div className="stocks-watchlist-head">
        <h2>Watchlist <span className="stock-count">{visible.length}</span></h2>
        <button type="button" className="ui-icon-button stocks-arrange-btn" aria-label="Arrange watchlist" title="Arrange watchlist" disabled={!stocks.some(s => s.market === market)} onClick={openArrangeDrawer}><MoreHorizontal size={16} aria-hidden="true" /></button>
      </div>
      {visible.length ? <div className={`stocks-list-scroll-wrap${scrollEdges.left ? ' has-left-fade' : ''}${scrollEdges.right ? ' has-right-fade' : ''}`}>
        {scrollEdges.left ? <button type="button" className="stocks-scroll-btn is-left" aria-label="Scroll watchlist left" onClick={() => scrollWatchlist(-1)}><ChevronLeft size={16} aria-hidden="true" /></button> : null}
        <ul
          ref={watchlistScrollerRef}
          onScroll={measureWatchlistScroll}
          onWheel={event => {
            const el = event.currentTarget;
            if (el.scrollWidth <= el.clientWidth) return;
            if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
              el.scrollLeft += event.deltaY;
            }
          }}
          onPointerDown={event => {
            if (event.button !== 0) return;
            panState.current = { active: true, pointerId: event.pointerId, startX: event.clientX, startScrollLeft: event.currentTarget.scrollLeft, moved: false };
          }}
          onPointerMove={event => {
            const state = panState.current;
            if (!state?.active || state.pointerId !== event.pointerId) return;
            const dx = event.clientX - state.startX;
            if (!state.moved && Math.abs(dx) > 5) {
              state.moved = true;
              setPanning(true);
              event.currentTarget.setPointerCapture(event.pointerId);
            }
            if (state.moved) {
              event.currentTarget.scrollLeft = state.startScrollLeft - dx;
            }
          }}
          onPointerUp={event => {
            const state = panState.current;
            if (!state || state.pointerId !== event.pointerId) return;
            if (state.moved) suppressClick.current = true;
            panState.current = null;
            setPanning(false);
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            panState.current = null;
            setPanning(false);
          }}
          onClickCapture={event => {
            if (suppressClick.current) {
              suppressClick.current = false;
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          className={`stocks-list${panning ? ' is-panning' : ''}`}
        >{visible.map(stock => {
        const q = watchQuotes[stock.symbol];
        const chg = quoteDayChange(q);
        const displayPrice = q?.price;
        const extTag = q?.session === 'pre-market' ? 'Pre' : q?.session === 'after-hours' ? 'Post' : null;
        const alertHit = evaluateWatchlistAlert(stock, displayPrice);
        return <li key={stock.symbol} className="stocks-card-item" data-active={activeSymbol === stock.symbol || undefined}>
          <button className="stocks-pick" aria-pressed={activeSymbol === stock.symbol} onClick={() => setSelected(stock.symbol)}>
            <span className="stocks-pick-left">
              <StockLogo symbol={stock.symbol} name={stock.name} size="md" />
              <span className="stocks-pick-info">
                <strong title={stock.name || stock.symbol.split(':')[1]}>{stock.name || stock.symbol.split(':')[1]}</strong>
                <small>
                  {stock.symbol.split(':')[1]} · {stock.symbol.split(':')[0]}
                  {portfolio.positions.some(p=>p.symbol===stock.symbol)&&<em className="stock-owned-badge">持有</em>}
                  {alertHit&&<em className={`stock-alert-mini is-${alertHit}`}>{alertHit==='buy-hit'?'Buy':'Sell'}</em>}
                </small>
              </span>
            </span>
            {displayPrice !== undefined ? <span className="stocks-pick-quote">
              <strong>{fmtPrice(displayPrice, stock.symbol)}</strong>
              <small className={chg ? (chg.diff >= 0 ? 'stock-profit' : 'stock-loss') : undefined}>
                {chg ? `${chg.diff >= 0 ? '+' : '−'}${Math.abs(chg.pct).toFixed(2)}%` : '—'}
                {extTag ? <em className="stock-mini-ext">{extTag}</em> : null}
              </small>
            </span> : null}
          </button>
        </li>;
      })}</ul>
        {scrollEdges.right ? <button type="button" className="stocks-scroll-btn is-right" aria-label="Scroll watchlist right" onClick={() => scrollWatchlist(1)}><ChevronRight size={16} aria-hidden="true" /></button> : null}
      </div> : <p className="ui-empty-state">{search ? 'No matching stocks.' : 'No saved stocks in this market. Add a stock to start your watchlist.'}</p>}
    </section><section ref={detailPanelRef} className="stocks-panel stocks-detail-panel" aria-label="Stock details">
      {market === 'US' && activeSymbol ? activeSymbol==='SP:SPX'?<div className="stocks-malaysia"><p>S&P 500 Index · SPX</p><p>TradingView restricts this symbol in external widgets. Open the index on TradingView to view its chart and value.</p><a className="ui-button ui-primary" href={stockUrl(activeSymbol)} target="_blank" rel="noopener noreferrer"><span>View S&P 500 on TradingView</span><ExternalLink size={16} aria-hidden="true"/></a><p className="ui-description">SPX is an index measured in points, not a stock price. Its cash index follows the regular US session; it does not have a stock-style pre-market quote.</p></div>:<>
        <StockLiveHeader
          symbol={activeSymbol}
          name={activeStock?.name}
          quote={activeQuote}
          loading={watchLoading}
          chartMode={chartMode}
          onChartMode={setChartMode}
          onRefresh={refreshWatchQuotes}
          watchedStock={activeStock}
          onOpenAlert={activeStock ? () => openAlertEditor(activeStock) : undefined}
        />
        {chartMode === 'live' ? (
          <>
            <StockIntradayChart quote={activeQuote} />
            <div className="stocks-source">
              <a href={stockUrl(activeSymbol)} target="_blank" rel="noopener noreferrer">Open full chart on TradingView ↗</a>
              <InfoTooltip label="Live quote data information" explanation="US live quotes and 1-minute Pre/Regular/After-hours intraday bars come from Yahoo Finance (30s auto-refresh while visible), with TradingView screener fallback. Switch to TradingView for multi-month charts and technical indicators." />
            </div>
          </>
        ) : (
          <StockChart key={activeSymbol} symbol={activeSymbol} />
        )}
      </> : <div className="stocks-malaysia">
        {activeSymbol && isNumericBursaSymbol(activeSymbol) ? (
          <StockLiveHeader
            symbol={activeSymbol}
            name={activeStock?.name}
            quote={activeQuote}
            loading={watchLoading}
            chartMode="live"
            onChartMode={() => {}}
            onRefresh={refreshWatchQuotes}
            showChartSwitch={false}
            watchedStock={activeStock}
            onOpenAlert={activeStock ? () => openAlertEditor(activeStock) : undefined}
          />
        ) : null}
        <p>
          {activeSymbol && isNumericBursaSymbol(activeSymbol)
            ? 'Numeric Bursa Malaysia tickers (e.g. MYX:1155) load delayed Yahoo Finance quotes automatically. Open TradingView for interactive charts.'
            : 'Use a numeric Bursa code (e.g. MYX:1155 for Maybank) for inline delayed quotes, or open TradingView for name-based tickers.'}
        </p>
        {activeSymbol ? (
          <div className="stocks-malaysia-actions">
            <a className="ui-button ui-primary" href={stockUrl(activeSymbol)} target="_blank" rel="noopener noreferrer"><span>View {activeSymbol} on TradingView</span><ExternalLink size={16} aria-hidden="true" /></a>
            {activeStock && !isNumericBursaSymbol(activeSymbol) ? (
              <button type="button" className="ui-button ui-secondary" onClick={() => openAlertEditor(activeStock)}>
                <Bell size={14} aria-hidden="true" />
                <span>Price targets &amp; notes</span>
              </button>
            ) : null}
          </div>
        ) : <p className="ui-empty-state">Select a saved Malaysian stock, or add one using its Bursa numeric code (e.g. MYX:1155) or TradingView ticker.</p>}
        <a href="https://www.tradingview.com/markets/stocks-malaysia/" target="_blank" rel="noopener noreferrer">Browse Malaysian stocks on TradingView ↗</a>
      </div>}
    </section></div>
    <StockMarketCalendar
      heldSymbols={heldUsSymbols}
      watchedSymbols={watchedUsSymbols}
      onSelectSymbol={selectCalendarSymbol}
    />
    <AppDrawer open={arranging} title="Arrange watchlist" onClose={() => setArranging(false)} busy={busy} footer={<DrawerActions onCancel={() => setArranging(false)} busy={busy} label="Save order" />} onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      try {
        const ok = await saveStocks(current => {
          const otherMarket = current.filter(s => s.market !== market);
          return market === 'US' ? [...arrangeDraft, ...otherMarket] : [...otherMarket, ...arrangeDraft];
        });
        if (ok) {
          if (selected && !arrangeDraft.some(s => s.symbol === selected) && market === 'US') {
            setSelected(arrangeDraft[0]?.symbol ?? 'NASDAQ:AAPL');
          }
          setArranging(false);
          setMessage('Watchlist order saved.');
        } else setMessage('Could not save. Please retry.');
      } catch {
        setMessage('Could not save. Please retry.');
      } finally {
        setBusy(false);
      }
    }}>
      <p className="ui-description">Drag items or use the arrows to rearrange your {market === 'US' ? 'US' : 'Malaysia'} watchlist.</p>
      {arrangeDraft.length ? (
        <ul className="stocks-arrange-list">
          {arrangeDraft.map((stock, index) => (
            <li
              key={stock.symbol}
              draggable
              className={`stocks-arrange-row${dragSymbol === stock.symbol ? ' is-dragging' : ''}${dropSymbol === stock.symbol && dragSymbol && dragSymbol !== stock.symbol ? ' is-drop-target' : ''}`}
              onDragStart={event => {
                setDragSymbol(stock.symbol);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', stock.symbol);
              }}
              onDragEnd={() => {
                setDragSymbol(null);
                setDropSymbol(null);
              }}
              onDragOver={event => {
                if (!dragSymbol || dragSymbol === stock.symbol) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (dropSymbol !== stock.symbol) setDropSymbol(stock.symbol);
              }}
              onDragLeave={() => {
                if (dropSymbol === stock.symbol) setDropSymbol(null);
              }}
              onDrop={event => {
                event.preventDefault();
                const from = dragSymbol ?? event.dataTransfer.getData('text/plain');
                setDragSymbol(null);
                setDropSymbol(null);
                if (from && from !== stock.symbol) reorderDraft(from, stock.symbol);
              }}
            >
              <span className="stocks-arrange-grip" aria-hidden="true"><GripVertical size={15} /></span>
              <StockLogo symbol={stock.symbol} name={stock.name} size="sm" />
              <span className="stocks-arrange-info">
                <strong>{stock.name || stock.symbol.split(':')[1]}</strong>
                <small>{stock.symbol}</small>
              </span>
              <span className="stocks-arrange-actions">
                <button type="button" className="ui-icon-button" aria-label={`Move ${stock.symbol} up`} disabled={index === 0} onClick={() => moveDraftBy(index, -1)}><ArrowUp size={14} aria-hidden="true" /></button>
                <button type="button" className="ui-icon-button" aria-label={`Move ${stock.symbol} down`} disabled={index === arrangeDraft.length - 1} onClick={() => moveDraftBy(index, 1)}><ArrowDown size={14} aria-hidden="true" /></button>
                <button type="button" className="ui-icon-button stocks-arrange-remove" aria-label={`Remove ${stock.symbol}`} onClick={() => setArrangeDraft(current => current.filter(item => item.symbol !== stock.symbol))}><Trash2 size={14} aria-hidden="true" /></button>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="ui-empty-state">No stocks left in this market. Save to apply or cancel to keep your list.</p>}
    </AppDrawer>
    <AppDrawer
      open={alertTarget !== null}
      title={alertTarget ? `Price targets for ${alertTarget.symbol.split(':')[1] ?? alertTarget.symbol}` : 'Price targets'}
      subtitle="Highlight this stock when a live quote reaches your buy or sell zone."
      onClose={() => setAlertTarget(null)}
      busy={busy}
      footer={<DrawerActions onCancel={() => setAlertTarget(null)} busy={busy} label="Save targets" />}
      onSubmit={async event => {
        event.preventDefault();
        if (!alertTarget) return;
        const buyVal = alertBuyDraft.trim() === '' ? undefined : Number(alertBuyDraft);
        const sellVal = alertSellDraft.trim() === '' ? undefined : Number(alertSellDraft);
        if ((buyVal !== undefined && (!Number.isFinite(buyVal) || buyVal <= 0)) || (sellVal !== undefined && (!Number.isFinite(sellVal) || sellVal <= 0))) {
          setMessage('Target prices must be positive numbers or blank.');
          return;
        }
        setBusy(true);
        try {
          const ok = await saveStocks(current =>
            current.map(s => {
              if (s.symbol !== alertTarget.symbol) return s;
              const next: WatchedStock = { symbol: s.symbol, name: s.name, market: s.market };
              if (buyVal !== undefined) next.targetBuy = buyVal;
              if (sellVal !== undefined) next.targetSell = sellVal;
              if (alertNotesDraft.trim()) next.notes = alertNotesDraft.trim().slice(0, 200);
              return next;
            }),
          );
          if (ok) {
            setAlertTarget(null);
            setMessage(`Updated price targets for ${alertTarget.symbol}.`);
          } else {
            setMessage('Could not save targets. Please retry.');
          }
        } finally {
          setBusy(false);
        }
      }}
    >
      {alertTarget && (
        <div className="ui-fields">
          <label htmlFor="stock-alert-buy">
            Target buy price ({alertTarget.market === 'MY' ? 'RM' : 'US$'})
            <input
              id="stock-alert-buy"
              type="number"
              min="0.0001"
              step="any"
              placeholder="Alert when price is at or below"
              value={alertBuyDraft}
              onChange={e => setAlertBuyDraft(e.currentTarget.value)}
            />
          </label>
          <label htmlFor="stock-alert-sell">
            Target sell price ({alertTarget.market === 'MY' ? 'RM' : 'US$'})
            <input
              id="stock-alert-sell"
              type="number"
              min="0.0001"
              step="any"
              placeholder="Alert when price is at or above"
              value={alertSellDraft}
              onChange={e => setAlertSellDraft(e.currentTarget.value)}
            />
          </label>
          <label htmlFor="stock-alert-notes">
            Watchlist note (optional)
            <input
              id="stock-alert-notes"
              type="text"
              maxLength={200}
              placeholder="e.g. Support level, earnings watch"
              value={alertNotesDraft}
              onChange={e => setAlertNotesDraft(e.currentTarget.value)}
            />
          </label>
        </div>
      )}
    </AppDrawer>
    <AppDrawer open={editing} title="Add to watchlist" onClose={() => setEditing(false)} busy={busy} footer={<DrawerActions onCancel={() => setEditing(false)} busy={busy} label="Add to watchlist" />} onSubmit={async event => {
      event.preventDefault(); const symbol = `${exchange}:${ticker.trim().toUpperCase()}`; const targetMarket = exchange === 'MYX' ? 'MY' : 'US';
      if (!validStockSymbol(symbol, targetMarket)) { setMessage('Enter a valid TradingView ticker, without the exchange prefix.'); return; }
      if (stocks.some(s => s.symbol === symbol)) { setMessage('This stock is already in your watchlist.'); return; }
      setBusy(true);
      try { const ok = await saveStocks(current => current.some(s => s.symbol === symbol) ? current : [...current, { symbol, market: targetMarket, name: name.trim() }]); if (ok) { setMarket(targetMarket); setSelected(symbol); setSearch(''); setEditing(false); setMessage(`${symbol} added.`); } else setMessage('Could not save. Please retry.'); }
      catch { setMessage('Could not save. Please retry.'); } finally { setBusy(false); }
    }}><div className="ui-fields"><label>Exchange<select value={exchange} onChange={e => setExchange(e.target.value)}><option value="NASDAQ">NASDAQ · US</option><option value="NYSE">NYSE · US</option><option value="AMEX">AMEX · US</option><option value="MYX">Bursa Malaysia · MYX</option><option value="SP">S&P indices · SP</option></select></label><label>Ticker<input required maxLength={25} value={ticker} onChange={e => setTicker(e.target.value)} placeholder={exchange === 'MYX' ? 'e.g. MAYBANK' : 'e.g. AAPL'} /></label><p className="ui-description">Use the TradingView ticker. For Malaysia, this may be a name such as MAYBANK rather than a numeric broker code. Adding saves your choice; it does not verify that the ticker exists.</p><label>Display name (optional)<input maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label><p role="status">{message}</p></div></AppDrawer>
  </div>;
}

