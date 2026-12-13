import { useEffect,useMemo,useRef,useState } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { validPositionQuote } from '../state/stockPortfolio';
import type { PositionQuote } from '../state/stockPortfolio';
const EMPTY_QUOTES:Record<string,PositionQuote>={};
function normalizeQuoteCache(value:unknown):Record<string,PositionQuote>{
  if(!value||typeof value!=='object'||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).filter(([symbol,q])=>validPositionQuote(q,symbol)));
}
export function useStockQuotes(symbols:string) {
  const [saved,saveQuotes]=useLocalStorage('lifecalc.stockQuoteCache.v2',EMPTY_QUOTES,normalizeQuoteCache);
  const [remote,setRemote]=useState<Record<string,PositionQuote>>({});
  const [errors,setErrors]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(false),[revision,setRevision]=useState(0);
  const savedRef=useRef(saved);
  useEffect(()=>{savedRef.current=saved;},[saved]);
  useEffect(()=>{
    if(!symbols)return;
    const controller=new AbortController();let active=true,busy=false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const interval=symbols.split(',').some(s=>!s.startsWith('MYX:'))?30000:60000;
    const requested=symbols.split(',');
    async function load(){
      if(busy)return;busy=true;setLoading(true);
      try{
        const response=await fetch(`/api/stocks/quotes?symbols=${encodeURIComponent(symbols)}`,{headers:{Accept:'application/json'},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(35000)])});
        if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('API_NOT_JSON');
        if(!response.ok)throw new Error(`API_HTTP_${response.status}`);
        const data=await response.json();
        if(!data.quotes||typeof data.quotes!=='object'||!data.errors||typeof data.errors!=='object')throw new Error('INVALID_RESPONSE');
        const next:Record<string,PositionQuote>={},problems:Record<string,string>={};
        for(const symbol of requested){
          const q=data.quotes[symbol];
          if(validPositionQuote(q,symbol)&&q.lastSuccessAt&&Number.isFinite(Date.parse(q.lastSuccessAt))&&['live','delayed','previous-close','stale'].includes(q.status??''))next[symbol]=q;
          else if(savedRef.current[symbol])next[symbol]={...savedRef.current[symbol],status:'stale',staleReason:'Refresh unavailable; using last successful quote'};
          if(typeof data.errors[symbol]==='string')problems[symbol]=data.errors[symbol];
          else if(!next[symbol])problems[symbol]='Quote unavailable';
        }
        if(active){setRemote(next);setErrors(problems);if(Object.keys(next).length)void saveQuotes(current=>Object.fromEntries(Object.entries({...current,...next}).map(([symbol,q])=>[symbol,current[symbol]&&Date.parse(current[symbol].asOf)>Date.parse(q.asOf)?current[symbol]:q])));}
      }catch(error){
        if(active){const code=error instanceof Error?error.message:'REQUEST_FAILED';console.warn('[stock-quotes-client]',{code:/^(API_|INVALID_)/.test(code)?code:'NETWORK_OR_TIMEOUT'});
          setRemote({});setErrors(Object.fromEntries(requested.map(symbol=>[symbol,code==='API_NOT_JSON'?'Quote API returned HTML. Restart the LifeCalc server.':'Refresh failed; last successful quotes retained.'])));
        }
      }finally{busy=false;if(active){setLoading(false);if(!document.hidden)timer=setTimeout(()=>void load(),interval);}}
    }
    const onVisibility=()=>{
      if(document.hidden){clearTimeout(timer);timer=undefined;}
      else if(active&&!busy){clearTimeout(timer);void load();}
    };
    document.addEventListener('visibilitychange',onVisibility);
    void load();
    return()=>{active=false;controller.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',onVisibility);};
  },[symbols,revision,saveQuotes]);
  const quotes=useMemo(()=>Object.fromEntries(symbols.split(',').filter(Boolean).flatMap(symbol=>{
    const stored=saved[symbol],fetched=remote[symbol];
    const sharedRefresh=fetched&&stored?.lastSuccessAt&&Date.parse(stored.lastSuccessAt)>=Date.parse(fetched.lastSuccessAt??'')&&stored.status!=='stale'&&fetched.status!=='stale';
    const q=stored&&(!fetched||Date.parse(stored.asOf)>Date.parse(fetched.asOf))?sharedRefresh?stored:{...stored,status:'stale' as const,staleReason:'Saved quote; refresh not confirmed'}:fetched;
    return q?[[symbol,q]]:[];
  })),[symbols,remote,saved]);
  return {quotes,errors,loading,refresh:()=>setRevision(v=>v+1)};
}
