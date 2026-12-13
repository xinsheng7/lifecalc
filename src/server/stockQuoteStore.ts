import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname,resolve } from 'node:path';
import type { PositionQuote } from '../state/stockPortfolio.ts';
import type { StockQuoteStore } from './stockQuotes.ts';
/** Separate from user holdings: quotes must never mutate quantities or cost basis. */
export function createFileStockQuoteStore(path=resolve('data','stock-quotes-cache.json')):StockQuoteStore {
  let writes=Promise.resolve();
  async function read():Promise<Record<string,PositionQuote>> {
    try {const value=JSON.parse(await readFile(path,'utf8'));return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
    catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return {};throw error;}
  }
  return {
    async get(symbol){await writes;return (await read())[symbol]??null;},
    set(symbol,quote){
      const next=writes.catch(()=>undefined).then(async()=>{
        let values:Record<string,PositionQuote>;
        try{values=await read();}catch{values={};}
        if(values[symbol]&&Date.parse(values[symbol].asOf)>Date.parse(quote.asOf))return;
        values[symbol]=quote;
        await mkdir(dirname(path),{recursive:true});
        const temp=`${path}.${process.pid}.tmp`;
        await writeFile(temp,JSON.stringify(values,null,2),'utf8');await rename(temp,path);
      });
      writes=next;return next;
    },
  };
}
