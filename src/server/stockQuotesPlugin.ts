import { loadEnv } from 'vite';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { createStockQuoteService } from './stockQuotes.ts';
import { createStockEarningsService } from './stockEarnings.ts';
import { createFileStockQuoteStore } from './stockQuoteStore.ts';
export function stockQuotesPlugin(): Plugin {
  const attach = (server: ViteDevServer | PreviewServer) => {
    const env=loadEnv(server.config.mode,server.config.envDir,'ALPHA_VANTAGE_');
    const handle=createStockQuoteService({usProvider:'yahoo',store:createFileStockQuoteStore(process.env.STOCK_QUOTES_CACHE_PATH??'data/stock-quotes-cache.json'),alphaVantageApiKey:process.env.ALPHA_VANTAGE_API_KEY??env.ALPHA_VANTAGE_API_KEY});
    const handleEarnings=createStockEarningsService();
    server.middlewares.use(async (request,response,next) => {
      const path=new URL(request.url??'/','http://localhost').pathname;
      if(!path.startsWith('/api/stocks/'))return next();
      try {
        const req=new Request(new URL(request.url!,'http://localhost'),{method:request.method});
        const result=path==='/api/stocks/quotes'?await handle(req):path==='/api/stocks/earnings'?await handleEarnings(req):Response.json({error:'Unknown stocks API route'},{status:404});
        response.statusCode=result.status;result.headers.forEach((value,key)=>response.setHeader(key,value));response.end(await result.text());
      } catch {
        console.warn('[stock-quotes]',JSON.stringify({event:'route_failure',code:'INTERNAL_ERROR'}));
        response.statusCode=502;response.setHeader('Content-Type','application/json');response.end(JSON.stringify({error:'Quotes unavailable'}));
      }
    });
  };
  return {name:'lifecalc-stock-quotes',enforce:'pre',configureServer:attach,configurePreviewServer:attach};
}
