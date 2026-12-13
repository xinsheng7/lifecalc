import {useEffect,useId,useRef,useState} from 'react';
import type {purchaseCashImpact} from '@/src/utils/purchaseComparison';
import {formatCurrency} from '@/src/utils/formatters';

const monthLabel=(month:string)=>new Date(`${month}-01T12:00:00`).toLocaleDateString('en-MY',{month:'short',year:'numeric'});
const signed=(value:number)=>`${value>0?'+':''}${formatCurrency(value)}`;
const compact=(value:number)=>new Intl.NumberFormat('en-MY',{notation:'compact',maximumFractionDigits:1}).format(value);
type Props={impact:ReturnType<typeof purchaseCashImpact>;a:string;b:string;safety?:number};

export function PurchaseCashChart({impact,a,b,safety}:Props) {
  const id=useId(),container=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(700),[selection,setSelection]=useState(0);
  useEffect(()=>{const node=container.current;if(!node)return;const observer=new ResizeObserver(([entry])=>setWidth(entry.contentRect.width));observer.observe(node);return()=>observer.disconnect();},[]);
  const rows=impact.rows,n=rows.length,index=Math.min(selection,n-1),selected=rows[index];
  const peak=rows.reduce((best,row)=>Math.abs(row.balanceDifference)>Math.abs(best.balanceDifference)?row:best,rows[0]);
  const final=rows[n-1];
  const left=58,right=Math.max(left+1,width-16),top=22,bottom=210;
  const min=Math.min(0,...rows.map(row=>row.balanceDifference)),max=Math.max(0,...rows.map(row=>row.balanceDifference));
  const padding=Math.max((max-min)*.14,1),lo=min-padding,hi=max+padding;
  const x=(i:number)=>left+(right-left)*(n===1?.5:i/(n-1));
  const y=(value:number)=>top+(hi-value)/(hi-lo)*(bottom-top);
  const path=rows.map((row,i)=>`${i?'L':'M'}${x(i)},${y(row.balanceDifference)}`).join(' ');
  const ticks=[...new Set([0,Math.round((n-1)/3),Math.round(2*(n-1)/3),n-1])];
  const breach=(row:typeof selected)=>safety!==undefined&&(row.balanceA<safety||row.balanceB<safety);
  const selectAt=(event:React.PointerEvent<SVGSVGElement>)=>{const box=event.currentTarget.getBoundingClientRect();const local=(event.clientX-box.left)*width/box.width;setSelection(Math.max(0,Math.min(n-1,Math.round((local-left)/(right-left)*(n-1)))));};
  // Absolute cash uses a separate, explicitly labelled scale. It cannot share a difference axis.
  const absoluteMin=Math.min(safety??0,...rows.flatMap(row=>[row.balanceA,row.balanceB]));
  const absoluteMax=Math.max(safety??0,...rows.flatMap(row=>[row.balanceA,row.balanceB]));
  const absolutePad=Math.max((absoluteMax-absoluteMin)*.12,1);
  const sy=(value:number)=>24+(absoluteMax+absolutePad-value)/(absoluteMax-absoluteMin+2*absolutePad)*72;
  return <section className="comparison-monthly" aria-label="Monthly cash comparison">
    <header className="cash-chart-heading"><h3>Cash advantage over time</h3><p>{a} vs {b} · {monthLabel(rows[0].month)} – {monthLabel(final.month)}</p></header>
    <div className="cash-chart-kpis">
      <div><span>Maximum short-term gap</span><strong className="cash-negative">{formatCurrency(Math.abs(peak.balanceDifference))}</strong><small>{monthLabel(peak.month)} · {peak.balanceDifference===0?'Equal cash balances':`${peak.balanceDifference<0?a:b} has less cash`}</small></div>
      <div><span>Cheaper option takes the lead</span><strong>{impact.forecastCrossover?monthLabel(impact.forecastCrossover.month):'No crossover'}</strong><small>{impact.cheaper?`${impact.cheaper.label} · including interest`:'Equal quoted totals'}</small></div>
      <div><span>Final cash advantage · {a}</span><strong className={final.balanceDifference<0?'cash-negative':'cash-positive'}>{signed(final.balanceDifference)}</strong><small>{monthLabel(final.month)} · including interest</small></div>
    </div>
    <div className="cash-chart-surface" ref={container}>
      <div className="cash-chart-legend"><span className="cash-negative">Below 0 · {a} has less</span><span className="cash-positive">Above 0 · {a} has more</span></div>
      <svg className="cash-difference-chart" width="100%" height="250" viewBox={`0 0 ${width} 250`} role="img" aria-label={`${a} cash advantage over ${b}, including interest. Hover or tap to inspect a month.`} onPointerMove={event=>{if(event.pointerType==='mouse'||event.buttons)selectAt(event);}} onPointerDown={selectAt}>
        <defs><clipPath id={`${id}-positive`}><rect x={left} y={0} width={right-left} height={y(0)}/></clipPath><clipPath id={`${id}-negative`}><rect x={left} y={y(0)} width={right-left} height={250-y(0)}/></clipPath></defs>
        {[min,0,max].filter((value,i,values)=>values.indexOf(value)===i).map(value=><g key={value}><line className={value===0?'cash-zero':'cash-grid'} x1={left} x2={right} y1={y(value)} y2={y(value)}/><text x={left-8} y={y(value)} textAnchor="end" dominantBaseline="middle">{compact(value)}</text></g>)}
        <text x={left-8} y={11} textAnchor="end">RM</text>
        <path d={`${path} L${x(n-1)},${y(0)} L${x(0)},${y(0)} Z`} className="cash-area" clipPath={`url(#${id}-positive)`}/>
        <path d={path} className="cash-line cash-positive" clipPath={`url(#${id}-positive)`}/><path d={path} className="cash-line cash-negative" clipPath={`url(#${id}-negative)`}/>
        <line className="cash-selection" x1={x(index)} x2={x(index)} y1={top} y2={bottom}/>
        {rows.map((row,i)=><circle key={row.month} className={breach(row)?'cash-breach':row.balanceDifference<0?'cash-negative':'cash-positive'} cx={x(i)} cy={y(row.balanceDifference)} r={i===index?5:breach(row)?4:2.5} fill="currentColor"><title>{monthLabel(row.month)}: {signed(row.balanceDifference)}{breach(row)?' · Below safety line':''}</title></circle>)}
        {ticks.map(i=><text key={i} x={x(i)} y={235} textAnchor={i===0?'start':i===n-1?'end':'middle'}>{monthLabel(rows[i].month)}</text>)}
      </svg>
      {safety!==undefined&&<div className="cash-safety-chart"><p>Cash safety line · {formatCurrency(safety)} <span>Absolute month-end balances · separate scale</span></p><svg width="100%" height="116" viewBox={`0 0 ${width} 116`} role="img" aria-label="Absolute cash balances with dashed safety line" onPointerDown={selectAt}>
        <text x={left-8} y={sy(safety)} textAnchor="end" dominantBaseline="middle">{compact(safety)}</text>
        {(['balanceA','balanceB'] as const).map((key,k)=><g key={key}><path className={`cash-line cash-balance-${k}`} d={rows.map((row,i)=>`${i?'L':'M'}${x(i)},${sy(row[key])}`).join(' ')}/>{rows.filter(row=>row[key]<safety).map(row=><circle className="cash-breach" key={row.month} cx={x(rows.indexOf(row))} cy={sy(row[key])} r="4" fill="currentColor"/>)}</g>)}
        <line className="cash-safety-line" x1={left} x2={right} y1={sy(safety)} y2={sy(safety)}/>
      </svg><div className="cash-chart-legend"><span className="cash-balance-0">{a}</span><span className="cash-balance-1">{b}</span><span className="cash-breach">● Below safety line</span></div></div>}
      <label className="cash-month-picker">Inspect month <strong>{monthLabel(selected.month)}</strong><input type="range" min="0" max={n-1} value={index} aria-label="Inspect cash comparison month" aria-valuetext={monthLabel(selected.month)} onChange={event=>setSelection(Number(event.target.value))}/></label>
      <div className="cash-month-detail" aria-live="polite" aria-atomic="true"><div className="cash-detail-title"><strong>{monthLabel(selected.month)}</strong><span className={selected.balanceDifference<0?'cash-negative':'cash-positive'}>{signed(selected.balanceDifference)} cash · {a} vs {b}</span></div><dl>
        <div><dt>{a} · paid / balance</dt><dd>{formatCurrency(selected.paidA)} / {formatCurrency(selected.balanceA)}</dd></div><div><dt>{b} · paid / balance</dt><dd>{formatCurrency(selected.paidB)} / {formatCurrency(selected.balanceB)}</dd></div>
        <div><dt>Payment gap · {a} vs {b}</dt><dd>{signed(selected.cashDifference)}</dd></div>
      </dl>{breach(selected)&&<p className="comparison-warning">Below safety line: {[selected.balanceA<safety!&&a,selected.balanceB<safety!&&b].filter(Boolean).join(' & ')}</p>}</div>
    </div>
    <details className="cash-month-table"><summary>Monthly figures · {n} months</summary><table><thead><tr><th scope="col">Month</th><th scope="col">Payment gap</th><th scope="col">With interest</th></tr></thead><tbody>{rows.map(row=><tr key={row.month}><th scope="row">{monthLabel(row.month)}</th><td>{signed(row.cashDifference)}</td><td className={breach(row)?'cash-breach':''}>{signed(row.balanceDifference)}{breach(row)&&<span aria-label="Below safety line"> ●</span>}</td></tr>)}</tbody></table></details>
    <p className="cash-chart-note">Gaps show cash retained by {a} relative to {b}. Positive = more cash; negative = less. Forecast only. Safety checks use month-end balances, not daily lows.</p>
  </section>;
}
