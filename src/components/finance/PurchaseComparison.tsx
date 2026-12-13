import {useId,useState} from 'react';
import {ArrowLeftRight,Plus,Trash2,Check,Pencil,ShoppingBag,CalendarDays} from 'lucide-react';
import {AppDrawer} from '@/src/components/common/AppDrawer';
import {PaymentChoices} from './PaymentChoices';
import type {FinanceState} from '@/src/types/finance';
import type {GoalsState} from '@/src/types/goals';
import type {ListItem} from '@/src/state/lists';
import {comparePurchaseOptions,purchaseRecommendation,purchaseCashImpact} from '@/src/utils/purchaseComparison';
import {monthKey} from '@/src/utils/plannedPurchaseForecast';
import {installmentAmountAt} from '@/src/utils/installmentAmounts';
import {formatCurrency} from '@/src/utils/formatters';
import './purchase-comparison.css';
import {PurchaseCashChart} from './PurchaseCashChart';

type Draft={id:string;label:string;price:string;months:string;mode:'cash'|'installment'};
type Comparison=ReturnType<typeof comparePurchaseOptions>;
const monthLabel=(month:string)=>new Date(`${month}-01T12:00:00`).toLocaleDateString('en-MY',{month:'short',year:'numeric'});

export function PurchaseComparison({finance,goals,items,startMonthOffset}:{finance:FinanceState;goals:GoalsState;items:ListItem[];startMonthOffset:0|1}) {
  const [open,setOpen]=useState(false);
  return <><button type="button" className="ui-button ui-secondary purchase-compare-trigger" onClick={()=>setOpen(true)}><ArrowLeftRight size={18} aria-hidden="true"/><span>Compare purchase</span></button>{open&&<ComparisonDialog finance={finance} goals={goals} items={items} startMonthOffset={startMonthOffset} onClose={()=>setOpen(false)}/>}</>;
}

function ComparisonDialog({finance,goals,items,startMonthOffset,onClose}:{finance:FinanceState;goals:GoalsState;items:ListItem[];startMonthOffset:0|1;onClose:()=>void}) {
  const today=new Date(),first=monthKey(today,startMonthOffset);
  const [name,setName]=useState('');
  const [loaded,setLoaded]=useState<string>();
  const [start,setStart]=useState(first);
  const [safety,setSafety]=useState('');
  const [pairId,setPairId]=useState('b');
  const [drafts,setDrafts]=useState<Draft[]>([{id:'a',label:'Option A',price:'',months:'1',mode:'cash'},{id:'b',label:'Option B',price:'',months:'12',mode:'installment'}]);
  const update=(id:string,patch:Partial<Draft>)=>setDrafts(current=>current.map(draft=>draft.id===id?{...draft,...patch}:draft));
  let comparison:Comparison|undefined;
  let error='';
  if(drafts.every(draft=>draft.price!=='')) {
    try {comparison=comparePurchaseOptions(finance,goals,items,today,start,drafts.map(draft=>({id:draft.id,label:draft.label,total:Number(draft.price),months:draft.mode==='cash'?1:Number(draft.months)})),loaded,startMonthOffset);}catch(cause){error=(cause as Error).message;}
  }
  const recommendation=comparison?purchaseRecommendation(comparison.results):undefined;
  const shopping=items.filter(item=>item.kind==='purchase'&&!item.done);
  const bestIds=new Set(recommendation?.winners.map(result=>result.id));
  const pair=comparison?.results.find(result=>result.id===pairId&&result.id!==comparison.results[0].id)??comparison?.results[1];
  const impact=comparison&&pair?purchaseCashImpact(comparison.results[0],pair,start):undefined;
  const safetyValue=safety.trim()!==''&&Number.isFinite(Number(safety))&&Number(safety)>=0?Number(safety):undefined;
  return <AppDrawer open eyebrow="Purchase Comparison" title={name.trim()||'Compare one item'} subtitle={`First payment · ${/^\d{4}-(0[1-9]|1[0-2])$/.test(start)?monthLabel(start):'Choose a month'}`} className="finance-page purchase-comparison" onClose={onClose}>
    <div className="comparison-toolbar">
      <details className="comparison-load"><summary><ShoppingBag size={16} aria-hidden="true"/><span>Choose from wishlist</span></summary>
        <div className="comparison-presets">{shopping.map(item=><button type="button" className="ui-button ui-secondary" aria-pressed={loaded===item.id} key={item.id} onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');setLoaded(item.id);setName(item.name);setDrafts(current=>current.map(draft=>({...draft,price:item.price?.toFixed(2)??''})));}}>{item.name}</button>)}{!shopping.length&&<p className="ui-description">No wishlist items yet. Enter an item using Item &amp; month.</p>}</div>
      </details>
      <details className="comparison-context-editor"><summary><Pencil size={16} aria-hidden="true"/><span>Item &amp; month</span></summary><div className="comparison-context ui-fields">
        <label>Item name<input value={name} maxLength={200} placeholder="What are you comparing?" onChange={event=>setName(event.target.value)}/></label>
        <label>First payment month<input type="month" value={start} min={first} max={monthKey(today,startMonthOffset+24)} onChange={event=>setStart(event.target.value)}/></label>
      </div></details>
    </div>
    <div className="comparison-options">{drafts.map((draft,index)=>{
      const duration=draft.mode==='cash'?1:Number(draft.months);
      const validPrice=draft.price!==''&&Number(draft.price)>0&&Number.isFinite(Number(draft.price));
      const payment=validPrice&&Number.isInteger(duration)&&duration>0?installmentAmountAt(Number(draft.price),duration,0):undefined;
      return <section className="comparison-option" key={draft.id} aria-label={draft.label} data-best={bestIds.has(draft.id)}>
        <header><h3>{draft.label}</h3><span className="comparison-method">{draft.mode==='cash'?'Pay in full':'Installments'}</span>{drafts.length>2&&<button type="button" className="ui-icon-button" aria-label={`Remove ${draft.label}`} onClick={()=>setDrafts(current=>current.filter(item=>item.id!==draft.id))}><Trash2 size={16} aria-hidden="true"/></button>}</header>
        <label className="comparison-price">Total price · including fees<span><span aria-hidden="true">RM</span><input type="number" min="0.01" max="999999999.99" step="0.01" inputMode="decimal" placeholder="0.00" aria-label={`${draft.label} total price`} value={draft.price} onChange={event=>update(draft.id,{price:event.target.value})}/></span></label>
        <p className="comparison-payment"><strong>{payment===undefined?'Set a price':formatCurrency(payment)}</strong><span>{draft.mode==='cash'?'one payment':`/ month · ${draft.months||'—'} payments`}</span></p>
        <details className="comparison-edit"><summary><Pencil size={16} aria-hidden="true"/><span>Edit {draft.label} terms</span></summary><div className="ui-fields">
          <PaymentChoices label={`${draft.label} payment method`} value={draft.mode} options={[{value:'cash',label:'Pay in full'},{value:'installment',label:'Installments'}]} onChange={mode=>update(draft.id,{mode,months:draft.months==='1'?'12':draft.months})}/>
          {draft.mode==='installment'&&<><PaymentChoices label={`${draft.label} duration`} value={draft.months} options={[3,6,12,24].map(months=>({value:String(months),label:`${months} mo`}))} onChange={months=>update(draft.id,{months})}/><label>Number of payments<input type="number" min="1" max="600" step="1" aria-label={`${draft.label} number of payments`} value={draft.months} onChange={event=>update(draft.id,{months:event.target.value})}/></label></>}
        </div></details>
        {comparison&&<details className="comparison-schedule"><summary><CalendarDays size={16} aria-hidden="true"/><span>Payment schedule · {duration} {duration===1?'payment':'payments'}</span></summary><dl>{comparison.results[index].payments.map(payment=><div key={payment.id}><dt>{monthLabel(payment.month)}</dt><dd>{formatCurrency(payment.amount)}</dd></div>)}</dl></details>}
      </section>;
    })}</div>
    {drafts.length<4&&<button type="button" className="ui-button ui-ghost comparison-add" onClick={()=>setDrafts(current=>[...current,{id:crypto.randomUUID(),label:`Option ${String.fromCharCode(65+Math.max(...current.map(draft=>draft.label.charCodeAt(7)-65))+1)}`,price:current[0].price,months:'12',mode:'installment'}])}><Plus size={16} aria-hidden="true"/>Add option</button>}
    {error&&<p role="alert" className="comparison-warning">{error}</p>}
    {!comparison&&!error&&<p className="ui-empty-state" role="status">Enter each option's total price to see the difference. Include quoted fees and discounts.</p>}
    {comparison&&recommendation&&<section className="comparison-results" aria-label="Purchase comparison results">
      <div className="comparison-recommendation" role="status"><div className="comparison-verdict"><Check size={18} aria-hidden="true"/><span>{recommendation.winners.map(result=>result.label).join(' & ')} · {recommendation.winners.length>1?'Joint best forecast value':'Best forecast value'}</span></div>
        <strong>{recommendation.runnerUp?`${formatCurrency(recommendation.advantage)} more cash`:'Same projected balance'}</strong>
        <p>{recommendation.runnerUp?`Compared with ${recommendation.runnerUp.label} at ${monthLabel(comparison.endMonth)}.`:`At ${monthLabel(comparison.endMonth)} · No difference at currency precision.`} Includes the quoted price and forecast interest.</p>
        {impact&&pair&&<p className="comparison-short-summary">{comparison.results[0].label} requires {formatCurrency(Math.abs(impact.upfront.cashDifference))} {impact.upfront.cashDifference<0?'more':'less'} cash than {pair.label} in {monthLabel(start)}. {impact.cheaper?`${impact.cheaper.label} leads on cumulative payments ${impact.crossover?`from ${monthLabel(impact.crossover.month)}`:'at no month in this period'}; ${impact.forecastCrossover?`forecast cash leads from ${monthLabel(impact.forecastCrossover.month)}`:'no sustained forecast cash lead in this period'}.`:'Quoted totals are equal.'}</p>}
        <span className="comparison-endpoint">Common endpoint · {monthLabel(comparison.endMonth)} · {comparison.months} months, all payments included</span>
      </div>
      {impact&&pair&&<>
        <div className="comparison-cash-controls ui-fields">
          {comparison.results.length>2&&<label>Compare {comparison.results[0].label} with<select value={pair.id} onChange={event=>setPairId(event.target.value)}>{comparison.results.slice(1).map(result=><option key={result.id} value={result.id}>{result.label}</option>)}</select></label>}
          <label>Cash safety line (RM, optional)<input type="number" min="0" step="0.01" inputMode="decimal" placeholder="Not set" value={safety} onChange={event=>setSafety(event.target.value)}/></label>
        </div>
        <PurchaseCashChart impact={impact} a={comparison.results[0].label} b={pair.label} safety={safetyValue}/>
        <ComparisonTable comparison={comparison} bestIds={bestIds}/>
        <table className="purchase-comparison-table comparison-impact-metrics"><caption>Detailed comparison · Short-term cash impact · {comparison.results[0].label} vs {pair.label}</caption><tbody>
          <tr><th scope="row">Maximum cash gap · payments only</th><td>{formatCurrency(Math.abs(impact.peak.cashDifference))}<span>{monthLabel(impact.peak.month)} · {impact.peak.cashDifference===0?'Equal cumulative payments':`${impact.peak.cashDifference<0?comparison.results[0].label:pair.label} pays more`}</span></td></tr>
          <tr><th scope="row">Cheaper option takes the lead · cumulative payments</th><td>{impact.cheaper?`${impact.cheaper.label} · ${impact.crossover?monthLabel(impact.crossover.month):'No crossover in period'}`:'Equal quoted totals'}</td></tr>
          <tr><th scope="row">Cash locked upfront · full payment vs installments</th><td>{formatCurrency(impact.locked)}<span>{monthLabel(start)} · excludes interest</span></td></tr>
        </tbody></table>

        {safetyValue!==undefined&&comparison.results.map(result=>{const breaches=result.rows.filter(row=>row.closing<safetyValue);return breaches.length>0&&<p role="alert" className="comparison-warning" key={result.id}>{result.label}: below {formatCurrency(safetyValue)} in {breaches.length} month(s), starting {monthLabel(breaches[0].month)}. Lowest month-end balance: {formatCurrency(Math.min(...breaches.map(row=>row.closing)))}.</p>;})}
      </>}
      {comparison.results.filter(result=>result.lowest<0).map(result=><p key={result.id} className="comparison-warning">{result.label}: cash balance drops below zero in this forecast.</p>)}
    </section>}
    <details className="comparison-assumptions"><summary>How this comparison works</summary><p>Forecast only. Your saved purchases, selections and accounts stay unchanged. {loaded?'The loaded wishlist item is replaced in each comparison to avoid counting it twice. ':''}Other selected plans and commitments remain included.</p><p>Extra cost compares quoted totals. Interest forgone is the interest earned without this purchase minus the interest earned with it, using your current liquid-cash rate and forecast rules. Lower monthly payments may preserve cash longer even when the total price is higher. Returns are estimates, not guarantees.</p><p>Payments use the existing cent-allocation rule, with the remainder in the final payment. No finance charges are assumed beyond the total you enter. First payments may be scheduled up to 24 months ahead; installment duration supports 1–600 payments.</p></details>
  </AppDrawer>;
}

function ComparisonTable({comparison,bestIds}:{comparison:Comparison;bestIds:Set<string>}) {
  const id=useId();
  const metrics:{label:string;value:(result:Comparison['results'][number])=>number;primary?:boolean}[]=[
    {label:'Total paid',value:result=>result.total},
    {label:'Extra vs cheapest',value:result=>result.extraCost},
    {label:'Interest forgone',value:result=>result.lostInterest},
    {label:'Lowest cash balance',value:result=>result.lowest},
    {label:'Projected closing balance',value:result=>result.final,primary:true},
    {label:'Difference from best forecast',value:result=>comparison.bestBalance-result.final},
  ];
  return <table className="purchase-comparison-table" data-options={comparison.results.length}><caption>Detailed comparison · {monthLabel(comparison.endMonth)}</caption><thead><tr><th scope="col">Metric</th>{comparison.results.map(result=><th key={result.id} scope="col" id={`${id}-${result.id}`} data-best={bestIds.has(result.id)}>{result.label}{bestIds.has(result.id)&&<span className="comparison-best-label">{bestIds.size>1?'Joint best':'Best forecast'}</span>}</th>)}</tr></thead><tbody>{metrics.map((metric,index)=><tr key={metric.label} data-primary={metric.primary}><th scope="row" id={`${id}-metric-${index}`}>{metric.label}</th>{comparison.results.map(result=><td key={result.id} headers={`${id}-metric-${index} ${id}-${result.id}`} data-option={result.label} data-best={metric.primary&&bestIds.has(result.id)}>{formatCurrency(metric.value(result))}</td>)}</tr>)}</tbody></table>;
}








