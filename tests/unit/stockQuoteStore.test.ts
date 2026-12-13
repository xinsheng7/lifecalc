import {describe,it,expect} from 'vitest';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createFileStockQuoteStore} from '../../src/server/stockQuoteStore';
describe('last-success file cache',()=>{
 it('survives store recreation, serializes writes, and does not replace a newer price with an older one',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'lifecalc-stock-cache-'));
  try{
   const path=join(dir,'quotes.json'),store=createFileStockQuoteStore(path);
   const q={symbol:'NASDAQ:MU',price:690,asOf:'2026-11-06T21:00:00Z',currency:'USD' as const,source:'test',priceType:'previous-close' as const,lastSuccessAt:'2026-11-07T02:00:00Z'};
   await Promise.all([store.set(q.symbol,q),store.set('AMEX:SPMO',{...q,symbol:'AMEX:SPMO',price:124.41})]);
   await store.set(q.symbol,{...q,price:1,asOf:'2026-11-05T21:00:00Z'});
   const restarted=createFileStockQuoteStore(path);expect((await restarted.get(q.symbol))?.price).toBe(690);expect((await restarted.get('AMEX:SPMO'))?.price).toBe(124.41);expect(Object.keys(JSON.parse(await readFile(path,'utf8')))).toHaveLength(2);
   await writeFile(path,'invalid json');await expect(restarted.get(q.symbol)).rejects.toThrow();await restarted.set(q.symbol,q);expect((await restarted.get(q.symbol))?.price).toBe(690);
  }finally{await rm(dir,{recursive:true,force:true});}
 });
});
