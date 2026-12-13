import { describe,it,expect,vi } from 'vitest';
import { normalizeStockPortfolio,multiplyShareCost,portfolioIntradayTrend,portfolioValue,positionValue } from '../../src/state/stockPortfolio';
import type { PositionQuote } from '../../src/state/stockPortfolio';
import { createStockQuoteService,normalizeQuoteSymbol } from '../../src/server/stockQuotes';
const at=Date.parse('2026-11-07T02:00:00Z');
const positions=[{symbol:'NASDAQ:MU',quantity:0.1352,averageCost:879.956,totalCost:118.97},{symbol:'AMEX:SPMO',quantity:2,averageCost:143.355,totalCost:286.71}];
const quote=(symbol:string,price:number):PositionQuote=>({symbol,price,asOf:'2026-11-06T21:00:00Z',currency:'USD',source:'test',priceType:'previous-close',lastSuccessAt:'2026-11-07T02:00:00Z'});
const yahoo=(ticker:string,price=690,currency='USD')=>Response.json({chart:{result:[{meta:{symbol:ticker,currency,regularMarketPrice:price,regularMarketTime:1793998800,currentTradingPeriod:{regular:{end:1793998800}}}}]}});
const request=(symbols='NASDAQ:MU')=>new Request(`https://local/api/stocks/quotes?symbols=${symbols}`);
const responseBody=async(handler:ReturnType<typeof createStockQuoteService>,symbols?:string)=>(await handler(request(symbols))).json();
describe('portfolio arithmetic',()=>{
 it('multiplies decimal inputs without binary rounding artifacts or fixed-place rounding',()=>{expect(multiplyShareCost(1.25,50.123)).toBe(62.65375);expect(multiplyShareCost(0.1,0.2)).toBe(0.02);expect(multiplyShareCost(1e-8,879.956)).toBe(0.00000879956);});
 it('preserves fractional shares and recorded cost, with no intermediate rounding',()=>{
  const result=portfolioValue(positions,{'NASDAQ:MU':quote('NASDAQ:MU',690),'AMEX:SPMO':quote('AMEX:SPMO',124.41)});
  expect(result.cost).toBeCloseTo(405.68,10);expect(result.value).toBeCloseTo(342.108,10);expect(result.profit).toBeCloseTo(-63.572,10);expect(result.percent).toBeCloseTo(-15.6704791954,8);
  expect(positionValue(positions[0],quote('NASDAQ:MU',1000))!.profit).toBeCloseTo(16.23,10);
 });
 it('withholds incomplete totals and rejects wrong currency, symbols, NaN and zero',()=>{
  expect(portfolioValue(positions,{'NASDAQ:MU':quote('NASDAQ:MU',690)})).toMatchObject({profit:null,missing:1});
  for(const p of [0,NaN,-1])expect(positionValue(positions[0],quote('NASDAQ:MU',p))).toBeNull();
  expect(positionValue(positions[0],quote('NASDAQ:AAPL',690))).toBeNull();
  expect(positionValue(positions[0],{...quote('NASDAQ:MU',690),currency:'MYR'})).toBeNull();
  expect(positionValue({...positions[0],totalCost:0},quote('NASDAQ:MU',690))!.percent).toBeNull();
 });
 it('never sums USD and MYR and can value stale quotes with explicit stale count',()=>{
  expect(portfolioValue([...positions,{symbol:'MYX:1155',quantity:1,averageCost:10,totalCost:10}],{})).toMatchObject({cost:null,profit:null,value:null});
  expect(portfolioValue([positions[0]],{'NASDAQ:MU':{...quote('NASDAQ:MU',690),status:'stale'}})).toMatchObject({stale:1,missing:0});
 });
 it('normalizes old records without changing quantities or cost basis',()=>{
  expect(normalizeStockPortfolio({positions:[positions[0],positions[0],{...positions[1],quantity:-1}],referenceUsdMyr:NaN})).toEqual({positions:[positions[0]],referenceUsdMyr:4});
 });
 it('aggregates intraday portfolio P/L trend when intraday bars exist and returns empty otherwise',()=>{
  expect(portfolioIntradayTrend(positions,{'NASDAQ:MU':quote('NASDAQ:MU',690),'AMEX:SPMO':quote('AMEX:SPMO',124.41)})).toEqual([]);
  const trend=portfolioIntradayTrend(positions,{
   'NASDAQ:MU':{...quote('NASDAQ:MU',690),previousClose:680,intraday:[{t:100,p:680,s:'regular'},{t:200,p:685,s:'regular'},{t:300,p:690,s:'regular'}]},
   'AMEX:SPMO':{...quote('AMEX:SPMO',124.41),previousClose:122,intraday:[{t:100,p:122,s:'regular'},{t:250,p:123,s:'regular'},{t:300,p:124.41,s:'regular'}]},
  });
  expect(trend).toHaveLength(4);
  expect(trend[0]).toBeCloseTo(0.1352*680-118.97+2*122-286.71,6);
  expect(trend[trend.length-1]).toBeCloseTo(-63.572,6);
  expect(portfolioIntradayTrend(positions,{'NASDAQ:MU':{...quote('NASDAQ:MU',690),intraday:[{t:100,p:680,s:'regular'},{t:200,p:690,s:'regular'}]}})).toEqual([]);
 });
});
describe('quote service',()=>{
 it('normalizes share classes and Bursa numeric codes',()=>{expect(normalizeQuoteSymbol(' nyse:brk.b ')).toMatchObject({ticker:'BRK-B',currency:'USD'});expect(normalizeQuoteSymbol('MYX:1155')).toMatchObject({ticker:'1155.KL',currency:'MYR'});expect(()=>normalizeQuoteSymbol('MYX:MAYBANK')).toThrow('BURSA_NUMERIC_CODE_REQUIRED');});
 it('validates requests, HTTP methods and unknown Bursa names without network traffic',async()=>{
  const fetcher=vi.fn(),handler=createStockQuoteService({fetcher,log:()=>{}});
  expect((await handler(request('BAD:X'))).status).toBe(400);
  expect((await handler(new Request(request().url,{method:'POST'}))).status).toBe(405);
  expect((await responseBody(handler,'MYX:MAYBANK')).errors['MYX:MAYBANK']).toContain('numeric');expect(fetcher).not.toHaveBeenCalled();
 });
 it('validates MU and SPMO independently, labels previous close and coalesces concurrent refreshes',async()=>{
  const fetcher=vi.fn(async(input:string|URL|Request)=>yahoo(String(input).includes('/MU?')?'MU':'SPMO'));
  const handler=createStockQuoteService({fetcher,now:()=>at,log:()=>{}});
  const [a,b]=await Promise.all([responseBody(handler,'NASDAQ:MU,AMEX:SPMO'),responseBody(handler)]);
  expect(a.quotes['NASDAQ:MU'].status).toBe('previous-close');expect(a.quotes['AMEX:SPMO'].currency).toBe('USD');expect(b.quotes['NASDAQ:MU'].price).toBe(690);expect(fetcher).toHaveBeenCalledTimes(2);
  await responseBody(handler);expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('tries the secondary host after HTTP 429 and logs sanitized diagnostics',async()=>{
  const log=vi.fn(),fetcher=vi.fn().mockResolvedValueOnce(new Response('',{status:429,headers:{'retry-after':'120'}})).mockResolvedValueOnce(yahoo('MU'));
  const data=await responseBody(createStockQuoteService({fetcher,now:()=>at,log}));expect(data.quotes['NASDAQ:MU'].price).toBe(690);expect(log).toHaveBeenCalledWith(expect.objectContaining({code:'RATE_LIMITED',status:429,retryAfter:'120'}));
 });
 it('rejects HTML, malformed JSON, mismatched symbols and currencies, without inventing quotes',async()=>{
  for(const response of [new Response('<html/>',{headers:{'content-type':'text/html'}}),new Response('{',{headers:{'content-type':'application/json'}}),yahoo('BAD'),yahoo('MU',10,'MYR'),yahoo('MU',0)]){
   const handler=createStockQuoteService({fetcher:vi.fn(async()=>response.clone()),now:()=>at,log:()=>{}});const data=await responseBody(handler);expect(data.quotes).toEqual({});expect(data.errors['NASDAQ:MU']).toBeTruthy();
  }
 });
 it('retains last-success quotes through provider failure and server re-creation',async()=>{
  let tick=at;const saved=new Map<string,PositionQuote>();const store={get:async(s:string)=>saved.get(s)??null,set:async(s:string,q:PositionQuote)=>{saved.set(s,q);}};
  const first=createStockQuoteService({store,fetcher:vi.fn(async()=>yahoo('MU')),now:()=>tick,log:()=>{}});await responseBody(first);tick+=7*3600000;
  const fetcher=vi.fn(async()=>{throw new Error('network token=SECRET');}),log=vi.fn();
  const restarted=createStockQuoteService({store,fetcher,now:()=>tick,log});const stale=await responseBody(restarted);
  expect(stale.quotes['NASDAQ:MU']).toMatchObject({price:690,status:'stale',lastSuccessAt:new Date(at).toISOString()});
  await responseBody(restarted);expect(fetcher).toHaveBeenCalledTimes(2);expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET');
 });
 it('marks old successful provider data stale and preserves per-symbol partial results',async()=>{
  const fetcher=vi.fn(async(input:string|URL|Request)=>String(input).includes('/MU?')?yahoo('MU'):Response.json({chart:{error:{code:'Not Found'}}}));
  const result=await responseBody(createStockQuoteService({fetcher,now:()=>at+5*86400000,log:()=>{}}),'NASDAQ:MU,AMEX:SPMO');expect(result.quotes['NASDAQ:MU'].status).toBe('stale');expect(result.quotes['AMEX:SPMO']).toBeUndefined();expect(result.errors['AMEX:SPMO']).toBeTruthy();
 });
 it('uses optional Alpha EOD only as a fallback and handles quota messages without logging a key',async()=>{
  const key='PRIVATE_KEY',log=vi.fn();
  const fetcher=vi.fn(async(url:string|URL|Request)=>String(url).includes('alphavantage')?Response.json({'Global Quote':{'01. symbol':'SPMO','05. price':'124.41','07. latest trading day':'2026-11-06'}}):new Response('',{status:503}));
  const data=await responseBody(createStockQuoteService({fetcher,now:()=>at,alphaVantageApiKey:key,log}),'AMEX:SPMO');expect(data.quotes['AMEX:SPMO']).toMatchObject({price:124.41,priceType:'previous-close'});expect(fetcher).toHaveBeenCalledTimes(3);
  const limited=vi.fn(async(url:string|URL|Request)=>String(url).includes('alphavantage')?Response.json({Information:'Rate limit'}):new Response('',{status:503}));
  const fallback=await responseBody(createStockQuoteService({fetcher:limited,now:()=>at,alphaVantageApiKey:key,log}));expect(fallback.quotes['NASDAQ:MU']).toBeUndefined();expect(fallback.errors['NASDAQ:MU']).toBeTruthy();expect(JSON.stringify(log.mock.calls)).not.toContain(key);
 });
});

describe('extended US sessions',()=>{
 const sec=(date:string)=>Date.parse(date)/1000;
 const regularStart=sec('2026-11-06T14:30:00Z'),regularEnd=sec('2026-11-06T21:00:00Z');
 const windows={pre:{start:sec('2026-11-06T09:00:00Z'),end:regularStart},regular:{start:regularStart,end:regularEnd},post:{start:regularEnd,end:sec('2026-11-07T01:00:00Z')}};
 function feed(times:number[],prices:(number|null)[],regularTime=regularEnd){return Response.json({chart:{result:[{meta:{symbol:'MU',currency:'USD',regularMarketPrice:690,regularMarketTime:regularTime,currentTradingPeriod:windows},timestamp:times,indicators:{quote:[{close:prices}]}}]}});}
 it('values pre-market using new bars even when regular metadata is yesterday’s close',async()=>{
  const tick=Date.parse('2026-11-06T14:10:00Z');const fetcher=vi.fn(async()=>feed([sec('2026-11-06T14:09:00Z')],[709.29],sec('2026-11-05T21:00:00Z')));
  const data=await responseBody(createStockQuoteService({fetcher,now:()=>tick,log:()=>{}}));expect(data.quotes['NASDAQ:MU']).toMatchObject({price:709.29,session:'pre-market',marketState:'pre-market',status:'delayed'});expect(String(fetcher.mock.calls[0][0])).toContain('includePrePost=true');
 });
 it('selects the last valid post-market bar, skipping nulls, zero, unknown sessions and future times',async()=>{
  const tick=Date.parse('2026-11-07T00:50:00Z');const times=['2026-11-07T00:40:00Z','2026-11-07T00:41:00Z','2026-11-07T00:42:00Z','2026-11-07T00:55:00Z'].map(sec);
  const data=await responseBody(createStockQuoteService({fetcher:vi.fn(async()=>feed(times,[694.79,null,0,999])),now:()=>tick,log:()=>{}}));expect(data.quotes['NASDAQ:MU']).toMatchObject({price:694.79,session:'after-hours',marketState:'after-hours',asOf:'2026-11-07T00:40:00.000Z'});
  expect(positionValue(positions[0],data.quotes['NASDAQ:MU'])!.value).toBeCloseTo(93.935608,10);
 });
 it('keeps the quote’s after-hours session when the market is now closed',async()=>{
  const data=await responseBody(createStockQuoteService({fetcher:vi.fn(async()=>feed([sec('2026-11-07T00:42:00Z')],[694.79])),now:()=>at,log:()=>{}}));expect(data.quotes['NASDAQ:MU']).toMatchObject({session:'after-hours',marketState:'closed',status:'delayed'});
 });
 it('refreshes US quotes after one minute and upgrades legacy six-hour EOD cache immediately',async()=>{
  let tick=at;const fetcher=vi.fn(async()=>feed([sec('2026-11-07T00:42:00Z')],[694.79]));
  const store={get:async()=>quote('NASDAQ:MU',690),set:vi.fn(async()=>{})};const handler=createStockQuoteService({store,fetcher,now:()=>tick,log:()=>{}});
  await responseBody(handler);await responseBody(handler);expect(fetcher).toHaveBeenCalledTimes(1);tick+=61000;await responseBody(handler);expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('never replaces a newer extended quote with an older regular/EOD response',async()=>{
  const saved={...quote('NASDAQ:MU',694.79),session:'after-hours' as const,asOf:'2026-11-07T00:42:00Z',extendedHours:true,lastSuccessAt:'2026-11-07T01:00:00Z'};
  const store={get:async()=>saved,set:vi.fn(async()=>{})};const data=await responseBody(createStockQuoteService({store,fetcher:vi.fn(async()=>yahoo('MU')),now:()=>at,log:()=>{}}));expect(data.quotes['NASDAQ:MU']).toMatchObject({price:694.79,status:'stale',session:'after-hours',lastSuccessAt:saved.lastSuccessAt});expect(store.set).not.toHaveBeenCalled();
 });
 it('labels regular-session updates and falls back to previous close when there are no extended prints',async()=>{
  const tick=Date.parse('2026-11-06T16:00:00Z');const intraday=await responseBody(createStockQuoteService({fetcher:vi.fn(async()=>feed([sec('2026-11-06T15:59:00Z')],[700],sec('2026-11-06T15:58:00Z'))),now:()=>tick,log:()=>{}}));expect(intraday.quotes['NASDAQ:MU']).toMatchObject({session:'regular',price:700,marketState:'regular'});
  const closed=await responseBody(createStockQuoteService({fetcher:vi.fn(async()=>feed([],[])),now:()=>at,log:()=>{}}));expect(closed.quotes['NASDAQ:MU']).toMatchObject({price:690,session:'regular',priceType:'previous-close'});
 });
});
