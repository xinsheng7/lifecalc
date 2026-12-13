import type { PositionQuote, StockCurrency, StockIntradayPoint, StockSession, StockSessionWindow } from '../state/stockPortfolio.ts';

export interface StockQuoteStore { get(symbol: string): Promise<PositionQuote | null>; set(symbol: string, quote: PositionQuote): Promise<void> }
export interface StockQuoteDiagnostic { event: string; provider?: string; symbol?: string; code: string; status?: number; retryAfter?: string }
interface StockQuoteOptions { fetcher?: typeof fetch; now?: () => number; store?: StockQuoteStore; log?: (entry: StockQuoteDiagnostic) => void; alphaVantageApiKey?: string; usProvider?:'yahoo'|'tradingview' }
class StockProviderError extends Error {
  constructor(readonly code: string, readonly status?: number, readonly retryAfter?: string) { super(code); }
}
const stockQuoteDay = 86400000;
/** Session boundaries come from the provider, including US daylight-saving changes. */
export function yahooSessionWindows(result: {meta?: {currentTradingPeriod?: unknown;tradingPeriods?:unknown}; tradingPeriods?: unknown}): StockSessionWindow[] {
  const windows: StockSessionWindow[]=[];
  function add(value:unknown,session:StockSession) {
    if(Array.isArray(value)){value.forEach(item=>add(item,session));return;}
    if(!value||typeof value!=='object')return;
    const period=value as {start?:number;end?:number};
    if(typeof period.start==='number'&&typeof period.end==='number'&&Number.isFinite(period.start)&&Number.isFinite(period.end)&&period.start<period.end&&!windows.some(w=>w.session===session&&w.start===period.start&&w.end===period.end))windows.push({session,start:period.start,end:period.end});
  }
  for(const data of [result.meta?.currentTradingPeriod,result.meta?.tradingPeriods,result.tradingPeriods])if(data&&typeof data==='object'){
    const record=data as Record<string,unknown>;
    add(record.pre,'pre-market');add(record.regular,'regular');add(record.post,'after-hours');
  }
  return windows;
}
export function normalizeQuoteSymbol(input: string) {
  const symbol=input.trim().toUpperCase();
  if (!/^(NASDAQ|NYSE|AMEX|MYX):[A-Z0-9][A-Z0-9.-]{0,24}$/.test(symbol)) throw new StockProviderError('INVALID_SYMBOL');
  const [exchange,ticker]=symbol.split(':');
  if (exchange==='MYX' && !/^\d{4,5}$/.test(ticker)) throw new StockProviderError('BURSA_NUMERIC_CODE_REQUIRED');
  return { symbol, ticker:exchange==='MYX'?`${ticker}.KL`:ticker.replaceAll('.','-'), currency:(exchange==='MYX'?'MYR':'USD') as StockCurrency };
}
export function isStoredStockQuote(value: unknown, symbol: string, now: number): value is PositionQuote {
  if(!value||typeof value!=='object')return false;
  const q=value as PositionQuote;
  return q.symbol===symbol && q.currency===(symbol.startsWith('MYX:')?'MYR':'USD') && Number.isFinite(q.price) && q.price>0 && Number.isFinite(Date.parse(q.asOf)) && Date.parse(q.asOf)<=now+300000 && Number.isFinite(Date.parse(q.lastSuccessAt??'')) && Date.parse(q.lastSuccessAt!)<=now+300000 && ['live','delayed','previous-close'].includes(q.priceType??'') && typeof q.source==='string';
}
export function createStockQuoteService(options: StockQuoteOptions = {}) {
  const fetcher=options.fetcher??fetch, now=options.now??Date.now;
  const log=options.log??(entry=>console.warn('[stock-quotes]',JSON.stringify(entry)));
  const cache=new Map<string,PositionQuote>(), nextTry=new Map<string,number>(), inFlight=new Map<string,Promise<PositionQuote>>();
  let alphaUsed=0,alphaDay='',alphaBlockedUntil=0;
  const alphaCache=new Map<string,PositionQuote>();
  const setBounded=<K,V>(map:Map<K,V>,key:K,value:V,max=250)=>{if(!map.has(key)&&map.size>=max){const oldest=map.keys().next().value;if(oldest!==undefined)map.delete(oldest);}map.set(key,value);};
  const usesTradingView=(symbol:string)=>options.usProvider==='tradingview'&&!symbol.startsWith('MYX:');
  async function tradingView(mapped:ReturnType<typeof normalizeQuoteSymbol>):Promise<PositionQuote> {
    const response=await fetcher('https://scanner.tradingview.com/america/scan',{
      method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},signal:AbortSignal.timeout(10000),
      body:JSON.stringify({symbols:{tickers:[mapped.symbol],query:{types:[]}},columns:['close','currency','update_mode','last_bar_update_time','current_session','premarket_close','premarket_time','postmarket_close','postmarket_time']}),
    });
    if(!response.ok)throw new StockProviderError(response.status===429?'RATE_LIMITED':response.status===401||response.status===403?'AUTH_OR_ACCESS_DENIED':'UPSTREAM_HTTP',response.status);
    if(!response.headers.get('content-type')?.includes('json'))throw new StockProviderError('NON_JSON_RESPONSE');
    const data=await response.json();
    const rows=data?.data;
    if(!Array.isArray(rows)||rows.length!==1||rows[0]?.s!==mapped.symbol||!Array.isArray(rows[0]?.d))throw new StockProviderError('SYMBOL_NOT_SUPPORTED');
    const [price,currency,mode,updatedAt,currentSession,prePrice,preTime,postPrice,postTime]=rows[0].d;
    if(currency!=='USD')throw new StockProviderError('SYMBOL_OR_CURRENCY_MISMATCH');
    if(typeof price!=='number'||!Number.isFinite(price)||price<=0||typeof updatedAt!=='number'||!Number.isFinite(updatedAt)||updatedAt<Date.UTC(2000,0,1)/1000||updatedAt*1000>now()+300000)throw new StockProviderError('INVALID_PRICE_OR_TIME');
    const match=typeof mode==='string'?/^delayed_streaming_(\d+)$/.exec(mode):null;
    const delaySeconds=mode==='streaming'?0:match?Number(match[1]):null;
    if(delaySeconds===null||!Number.isSafeInteger(delaySeconds)||delaySeconds<0||delaySeconds>86400)throw new StockProviderError('UNKNOWN_QUOTE_DELAY');
    const marketState=currentSession==='market'?'regular':currentSession==='premarket'?'pre-market':currentSession==='postmarket'?'after-hours':currentSession==='out_of_session'?'closed':undefined;
    // `close` matches the regular-session quote shown in the widget header. An
    // extended-session chart can move while that header still shows regular close.
    // last_bar_update_time is a provider update, NOT an exact last-trade timestamp.
    const quote:PositionQuote={symbol:mapped.symbol,price,currency:'USD',asOf:new Date(updatedAt*1000).toISOString(),asOfKind:'provider-update',delaySeconds,
      source:`TradingView screener · ${delaySeconds?`${delaySeconds/60}m delayed`:'streaming'}`,session:'regular',marketState,
      priceType:marketState&&marketState!=='regular'?'previous-close':delaySeconds||now()-updatedAt*1000>60000?'delayed':'live',lastSuccessAt:new Date(now()).toISOString()};
    const extendedSession=marketState==='pre-market'||marketState==='after-hours'?marketState:undefined;
    const extendedPrice=marketState==='pre-market'?prePrice:postPrice,sessionStart=marketState==='pre-market'?preTime:postTime;
    if(extendedSession&&typeof extendedPrice==='number'&&Number.isFinite(extendedPrice)&&extendedPrice>0&&typeof sessionStart==='number'&&Number.isFinite(sessionStart)&&sessionStart*1000<=now()&&now()-sessionStart*1000<stockQuoteDay){
      quote.extendedQuote={price:extendedPrice,session:extendedSession,sessionStart:new Date(sessionStart*1000).toISOString()};
    }
    return quote;
  }
  async function json(url:string,provider:string,symbol:string) {
    try {
      const response=await fetcher(url,{signal:AbortSignal.timeout(10000),headers:{Accept:'application/json'}});
      if(!response.ok)throw new StockProviderError(response.status===429?'RATE_LIMITED':response.status===401||response.status===403?'AUTH_OR_ACCESS_DENIED':'UPSTREAM_HTTP',response.status,response.headers.get('retry-after')??undefined);
      if(!response.headers.get('content-type')?.includes('json'))throw new StockProviderError('NON_JSON_RESPONSE',response.status);
      return await response.json();
    } catch(error) {
      const safe=error instanceof StockProviderError?error:new StockProviderError(error instanceof Error && ['TimeoutError','AbortError'].includes(error.name)?'TIMEOUT':'NETWORK_OR_PARSE_ERROR');
      // Never log the URL, headers, response body or arbitrary error.message (may contain credentials).
      log({event:'provider_failure',provider,symbol,code:safe.code,status:safe.status,retryAfter:safe.retryAfter});throw safe;
    }
  }
  async function yahoo(mapped: ReturnType<typeof normalizeQuoteSymbol>,host:string): Promise<PositionQuote> {
    const extended=mapped.currency==='USD';
    const query=extended?'interval=1m&range=1d&includePrePost=true':'interval=1d&range=5d';
    const data=await json(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(mapped.ticker)}?${query}`,host,mapped.symbol);
    const result=data?.chart?.result?.[0],meta=result?.meta;
    if(data?.chart?.error)throw new StockProviderError('SYMBOL_NOT_SUPPORTED');
    if(!meta||meta.symbol!==mapped.ticker||meta.currency!==mapped.currency)throw new StockProviderError('SYMBOL_OR_CURRENCY_MISMATCH');
    if(typeof meta.regularMarketPrice!=='number'||typeof meta.regularMarketTime!=='number'||meta.regularMarketTime<=0)throw new StockProviderError('INVALID_PRICE_OR_TIME');
    let at=meta.regularMarketTime*1000,price=meta.regularMarketPrice;
    const regularPrice=meta.regularMarketPrice;
    const previousClose=typeof meta.chartPreviousClose==='number'&&Number.isFinite(meta.chartPreviousClose)&&meta.chartPreviousClose>0?meta.chartPreviousClose:typeof meta.previousClose==='number'&&Number.isFinite(meta.previousClose)&&meta.previousClose>0?meta.previousClose:undefined;
    const dayHigh=typeof meta.regularMarketDayHigh==='number'&&Number.isFinite(meta.regularMarketDayHigh)&&meta.regularMarketDayHigh>0?meta.regularMarketDayHigh:undefined;
    const dayLow=typeof meta.regularMarketDayLow==='number'&&Number.isFinite(meta.regularMarketDayLow)&&meta.regularMarketDayLow>0?meta.regularMarketDayLow:undefined;
    const windows=yahooSessionWindows(result);
    let session:StockSession='regular';
    const timestamps=result?.timestamp,closes=result?.indicators?.quote?.[0]?.close;
    const rawIntraday:StockIntradayPoint[]=[];
    let latestExt:{price:number;session:'pre-market'|'after-hours';sessionStart:string;asOf:string}|undefined;
    if(extended&&Array.isArray(timestamps)&&Array.isArray(closes))for(let index=0;index<timestamps.length;index++){
      const timestamp=timestamps[index],close=closes[index];
      if(typeof timestamp!=='number'||!Number.isFinite(timestamp)||timestamp*1000>now()||typeof close!=='number'||!Number.isFinite(close)||close<=0)continue;
      const window=windows.find(w=>timestamp>=w.start&&timestamp<w.end);
      if(!window)continue;
      rawIntraday.push({t:timestamp,p:close,s:window.session});
      if(window.session==='pre-market'||window.session==='after-hours'){
        latestExt={price:close,session:window.session,sessionStart:new Date(window.start*1000).toISOString(),asOf:new Date(timestamp*1000).toISOString()};
      }
      if(timestamp*1000<=at)continue;
      at=timestamp*1000;price=close;session=window.session;
    }
    const maxPoints=160;
    const step=rawIntraday.length>maxPoints?Math.ceil(rawIntraday.length/maxPoints):1;
    const intraday=rawIntraday.length?rawIntraday.filter((_,i)=>i%step===0||i===rawIntraday.length-1):undefined;
    const regular=meta.currentTradingPeriod?.regular;
    const closed=session==='regular'&&((typeof regular?.end==='number' && now()>=regular.end*1000 && at>=regular.end*1000-60000)||(typeof regular?.start==='number'&&at<regular.start*1000));
    return {symbol:mapped.symbol,price,asOf:new Date(at).toISOString(),currency:mapped.currency,source:session==='regular'?'Yahoo Finance':'Yahoo Finance · 1m bars',priceType:closed?'previous-close':'delayed',delaySeconds:extended?0:900,previousClose,regularPrice,dayHigh,dayLow,extendedQuote:latestExt,intraday,session,extendedHours:extended,tradingSessions:windows,lastSuccessAt:new Date(now()).toISOString()};
  }
  async function alpha(mapped: ReturnType<typeof normalizeQuoteSymbol>): Promise<PositionQuote> {
    const cached=alphaCache.get(mapped.symbol);
    if(cached&&now()-Date.parse(cached.lastSuccessAt!)<6*3600000)return cached;
    const day=new Date(now()).toISOString().slice(0,10);
    if(alphaDay!==day){alphaDay=day;alphaUsed=0;}
    if(alphaUsed>=25||now()<alphaBlockedUntil)throw new StockProviderError('ALPHA_DAILY_BUDGET');
    alphaUsed++;
    const data=await json(`https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(mapped.ticker)}&apikey=${encodeURIComponent(options.alphaVantageApiKey!)}`,'alpha-vantage',mapped.symbol);
    if(data?.Note||data?.Information){alphaBlockedUntil=now()+stockQuoteDay;throw new StockProviderError('ALPHA_RATE_LIMIT_OR_ENTITLEMENT');}
    const quote=data?.['Global Quote'];
    if(quote?.['01. symbol']!==mapped.ticker||!/^\d{4}-\d{2}-\d{2}$/.test(quote?.['07. latest trading day']??''))throw new StockProviderError('SYMBOL_NOT_SUPPORTED');
    // A date-only EOD feed is not a timestamped intraday trade. Preserve that date explicitly.
    const parsed:PositionQuote={symbol:mapped.symbol,price:Number(quote['05. price']),asOf:`${quote['07. latest trading day']}T00:00:00.000Z`,currency:'USD',source:'Alpha Vantage · EOD (date only)',priceDate:quote['07. latest trading day'],priceType:'previous-close',lastSuccessAt:new Date(now()).toISOString()};
    if(isStoredStockQuote(parsed,mapped.symbol,now()))setBounded(alphaCache,mapped.symbol,parsed);
    return parsed;
  }
  function freshness(quote:PositionQuote,failed=false):PositionQuote {
    const age=now()-Date.parse(quote.asOf), fetchAge=now()-Date.parse(quote.lastSuccessAt!);
    const current=quote.tradingSessions?.find(w=>now()>=w.start*1000&&now()<w.end*1000);
    const oldSession=!!current&&now()-current.start*1000>15*60000&&Date.parse(quote.asOf)<current.start*1000;
    const stale=failed || oldSession || age>4*stockQuoteDay || fetchAge>stockQuoteDay;
    return {...quote,marketState:quote.asOfKind==='provider-update'?quote.marketState:quote.extendedHours?(current?.session??'closed'):undefined,status:stale?'stale':quote.priceType,lastAttemptAt:new Date(now()).toISOString(),staleReason:failed?'Refresh failed; using last successful quote':oldSession?'Latest available price is from an earlier session':stale?'Quote is older than the freshness window':undefined};
  }
  async function getQuote(symbol:string):Promise<PositionQuote> {
    if(inFlight.has(symbol))return inFlight.get(symbol)!;
    const task=(async()=>{
      const mapped=normalizeQuoteSymbol(symbol);
      let saved=cache.get(symbol);
      if(!saved&&options.store)try{const stored=await options.store.get(symbol);if(isStoredStockQuote(stored,symbol,now())&&(!usesTradingView(symbol)||stored.source.startsWith('TradingView screener')))saved=stored;}catch{log({event:'cache_read_failure',symbol,code:'CACHE_READ_FAILED'});}
      if(saved)setBounded(cache,symbol,saved);
      const ttl=usesTradingView(symbol)?120000:mapped.currency==='USD'?30000:saved?.priceType==='previous-close'?6*3600000:15*60000;
      if(saved && (usesTradingView(symbol)||mapped.currency!=='USD'||saved.extendedHours===true) && now()-Date.parse(saved.lastSuccessAt!)<ttl && (nextTry.get(symbol)??0)<=now())return freshness(saved);
      if((nextTry.get(symbol)??0)>now()){if(saved)return freshness(saved,true);throw new StockProviderError('RETRY_BACKOFF');}
      const providers: [string,()=>Promise<PositionQuote>][]=[];
      if(usesTradingView(symbol))providers.push(['tradingview-screener',()=>tradingView(mapped)]);
      else providers.push(['yahoo-query1',()=>yahoo(mapped,'query1')],['yahoo-query2',()=>yahoo(mapped,'query2')]);
      if(!usesTradingView(symbol)&&options.alphaVantageApiKey&&mapped.currency==='USD')providers.push(['alpha-vantage',()=>alpha(mapped)]);
      if(options.usProvider==='yahoo'&&!options.alphaVantageApiKey&&mapped.currency==='USD')providers.push(['tradingview-screener',()=>tradingView(mapped)]);
      for(const [provider,load]of providers)try {
        const quote=await load();
        if(!isStoredStockQuote(quote,symbol,now()))throw new StockProviderError('INVALID_PRICE_OR_TIME');
        // Never replace newer last-success data with an older fallback response.
        if(saved&&Date.parse(saved.asOf)>Date.parse(quote.asOf))throw new StockProviderError('OLDER_THAN_LAST_SUCCESS');
        const chosen=quote;
        setBounded(cache,symbol,chosen);nextTry.delete(symbol);
        if(options.store)try{await options.store.set(symbol,chosen);}catch{log({event:'cache_write_failure',symbol,code:'CACHE_WRITE_FAILED'});}
        return freshness(chosen);
      }catch(error){log({event:'provider_rejected',provider,symbol,code:error instanceof StockProviderError?error.code:error instanceof Error&&['AbortError','TimeoutError'].includes(error.name)?'TIMEOUT':'NETWORK_OR_INVALID_RESPONSE',status:error instanceof StockProviderError?error.status:undefined});}
      setBounded(nextTry,symbol,now()+5*60000);
      if(saved)return freshness(saved,true);
      throw new StockProviderError('ALL_PROVIDERS_FAILED');
    })();
    inFlight.set(symbol,task);
    try{return await task;}finally{inFlight.delete(symbol);}
  }
  return async function handle(request:Request):Promise<Response>{
    const headers={'Cache-Control':'no-store','X-LifeCalc-Quotes':'2'};
    if(request.method!=='GET')return Response.json({error:'Method not allowed'},{status:405,headers:{...headers,Allow:'GET'}});
    const symbols=[...new Set((new URL(request.url).searchParams.get('symbols')??'').split(',').map(s=>s.trim().toUpperCase()).filter(Boolean))];
    if(!symbols.length||symbols.length>12||symbols.some(s=>!/^(NASDAQ|NYSE|AMEX|MYX):[A-Z0-9][A-Z0-9.-]{0,24}$/.test(s)))return Response.json({error:'Request 1–12 valid stock symbols.'},{status:400,headers});
    const quotes:Record<string,PositionQuote>={},errors:Record<string,string>={};
    await Promise.all(symbols.map(async symbol=>{try{const q=await getQuote(symbol);quotes[symbol]=q;if(q.status==='stale')errors[symbol]=q.staleReason!;}catch(error){const code=error instanceof StockProviderError?error.code:'QUOTE_UNAVAILABLE';log({event:'quote_unavailable',symbol,code});errors[symbol]=code==='BURSA_NUMERIC_CODE_REQUIRED'?'Use the numeric Bursa code for quotes (e.g. MYX:1155).':'Quote unavailable; retry in a few minutes.';}}));
    return Response.json({quotes,errors,fetchedAt:new Date(now()).toISOString()},{headers});
  };
}
const defaultStockQuoteService=createStockQuoteService({usProvider:'yahoo'});
export const handleStockQuotesRequest=defaultStockQuoteService;
