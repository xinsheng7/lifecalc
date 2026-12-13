import {it,expect,vi} from 'vitest';
import {createStockQuoteService} from '../../src/server/stockQuotes';
import {positionValue} from '../../src/state/stockPortfolio';
import type {PositionQuote} from '../../src/state/stockPortfolio';
const now=Date.parse('2026-11-12T17:00:00Z');
const body=(symbol='NASDAQ:MU',values:unknown[]=[790,'USD','delayed_streaming_900',now/1000-5,'market',769,now/1000-24000,null,null])=>({totalCount:1,data:[{s:symbol,d:values}]});
const request=(symbol='NASDAQ:MU')=>new Request('https://local/api/stocks/quotes?symbols='+symbol);
const read=async(handler:ReturnType<typeof createStockQuoteService>,symbol?:string)=>(await handler(request(symbol))).json();
it('fetches exact MU/SPMO tickers and provider update timestamps, without API keys',async()=>{
 const fetcher=vi.fn(async(_input:unknown,init?:RequestInit)=>{const input=JSON.parse(init!.body as string);return Response.json(body(input.symbols.tickers[0]));});
 const service=createStockQuoteService({usProvider:'tradingview',fetcher,now:()=>now,log:()=>{}});
 const data=await read(service,'NASDAQ:MU,AMEX:SPMO');
 for(const symbol of ['NASDAQ:MU','AMEX:SPMO'])expect(data.quotes[symbol]).toMatchObject({symbol,price:790,source:'TradingView screener · 15m delayed',status:'delayed',delaySeconds:900,asOfKind:'provider-update',asOf:new Date(now-5000).toISOString()});
 expect(fetcher).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization');
});
it('coalesces requests and caches quotes for two minutes',async()=>{
 let clock=now;const fetcher=vi.fn(async()=>Response.json(body()));const service=createStockQuoteService({usProvider:'tradingview',fetcher,now:()=>clock,log:()=>{}});
 await Promise.all([read(service),read(service)]);clock+=119999;await read(service);expect(fetcher).toHaveBeenCalledTimes(1);
 clock++;await read(service);expect(fetcher).toHaveBeenCalledTimes(2);
});
it('rejects missing symbols, mismatched currencies, invalid prices, timestamps and unknown delay modes',async()=>{
 const invalid=[{data:[]},body('NASDAQ:AMD'),body('NASDAQ:MU',[790,'MYR','delayed_streaming_900',now/1000]),body('NASDAQ:MU',[0,'USD','delayed_streaming_900',now/1000]),body('NASDAQ:MU',[790,'USD','delayed_streaming_900',null]),body('NASDAQ:MU',[790,'USD','delayed_streaming_900',now/1000+600]),body('NASDAQ:MU',[790,'USD','unknown',now/1000])];
 for(const payload of invalid){const fetcher=vi.fn(async()=>Response.json(payload));const result=await read(createStockQuoteService({usProvider:'tradingview',fetcher,now:()=>now,log:()=>{}}));expect(result.quotes).toEqual({});expect(result.errors['NASDAQ:MU']).toBeTruthy();expect(fetcher).toHaveBeenCalledTimes(1);}
});
it('retains only last successful TradingView data on failure; never silently switches to Yahoo',async()=>{
 let clock=now,fail=false;const values=new Map<string,PositionQuote>();const log=vi.fn();
 const fetcher=vi.fn(async()=>{if(fail)throw new Error('secret=DO_NOT_LOG');return Response.json(body());});
 const store={get:async(s:string)=>values.get(s)??null,set:async(s:string,q:PositionQuote)=>{values.set(s,q);}};
 const service=createStockQuoteService({usProvider:'tradingview',fetcher,store,now:()=>clock,log});await read(service);clock+=121000;fail=true;
 const restarted=createStockQuoteService({usProvider:'tradingview',fetcher,store,now:()=>clock,log});const result=await read(restarted);expect(result.quotes['NASDAQ:MU']).toMatchObject({price:790,status:'stale',lastSuccessAt:new Date(now).toISOString()});
 await read(restarted);expect(fetcher).toHaveBeenCalledTimes(2);expect(JSON.stringify(log.mock.calls)).not.toContain('DO_NOT_LOG');
});
it('does not import a newer Yahoo cache into the TradingView valuation',async()=>{
 const stored:PositionQuote={symbol:'NASDAQ:MU',price:999,asOf:new Date(now).toISOString(),lastSuccessAt:new Date(now).toISOString(),currency:'USD',source:'Yahoo Finance',priceType:'delayed'};
 const store={get:async()=>stored,set:vi.fn(async()=>{})};const result=await read(createStockQuoteService({usProvider:'tradingview',store,fetcher:vi.fn(async()=>Response.json(body())),now:()=>now,log:()=>{}}));expect(result.quotes['NASDAQ:MU'].price).toBe(790);
});
it('keeps pre/after-market references separate from the widget header regular price used for P/L',async()=>{
 for(const [session,price,time,index]of [['premarket',800,now/1000-1000,5],['postmarket',810,now/1000-1000,7]]as const){
  const fields:unknown[]=[790,'USD','delayed_streaming_900',now/1000,session,null,null,null,null];fields[index]=price;fields[index+1]=time;
  const result=await read(createStockQuoteService({usProvider:'tradingview',fetcher:vi.fn(async()=>Response.json(body('NASDAQ:MU',fields))),now:()=>now,log:()=>{}}));const q=result.quotes['NASDAQ:MU'];
  expect(q.price).toBe(790);expect(q.priceType).toBe('previous-close');expect(q.extendedQuote.price).toBe(price);expect(q.extendedQuote.sessionStart).toBe(new Date(time*1000).toISOString());
  expect(positionValue({symbol:'NASDAQ:MU',quantity:.1352,averageCost:879.956,totalCost:118.97},q)!.value).toBeCloseTo(106.808,8);
 }
});
it('marks old data stale and withholds incomplete portfolio quotes independently',async()=>{
 const fetcher=vi.fn(async(_input:unknown,init?:RequestInit)=>JSON.parse(init!.body as string).symbols.tickers[0]==='NASDAQ:MU'?Response.json(body('NASDAQ:MU',[790,'USD','delayed_streaming_900',now/1000-5*86400,'market'])):Response.json({data:[]}));
 const result=await read(createStockQuoteService({usProvider:'tradingview',fetcher,now:()=>now,log:()=>{}}),'NASDAQ:MU,AMEX:SPMO');expect(result.quotes['NASDAQ:MU'].status).toBe('stale');expect(result.quotes['AMEX:SPMO']).toBeUndefined();expect(result.errors['AMEX:SPMO']).toBeTruthy();
});
it('rejects HTML and rate limits with safe diagnostics and does not retry another provider',async()=>{
 for(const response of [new Response('<html/>',{headers:{'content-type':'text/html'}}),new Response('',{status:429})]){
  const fetcher=vi.fn(async()=>response.clone()),log=vi.fn();const data=await read(createStockQuoteService({usProvider:'tradingview',fetcher,now:()=>now,log}));expect(data.quotes).toEqual({});expect(fetcher).toHaveBeenCalledTimes(1);expect(log).toHaveBeenCalledWith(expect.objectContaining({provider:'tradingview-screener'}));
 }
});
