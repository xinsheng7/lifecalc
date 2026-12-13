import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowRightLeft, Plus, Receipt, RefreshCw, Trash2 } from 'lucide-react';
import { InfoTooltip } from '@/src/components/common/InfoTooltip';
import { StockActions } from './StockActions';
import { StockDcaPlanner } from './StockDcaPlanner';
import { StockEventDrawer } from './StockEventDrawer';
import { StockFinanceSyncDrawer } from './StockFinanceSyncDrawer';
import { StockLogo } from './StockLogo';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { useLocalStorage } from '@/src/hooks/useLocalStorage';
import { useStockQuotes } from '@/src/hooks/useStockQuotes';
import { calculatePortfolioFxBreakdown, EMPTY_PORTFOLIO, isPositionSymbol, normalizeStockPortfolio, multiplyShareCost, portfolioIntradayTrend, portfolioValue, positionCurrency, positionValue, removeStockEvent, summarizeStockEvents } from '@/src/state/stockPortfolio';
import type { StockCurrency, StockEventKind, StockFxMode, StockPosition } from '@/src/state/stockPortfolio';
import type { StockMarket } from '@/src/state/stocks';
import { ensureDailyExchangeRate, fetchLatestRateToMyr, getCachedExchangeRate } from '@/src/utils/exchangeRates';

const money = (v:number,currency:StockCurrency,precision=2) => `${currency==='USD'?'US$':'RM'}${v.toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:precision})}`;
const signed = (v:number,currency:StockCurrency) => `${v < 0 ? '−' : '+'}${money(Math.abs(v),currency)}`;
const percent = (v:number|null) => v === null ? '—' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}%`;
const time = (value:string) => new Intl.DateTimeFormat('en-MY',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(value))+' MYT';
const freshDraft = (market:StockMarket): StockPosition => ({symbol:market==='MY'?'MYX:':'NASDAQ:',quantity:0,averageCost:0,totalCost:0});
const quoteLabels = {'previous-close':'Previous close',delayed:'Delayed',live:'Live',stale:'Stale'};
const sessionLabels = {'pre-market':'Pre-market',regular:'Regular session','after-hours':'After-hours',closed:'Market closed'};
const updateClock = (value:string) => new Intl.DateTimeFormat('en-MY',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Kuala_Lumpur'}).format(new Date(value));

function PortfolioSparkline({ values, isGain }: { values: number[]; isGain: boolean }) {
  const baseId = useId();
  const gradientId = `${baseId}-fill`;
  const fadeGradientId = `${baseId}-fade`;
  const maskId = `${baseId}-mask`;
  if (values.length < 2) return null;
  const width = 360;
  const height = 84;
  const padX = 0;
  const padTop = 10;
  const padBottom = 6;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, Math.abs(max) * 0.002, 0.01);
  const coords = values.map((val, idx) => {
    const x = padX + (idx / (values.length - 1)) * (width - padX * 2);
    const y = padTop + ((max - val) / range) * (height - padTop - padBottom);
    return { x, y };
  });
  const linePath = coords.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${height} L${coords[0].x.toFixed(1)},${height} Z`;

  return (
    <div className={`stock-summary-sparkline ${isGain ? 'is-gain' : 'is-loss'}`} role="img" aria-label="Intraday portfolio profit and loss trend">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2={height} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.3" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={fadeGradientId} x1="0" y1="0" x2={width} y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="18%" stopColor="white" stopOpacity="0.65" />
            <stop offset="34%" stopColor="white" stopOpacity="1" />
            <stop offset="96%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0.85" />
          </linearGradient>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
            <rect x="0" y="0" width={width} height={height} fill={`url(#${fadeGradientId})`} />
          </mask>
        </defs>
        <g mask={`url(#${maskId})`}>
          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path d={linePath} className="stock-summary-sparkline-line" fill="none" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
    </div>
  );
}

export function StockPortfolio({market='US',filter='',onSelectSymbol}: {market?:StockMarket;filter?:string;onSelectSymbol?:(symbol:string)=>void}) {
  const [portfolio, savePortfolio] = useLocalStorage('lifecalc.stockPortfolio',EMPTY_PORTFOLIO,normalizeStockPortfolio);
  const [editor,setEditor] = useState(false),[original,setOriginal] = useState<string|null>(null);
  const [draft,setDraft] = useState<StockPosition>(()=>freshDraft(market));
  const [fx,setFx] = useState(4),[fxModeDraft,setFxModeDraft] = useState<StockFxMode>('live');
  const [costFxBaselineInput, setCostFxBaselineInput] = useState('');
  const [editingCostFx, setEditingCostFx] = useState(false);
  const [fxRefreshing,setFxRefreshing] = useState(false),[fxStatus,setFxStatus] = useState('');
  const [syncOpen,setSyncOpen] = useState(false);
  const [eventDrawer,setEventDrawer] = useState<{kind:StockEventKind;symbol:string;nonce:number}|null>(null);
  const [busy,setBusy] = useState(false),[message,setMessage] = useState('');
  const currency:StockCurrency=market==='MY'?'MYR':'USD';
  const fxMode:StockFxMode = portfolio.fxMode ?? 'live';

  useEffect(() => {
    if (currency !== 'USD' || fxMode === 'manual') return;
    const controller = new AbortController();
    let disposed = false;
    const applySnapshot = (snapshot: NonNullable<ReturnType<typeof getCachedExchangeRate>>) => {
      if (disposed) return;
      void savePortfolio(current => {
        if ((current.fxMode ?? 'live') === 'manual') return current;
        if (current.referenceUsdMyr === snapshot.rateToMyr && current.fxRateDate === snapshot.rateDate && current.fxMode === 'live') return current;
        return {
          ...current,
          referenceUsdMyr: snapshot.rateToMyr,
          fxMode: 'live',
          fxRateDate: snapshot.rateDate,
          fxSource: snapshot.source,
          fxUpdatedAt: snapshot.fetchedAt,
        };
      });
    };
    const cached = getCachedExchangeRate('USD');
    if (cached && (!portfolio.fxUpdatedAt || portfolio.fxMode === undefined)) {
      applySnapshot(cached);
    }
    void ensureDailyExchangeRate('USD', controller.signal)
      .then(snapshot => { if (snapshot) applySnapshot(snapshot); })
      .catch(() => { /* Preserve existing saved rate while offline. */ });
    return () => { disposed = true; controller.abort(); };
  }, [currency, fxMode, portfolio.fxMode, portfolio.fxUpdatedAt, savePortfolio]);

  async function syncLiveFx() {
    if (fxRefreshing) return;
    setFxRefreshing(true);
    setFxStatus('Checking BNM / Frankfurter…');
    try {
      const snapshot = await fetchLatestRateToMyr('USD');
      await savePortfolio(current => ({
        ...current,
        referenceUsdMyr: snapshot.rateToMyr,
        fxMode: 'live',
        fxRateDate: snapshot.rateDate,
        fxSource: snapshot.source,
        fxUpdatedAt: snapshot.fetchedAt,
      }));
      setFxStatus(snapshot.stale ? `Saved rate US$1 = RM${snapshot.rateToMyr.toFixed(4)} (offline)` : `Live rate updated (${snapshot.rateDate})`);
    } catch {
      setFxStatus('Rate service unavailable · current rate kept');
    } finally {
      setFxRefreshing(false);
    }
  }

  function amount(value:number,precision=2,withSign=false,inlineSlot?:ReactNode) {
    const converted=multiplyShareCost(value,portfolio.referenceUsdMyr);
    return <span className="stock-money"><span className="stock-money-main"><span>{withSign?signed(value,currency):money(value,currency,precision)}</span>{inlineSlot}</span>{currency==='USD'&&<small className="stock-money-myr">≈ {withSign?signed(converted,'MYR'):money(converted,'MYR')}</small>}</span>;
  }
  const positions=portfolio.positions.filter(p=>positionCurrency(p.symbol)===currency);
  const quantityPrecision=Math.max(4,...positions.map(p=>(p.quantity.toLocaleString('en-US',{useGrouping:false,maximumFractionDigits:12}).split('.')[1]??'').length));
  const symbols=positions.map(p=>p.symbol).sort().join(',');
  const {quotes,errors,loading,refresh}=useStockQuotes(symbols);
  const total=portfolioValue(positions,quotes);
  const fxBreakdown = currency === 'USD'
    ? calculatePortfolioFxBreakdown(positions, quotes, portfolio.referenceUsdMyr, portfolio.costUsdMyr)
    : null;
  const trend=portfolioIntradayTrend(positions,quotes);
  const eventSummary=summarizeStockEvents(portfolio.events,currency);
  const filtered=positions.filter(p=>p.symbol.toLowerCase().includes(filter.toLowerCase()));
  const successful=positions.map(p=>quotes[p.symbol]?.lastSuccessAt).filter((s):s is string=>!!s&&Number.isFinite(Date.parse(s)));
  const oldestSuccess=successful.length?successful.sort()[0]:null;
  function open(position?:StockPosition) {setOriginal(position?.symbol??null);setDraft(position?{...position}:freshDraft(market));setFx(portfolio.referenceUsdMyr);setFxModeDraft(portfolio.fxMode??'live');setMessage('');setEditor(true);}
  async function remove(position:StockPosition){
    if(!window.confirm(`Remove ${position.symbol} from tracked holdings? This does not place a sell order or change Finance balances.`))return;
    try{const ok=await savePortfolio(current=>({...current,positions:current.positions.filter(p=>p.symbol!==position.symbol)}));setMessage(ok?'Holding removed.':'Save was not confirmed. Please retry.');}catch{setMessage('Could not remove holding. Please retry.');}
  }
  async function deleteEvent(eventId:string, eventSymbol:string){
    if(!window.confirm(`Remove this ${eventSymbol} log entry? Any linked Finance ledger entry stays untouched.`))return;
    try{const ok=await savePortfolio(current=>removeStockEvent(current,eventId));setMessage(ok?'Event entry removed.':'Could not update log.');}catch{setMessage('Could not remove event entry.');}
  }
  const marketValueMyr = total.value === null ? null : currency === 'USD' ? multiplyShareCost(total.value, portfolio.referenceUsdMyr) : total.value;
  const totalCostMyr = currency === 'USD' ? multiplyShareCost(total.cost ?? 0, portfolio.referenceUsdMyr) : (total.cost ?? 0);
  const summaryNote=total.missing?`${positions.length-total.missing}/${positions.length} priced · total unavailable`:total.stale?'Includes stale prices':positions.length?'Latest available quotes':'No holdings yet';
  const plBadge=total.profit!==null&&total.percent!==null?<span className={`stock-pl-badge ${total.profit>=0?'is-gain':'is-loss'}`}>{percent(total.percent)}</span>:null;
  const fxSummaryText = fxMode === 'manual'
    ? `US$1 = RM${portfolio.referenceUsdMyr.toFixed(4)} · Manual rate`
    : `US$1 = RM${portfolio.referenceUsdMyr.toFixed(4)} · ${portfolio.fxSource ?? 'BNM / Frankfurter'}${portfolio.fxRateDate ? ` (${portfolio.fxRateDate})` : ''}`;
  return <section className="stock-portfolio" aria-label="Moomoo holdings">
    <div className="stock-summary-region"><div className="stock-summary" aria-label={`${currency} portfolio summary`}>
      <div className="stock-summary-left">
        <div className="stock-summary-metric">
          <div className="stock-summary-label"><span>Total Market Value</span>{total.value===null||total.missing>0||total.stale>0?<small>{summaryNote}</small>:null}</div>
          <strong className="stock-summary-value stock-summary-hero-value">{total.value===null?'—':amount(total.value)}</strong>
        </div>
        <div className="stock-summary-metric stock-summary-cost">
          <div className="stock-summary-label"><span>Total Cost</span><small>{positions.length} holding{positions.length===1?'':'s'} · Recorded cost</small></div>
          <strong className="stock-summary-value stock-summary-cost-value">{amount(total.cost??0)}</strong>
        </div>
      </div>
      <div className="stock-summary-right">
        <div className="stock-summary-metric stock-summary-pl">
          <div className="stock-summary-label"><span>Total Profit / Loss</span>{total.profit===null?<small>{summaryNote}</small>:total.stale?<small>Stale valuation</small>:null}</div>
          <strong className={`stock-summary-value stock-summary-hero-value ${total.profit===null?'':total.profit>=0?'stock-profit':'stock-loss'}`}>{total.profit===null?'—':amount(total.profit,2,true,plBadge)}</strong>
        </div>
        <PortfolioSparkline values={trend} isGain={(total.profit??0)>=0} />
      </div>
    </div>
    {currency==='USD'&&<div className="stock-summary-footer stock-fx-bar">
      <div className="stock-fx-status" role="status">{fxStatus || fxSummaryText}</div>
      <div className="stock-refresh">
        <button type="button" className="stock-fx-sync-btn" disabled={fxRefreshing} onClick={() => void syncLiveFx()}>
          <RefreshCw size={12} className={fxRefreshing ? 'stock-spin' : undefined} aria-hidden="true" />
          <span>{fxRefreshing ? 'Syncing…' : 'Sync live USD/MYR'}</span>
        </button>
        <button
          type="button"
          className="stock-fx-sync-btn"
          onClick={() => {
            setCostFxBaselineInput(String(portfolio.costUsdMyr ?? portfolio.referenceUsdMyr));
            setEditingCostFx(v => !v);
          }}
        >
          <span>{portfolio.costUsdMyr ? `Avg buy FX RM${portfolio.costUsdMyr.toFixed(4)}` : 'Set purchase FX'}</span>
        </button>
        <InfoTooltip label="Reference exchange rate" className="stock-fx-note" trigger={<span>ⓘ Exchange rate</span>} explanation={<>当前汇率 US$1 = RM{portfolio.referenceUsdMyr.toFixed(4)}（{fxMode === 'manual' ? '手动固定汇率' : `${portfolio.fxSource ?? 'BNM via Frankfurter'}${portfolio.fxRateDate ? ` · ${portfolio.fxRateDate}` : ''}`}）。可在持仓编辑中切换手动汇率或点击同步。</>}/>
      </div>
    </div>}
    {currency==='USD'&&editingCostFx&&(
      <form
        className="stock-fx-baseline-form"
        onSubmit={async event => {
          event.preventDefault();
          const parsed = Number(costFxBaselineInput);
          if (costFxBaselineInput.trim() === '') {
            await savePortfolio(current => {
              const next = { ...current };
              delete next.costUsdMyr;
              return next;
            });
            setEditingCostFx(false);
            return;
          }
          if (!Number.isFinite(parsed) || parsed <= 0) return;
          await savePortfolio(current => ({ ...current, costUsdMyr: parsed }));
          setEditingCostFx(false);
        }}
      >
        <label htmlFor="stock-cost-fx-baseline">
          <span>Average purchase USD/MYR rate</span>
          <input
            id="stock-cost-fx-baseline"
            type="number"
            step="0.0001"
            min="0.0001"
            value={costFxBaselineInput}
            placeholder="e.g. 4.4500"
            onChange={e => setCostFxBaselineInput(e.currentTarget.value)}
          />
        </label>
        <button type="submit" className="ui-button ui-primary">Save</button>
        <button type="button" className="ui-button ui-secondary" onClick={() => setEditingCostFx(false)}>Cancel</button>
      </form>
    )}
    {currency==='USD'&&fxBreakdown&&(
      <dl className="stock-fx-breakdown" aria-label="Stock return versus USD/MYR currency impact">
        <div>
          <dt>Stock price P/L (MYR)</dt>
          <dd className={fxBreakdown.stockGainMyr >= 0 ? 'stock-profit' : 'stock-loss'}>
            {signed(fxBreakdown.stockGainMyr, 'MYR')}
          </dd>
          <small>At avg purchase FX RM{fxBreakdown.weightedPurchaseFx.toFixed(4)}</small>
        </div>
        <div>
          <dt>USD/MYR FX impact</dt>
          <dd className={fxBreakdown.fxImpactMyr >= 0 ? 'stock-profit' : 'stock-loss'}>
            {signed(fxBreakdown.fxImpactMyr, 'MYR')}
          </dd>
          <small>FX shift to RM{fxBreakdown.currentUsdMyr.toFixed(4)}</small>
        </div>
        <div>
          <dt>Net MYR P/L</dt>
          <dd className={fxBreakdown.totalPlMyr >= 0 ? 'stock-profit' : 'stock-loss'}>
            <strong>{signed(fxBreakdown.totalPlMyr, 'MYR')}</strong>
          </dd>
          <small>{fxBreakdown.coveredPositions} of {fxBreakdown.totalPositions} USD holdings</small>
        </div>
      </dl>
    )}</div>
    <div className="stocks-panel stock-holdings-panel">
      <div className="stock-portfolio-heading"><h2>Moomoo holdings <span className="stock-count">{positions.length}</span></h2><div className="stock-portfolio-actions"><div className="stock-refresh"><button type="button" className="ui-icon-button" aria-label="Refresh quotes" title="Refresh quotes" disabled={loading||!symbols} onClick={refresh}><RefreshCw size={16} aria-hidden="true"/></button><InfoTooltip label="Last quote update" className="stock-update-time" trigger={<span>{loading?'Updating…':oldestSuccess?updateClock(oldestSuccess)+' updated':'Not updated'}</span>} explanation={oldestSuccess?'Last successful fetch '+time(oldestSuccess):'No successful quote update yet'}/></div><button type="button" className="ui-button ui-secondary" onClick={()=>setEventDrawer({kind:'dividend',symbol:positions[0]?.symbol??'',nonce:Date.now()})}><Receipt size={15} aria-hidden="true"/><span>Log dividend / trade</span></button><button type="button" className="ui-button ui-secondary" disabled={marketValueMyr===null||!positions.length} title={marketValueMyr===null?'Price all holdings before syncing to Finance':'Update a Finance stock account with this market value'} onClick={()=>setSyncOpen(true)}><ArrowRightLeft size={15} aria-hidden="true"/><span>Sync to Finance</span></button><button type="button" className="ui-button ui-primary" onClick={()=>open()}><Plus size={16} aria-hidden="true"/><span>Add holding</span></button></div></div>
      {currency==='USD'&&<p className="ui-description">Yahoo Finance · Live 1m & Pre/Post · Auto-refresh 30s <InfoTooltip label="Portfolio quote source" explanation="US holdings use Yahoo Finance 1-minute quotes including Pre-market and After-hours sessions (auto-refreshed every 30 seconds while visible), with TradingView screener fallback if Yahoo is unavailable."/></p>}
      {(total.missing>0||total.stale>0||Object.keys(errors).length>0)&&<p role="status" className="stock-quote-notice">{Object.values(errors).find(e=>e.includes('HTML'))??(total.missing?`${total.missing} quote(s) unavailable. Portfolio totals are withheld.`:'Using last successful prices. Valuation may be out of date.')}{loading?' Checking quotes…':''}</p>}
      {message&&!editor&&<p role="status" className="ui-description">{message}</p>}
      {positions.length?<table className="stock-holdings-table"><caption className="sr-only">{currency} holdings. Summary covers all holdings in this currency, including rows hidden by the filter.</caption><thead><tr><th scope="col">Symbol</th><th scope="col">Quantity</th><th scope="col">Avg cost</th><th scope="col">Current price</th><th scope="col">Market value</th><th scope="col">Unrealized P/L</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{filtered.map(position=>{
        const quote=quotes[position.symbol],value=positionValue(position,quote);
        return <tr key={position.symbol} aria-label={`${position.symbol} holding`}>
          <th scope="row" className="stock-identity"><div className="stock-identity-row"><StockLogo symbol={position.symbol} size="sm" /><div className="stock-cell"><button className="stock-symbol-link" type="button" onClick={()=>onSelectSymbol?.(position.symbol)}>{position.symbol.split(':')[1]}</button><small>{position.symbol.split(':')[0]} · {currency}</small></div></div></th>
          <td data-label="Quantity"><div className="stock-cell">{position.quantity.toLocaleString('en-MY',{minimumFractionDigits:quantityPrecision,maximumFractionDigits:quantityPrecision})}</div></td>
          <td data-label="Avg cost"><div className="stock-cell">{money(position.averageCost,currency,6)}</div></td>
          <td data-label="Current price"><div className="stock-cell"><div className="stock-price-inline"><InfoTooltip label={`Quote details for ${position.symbol}`} className={`stock-quote-indicator ${!value?'stock-quote-unavailable':quote.status==='stale'?'stock-quote-stale':quote.status==='live'?'stock-quote-live':'stock-quote-delayed'}`} trigger={<span className="stock-status-dot" aria-hidden="true"/>} explanation={value?<>{quote.session?sessionLabels[quote.session]+' · ':''}{quoteLabels[quote.status??'delayed']}<br/>{quote.asOfKind==='provider-update'?'Provider update (not last trade)':'Price as of'} {quote.priceDate??time(quote.asOf)}<br/>{quote.source}{quote.staleReason?<><br/>{quote.staleReason}</>:null}</>:'No valid quote available; totals are withheld.'}/><span className="stock-price-number">{value?money(quote.price,currency,4):'—'}</span></div></div></td>
          <td data-label="Market value"><div className="stock-cell">{value?money(value.value,currency):'—'}</div></td>
          <td data-label="Unrealized P/L"><div className={`stock-cell ${value?value.profit>=0?'stock-profit':'stock-loss':''}`}><strong>{value?signed(value.profit,currency):'—'}</strong><small>{value?percent(value.percent):'Quote needed'}</small></div></td>
          <td className="stock-row-actions"><div className="stock-cell"><StockActions label={`Actions for ${position.symbol} holding`} actions={[{label:'Log dividend',accessibleLabel:`Log dividend for ${position.symbol}`,onSelect:()=>setEventDrawer({kind:'dividend',symbol:position.symbol,nonce:Date.now()})},{label:'Record sale',accessibleLabel:`Record sale for ${position.symbol}`,onSelect:()=>setEventDrawer({kind:'sell',symbol:position.symbol,nonce:Date.now()})},{label:'Edit holding',accessibleLabel:`Edit ${position.symbol} holding`,onSelect:()=>open(position)},{label:'Delete holding',accessibleLabel:`Delete ${position.symbol} holding`,onSelect:()=>void remove(position),danger:true}]}/></div></td>
        </tr>;
      })}</tbody></table>:<p className="ui-empty-state">No {currency} holdings. Add your quantity and recorded cost to start tracking.</p>}
      {!!positions.length&&!filtered.length&&<p className="ui-empty-state">No matching holdings. Summary still includes all {currency} holdings.</p>}
      {(eventSummary.events.length > 0 || eventSummary.totalDividends > 0 || eventSummary.sellCount > 0) && (
        <details className="stock-events-panel">
          <summary>
            <span>Dividends &amp; realized P/L log ({eventSummary.events.length})</span>
            <span className="stock-events-summary-pills">
              <span>Dividends +{money(eventSummary.totalDividends, currency)}</span>
              {eventSummary.sellCount > 0 && (
                <span className={eventSummary.totalRealizedPl >= 0 ? 'stock-profit' : 'stock-loss'}>
                  Realized P/L {signed(eventSummary.totalRealizedPl, currency)}
                </span>
              )}
            </span>
          </summary>
          <ul className="stock-events-list">
            {eventSummary.events.map(ev => (
              <li key={ev.id} className="stock-event-row">
                <div className="stock-event-row-left">
                  <span className={`stock-event-tag is-${ev.kind}`}>{ev.kind === 'sell' ? 'Sold' : ev.kind}</span>
                  <strong>{ev.symbol.split(':')[1] ?? ev.symbol}</strong>
                  <span>{ev.date}</span>
                  {ev.quantity !== undefined && <span>{ev.quantity} sh</span>}
                  {ev.note && <span>{ev.note}</span>}
                  {ev.financeRef && <span className="stock-event-finance-pill">Finance · RM{ev.financeRef.myrAmount.toFixed(2)}</span>}
                </div>
                <div className="stock-event-row-right">
                  {ev.kind === 'sell' && ev.realizedProfit !== undefined ? (
                    <strong className={ev.realizedProfit >= 0 ? 'stock-profit' : 'stock-loss'}>
                      P/L {signed(ev.realizedProfit, ev.currency)}
                    </strong>
                  ) : (
                    <strong className={ev.kind === 'dividend' ? 'stock-profit' : undefined}>
                      {ev.kind === 'dividend' ? `+${money(ev.amount, ev.currency)}` : money(ev.amount, ev.currency)}
                    </strong>
                  )}
                  <button
                    type="button"
                    className="ui-icon-button"
                    aria-label={`Delete ${ev.symbol} ${ev.kind} log entry`}
                    title="Delete log entry"
                    onClick={() => void deleteEvent(ev.id, ev.symbol)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <StockDcaPlanner
        currency={currency}
        positions={positions}
        quotes={quotes}
        portfolio={portfolio}
        onSavePortfolio={savePortfolio}
      />
      <details className="stock-portfolio-notes"><summary>Quote details & calculation assumptions</summary>
        <ul>{positions.map(p=>{const q=quotes[p.symbol];return <li key={p.symbol}><strong>{p.symbol}</strong> · Recorded cost {money(p.totalCost,currency)} · {q?`${q.source} · ${q.session?sessionLabels[q.session]+' · ':''}${quoteLabels[q.status??'delayed']} · ${q.asOfKind==='provider-update'?'Provider update (not last trade)':'Price as of'} ${q.priceDate?`${q.priceDate} (EOD; date only)`:time(q.asOf)} · Last successful fetch ${q.lastSuccessAt?time(q.lastSuccessAt):'Unknown'}${q.marketState?' · Now: '+sessionLabels[q.marketState]:''}`:'No valid quote'}{errors[p.symbol]?` · ${errors[p.symbol]}`:''}</li>;})}</ul>
        <p>Market value = quantity × latest valid price. Unrealized P/L = market value − recorded total cost; P/L % = P/L ÷ recorded cost. Fractional shares and saved costs are not rounded during calculation. Unrealized P/L excludes fees and dividends unless logged separately below. Complete totals are withheld if any price is missing.</p>
        <p>US holdings use TradingView screener regular-session prices, checked and cached for two minutes. This follows the widget header value, which may stay at the regular close during pre/after-market trading even while the graph moves. The reported delay appears with each price. Provider update time is not an exact last-trade timestamp. Pre/after-market references, when supplied, appear above the chart and are not used for this regular-session valuation. Malaysia retains its existing delayed / EOD caching. Stale means refresh failed or the data is old.</p>
        {currency==='USD'&&<p>MYR reference conversions use Bank Negara Malaysia rates via Frankfurter when live sync is active, or your manual rate if overridden. Syncing to Finance or posting a dividend/trade updates your Finance accounts only when you explicitly confirm it. USD and MYR holdings are never added together.</p>}
        <p>US snapshots use an unofficial public TradingView endpoint with no login or API key. Availability may change. Failed refreshes retain only the last successful TradingView price; US valuations do not silently switch to Yahoo. The embedded chart remains TradingView and has its own update schedule. Malaysian quotes keep their existing source.</p>
      </details>
    </div>
    <StockFinanceSyncDrawer
      key={syncOpen ? 'sync-open' : 'sync-closed'}
      open={syncOpen}
      currency={currency}
      marketValue={total.value}
      marketValueMyr={marketValueMyr}
      totalCostMyr={totalCostMyr}
      fxRate={portfolio.referenceUsdMyr}
      onClose={() => setSyncOpen(false)}
      onSynced={setMessage}
    />
    <StockEventDrawer
      key={eventDrawer ? `${eventDrawer.kind}:${eventDrawer.symbol}:${eventDrawer.nonce}` : 'event-closed'}
      open={eventDrawer !== null}
      currency={currency}
      positions={positions}
      fxRate={portfolio.referenceUsdMyr}
      initialKind={eventDrawer?.kind}
      initialSymbol={eventDrawer?.symbol}
      onClose={() => setEventDrawer(null)}
      onSaved={setMessage}
    />
    <AppDrawer open={editor} title={original?'Edit holding':'Add holding'} onClose={()=>setEditor(false)} busy={busy} footer={<DrawerActions busy={busy} onCancel={()=>setEditor(false)} label="Save holding"/>} onSubmit={async event=>{
      event.preventDefault();
      if(!isPositionSymbol(draft.symbol)||![draft.quantity,draft.averageCost,draft.totalCost,fx].every(Number.isFinite)||draft.quantity<=0||draft.averageCost<0||draft.totalCost<0||fx<=0){setMessage('Enter a valid symbol, positive quantity and reference FX rate, and non-negative costs.');return;}
      if(draft.costFxRate!==undefined&&(!Number.isFinite(draft.costFxRate)||draft.costFxRate<=0)){setMessage('Purchase USD/MYR rate must be a positive number.');return;}
      if(portfolio.positions.some(p=>p.symbol===draft.symbol&&p.symbol!==original)){setMessage('This holding already exists. Edit its saved quantity and cost.');return;}
      if(!original&&portfolio.positions.filter(p=>positionCurrency(p.symbol)===positionCurrency(draft.symbol)).length>=12){setMessage('A maximum of 12 holdings per currency can be refreshed at once.');return;}
      setBusy(true);
      try{const ok=await savePortfolio(current=>{
        if(current.positions.some(p=>p.symbol===draft.symbol&&p.symbol!==original))throw new Error('Duplicate');
        return {...current,referenceUsdMyr:fx,fxMode:fxModeDraft,positions:original?current.positions.map(p=>p.symbol===original?draft:p):[...current.positions,draft]};
      });if(ok){setEditor(false);setMessage('Holding saved.');}else setMessage('Save was not confirmed. Please retry.');}catch{setMessage('Could not save holding. Check for duplicate symbols and retry.');}finally{setBusy(false);}
    }}><div className="ui-fields"><label>TradingView symbol<input value={draft.symbol} required placeholder={market==='MY'?'MYX:1155':'NASDAQ:MU'} onChange={e=>setDraft({...draft,symbol:e.target.value.toUpperCase().trim()})}/></label><p className="ui-description">US: NASDAQ, NYSE or AMEX prefix. Malaysia quotes require the numeric Bursa code, e.g. MYX:1155; name-based watchlist links are still supported.</p><label>Shares<input type="number" step="any" min="0.000000000001" required value={Number.isFinite(draft.quantity)?draft.quantity:''} onChange={e=>setDraft({...draft,quantity:e.target.valueAsNumber})}/></label><label>Average cost per share ({positionCurrency(draft.symbol)})<input type="number" min="0" step="any" required value={Number.isFinite(draft.averageCost)?draft.averageCost:''} onChange={e=>setDraft({...draft,averageCost:e.target.valueAsNumber})}/></label><label>Recorded total cost ({positionCurrency(draft.symbol)})<input type="number" min="0" step="any" required value={Number.isFinite(draft.totalCost)?draft.totalCost:''} onChange={e=>setDraft({...draft,totalCost:e.target.valueAsNumber})}/></label><button type="button" className="ui-button ui-secondary" onClick={()=>setDraft({...draft,totalCost:multiplyShareCost(draft.quantity,draft.averageCost)})}>Use shares × average cost</button>{positionCurrency(draft.symbol)==='USD'&&<label>Avg purchase USD/MYR rate (optional)<input type="number" min="0.0001" step="0.0001" placeholder="e.g. 4.4500 for FX impact split" value={draft.costFxRate!==undefined&&Number.isFinite(draft.costFxRate)?draft.costFxRate:''} onChange={e=>{const val=e.target.value.trim();setDraft({...draft,costFxRate:val===''?undefined:Number(val)});}}/></label>}<p className="ui-description">Use the broker's recorded total cost when available. Saving holdings here does not post a trade or change Finance accounts; use Sync to Finance when ready.</p><label className="stock-checkbox-field"><input type="checkbox" checked={fxModeDraft==='live'} onChange={e=>{const nextMode=e.target.checked?'live':'manual';setFxModeDraft(nextMode);if(nextMode==='live'){const cached=getCachedExchangeRate('USD');if(cached)setFx(cached.rateToMyr);}}}/><span>Use live BNM / Frankfurter USD/MYR rate</span></label><label>Reference MYR per USD<input type="number" min="0.000001" step="any" required value={Number.isFinite(fx)?fx:''} onChange={e=>{setFxModeDraft('manual');setFx(e.target.valueAsNumber);}}/></label><p role="status">{message}</p></div></AppDrawer>
  </section>;
}
