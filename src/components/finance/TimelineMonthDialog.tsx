import {AppDrawer} from '@/src/components/common/AppDrawer';
import type {SubscriptionItem,TimelinePurchase} from '@/src/types/finance';
import type {TimelineMonth} from '@/src/utils/financeTimeline';
import type {applyTimelineRules} from '@/src/utils/timelineRules';
import {formatCurrency} from '@/src/utils/formatters';
import {ArrowDownLeft,ArrowUpRight,Wallet,Coins,CreditCard,ShoppingBag,Info,TrendingUp,TrendingDown,ChevronDown} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import type {ReactNode} from 'react';
import type {investmentCapitalAt} from '@/src/utils/investmentCapital';

function Line({label,value,note,total=false}:{label:string;value:string;note?:string;total?:boolean}) {
  return <div className={`month-detail-line${total?' month-detail-total':''}`}><dt>{label}{note&&<small>{note}</small>}</dt><dd>{value}</dd></div>;
}

function Category({icon:Icon,title,description,amount,children}:{icon:LucideIcon;title:string;description:string;amount:number;children:ReactNode}) {
  return <details className="month-category"><summary className="month-section-header"><Icon size={18} aria-hidden="true"/><div className="month-category-copy"><h3>{title}</h3><p>{description}</p></div><strong className="month-section-total">{formatCurrency(amount)}</strong><ChevronDown className="month-row-chevron" size={18} aria-hidden="true"/></summary><div className="month-category-body">{children}</div></details>;
}

export function TimelineMonthDialog({row,baseIncome,adjusted,annualRate,householdExpenses,subscriptions,subscriptionsIncluded,subscriptionTotal,commitments,purchases,investmentCapital,onClose}:{
  row:TimelineMonth; baseIncome:number; adjusted:ReturnType<typeof applyTimelineRules>; annualRate:number;
  householdExpenses:number; subscriptions:SubscriptionItem[]; subscriptionsIncluded:boolean; subscriptionTotal:number;
  commitments:{name:string;amount:number;source:string}[]; purchases:TimelinePurchase[]; onClose:()=>void;
  investmentCapital?:ReturnType<typeof investmentCapitalAt>;
}) {
  const [year,month]=row.month.split('-').map(Number);
  const title=new Date(year,month-1,1).toLocaleDateString('en-MY',{month:'long',year:'numeric'});
  const change=row.closing-row.opening;
  const changeClass=change>0?'month-detail-positive':change<0?'month-detail-negative':'';
  const signedChange=`${change>0?'+':change<0?'−':''}${formatCurrency(Math.abs(change))}`;
  const inflow=row.income+row.interest,outflow=row.expenses+row.commitments+row.purchases+(row.investments ?? 0);
  const deficit=change<0,flowTotal=Math.max(inflow,outflow);
  const leftValue=deficit?inflow:Math.max(0,change),rightValue=deficit?Math.abs(change):outflow;
  const leftLabel=deficit?'Income covered':'Net saved',rightLabel=deficit?(row.closing<0?'Income shortfall':'Savings used'):'Outflow';
  const flowPercent=flowTotal>0?Math.max(0,Math.min(100,leftValue/flowTotal*100)):0;
  const leftPercent=Math.round(flowPercent*10)/10,rightPercent=flowTotal>0?Math.round((100-leftPercent)*10)/10:0;
  const incomeRules=adjusted.details.filter(detail=>detail.kind!=='expenses');
  const ChangeIcon=deficit?TrendingDown:TrendingUp;
  return <AppDrawer open title={title} subtitle="Monthly cash flow · Forecast" className="finance-page timeline-month-dialog" onClose={onClose}>
    <section className="month-detail-summary" aria-label="Monthly balance summary">
      <span className="month-hero-label">Closing balance</span>
      <strong className={`month-hero-amount ${row.closing<0?'month-detail-negative':''}`}>{formatCurrency(row.closing)}</strong>
      <p className={`month-hero-change ${changeClass}`}><ChangeIcon size={18} aria-hidden="true"/><strong>{signedChange}</strong><span>this month</span></p>
      <dl className="month-hero-opening"><div><dt>Opening balance</dt><dd>{formatCurrency(row.opening)}</dd></div></dl>
    </section>
    <dl className="month-flow-totals">
      <div><dt><ArrowDownLeft size={18} aria-hidden="true"/><span>Income + interest</span></dt><dd>{formatCurrency(inflow)}</dd></div>
      <div><dt><ArrowUpRight size={18} aria-hidden="true"/><span>Total outflow</span></dt><dd>{formatCurrency(outflow)}</dd></div>
    </dl>
    <section className="month-flow-breakdown" aria-label="Income Allocation"><h3>Income Allocation</h3>
      <div className="month-flow-bar" role="img" aria-label={flowTotal>0?`${leftLabel}: ${formatCurrency(leftValue)} (${leftPercent}%). ${rightLabel}: ${formatCurrency(rightValue)} (${rightPercent}%).`:'No income or outflow this month.'} data-empty={flowTotal===0} data-deficit={deficit}><span style={{width:`${flowPercent}%`}}/><span/></div>
      <div className="month-flow-legend"><span>{leftLabel}<strong>{formatCurrency(leftValue)} <small>{leftPercent}%</small></strong></span><span>{rightLabel}<strong>{formatCurrency(rightValue)} <small>{rightPercent}%</small></strong></span></div>
      {deficit&&<p className="month-allocation-note">Outflows exceed inflows; percentages show how total outflows are funded.</p>}
    </section>
    <div className="month-detail-sections">
      <section aria-label="Month income"><Category icon={ArrowDownLeft} title="Income" description={incomeRules.length?`Salary + ${incomeRules.length} adjustments`:'Take-home salary'} amount={row.income}><dl>
        <Line label="Take-home salary" value={formatCurrency(baseIncome)}/>
        {incomeRules.map((detail,index)=><Line key={index} label={detail.name} value={formatCurrency(detail.amount)}/>)}
      </dl></Category></section>
      <section aria-label="Month interest"><Category icon={Coins} title="Interest" description={`${annualRate.toFixed(2)}% p.a. · Liquid cash`} amount={row.interest}><dl>
        <Line label="Blended annual rate" value={`${annualRate.toFixed(2)}%`}/>
      </dl><details className="month-detail-explanation"><summary>How interest is estimated</summary><dl>
        <Line label="Opening liquid cash" value={formatCurrency(row.opening)}/>
        <Line label="Effective monthly yield" value={`${((Math.pow(1+Math.max(0,annualRate)/100,1/12)-1)*100).toFixed(3)}%`}/>
      </dl><p className="ui-description">Monthly estimate on the opening balance, before other flows. Negative balances earn no interest.</p></details></Category></section>
      <section aria-label="Month expenses"><Category icon={Wallet} title="Living expenses" description={subscriptionsIncluded?'Living costs, household & bills':'Living costs & household · Bills excluded'} amount={row.expenses}><dl>
        <Line label="Base living expenses" value={formatCurrency(adjusted.baseExpenses)} note={adjusted.details.filter(detail=>detail.kind==='expenses').map(detail=>`Override: ${detail.name}`).join(' · ')||undefined}/>
        <Line label="Household contribution (家用)" value={formatCurrency(householdExpenses)}/>
        <Line label="Subscriptions" value={formatCurrency(subscriptionTotal)} note={subscriptionsIncluded?'Included · monthly average':'Excluded from this forecast'}/>
      </dl>
      <details className="month-detail-explanation month-detail-subscriptions"><summary>Subscription details · {subscriptions.length} active</summary>
        {subscriptions.length?<><p className="ui-description">{subscriptionsIncluded?'Included in Expenses above.':'Not deducted from this forecast.'} Annual bills are averaged over 12 months.</p><dl>{subscriptions.map(item=><Line key={item.id} label={item.name} value={formatCurrency(item.billingCycle==='annual'?item.amount/12:item.amount)} note={item.billingCycle==='annual'?`${formatCurrency(item.amount)} / year`:'Monthly bill'}/>)}</dl></>:<p className="ui-description">No active subscriptions.</p>}
      </details></Category></section>
      <section aria-label="Month installments"><Category icon={CreditCard} title="Installments" description={commitments.length?`${commitments.length} monthly items due`:'No installments due'} amount={row.commitments}>
        {commitments.length?<dl>{commitments.map((item,index)=><Line key={index} label={item.name} value={formatCurrency(item.amount)}/>)}</dl>:<p className="ui-description">No installments due this month.</p>}
        <details className="month-detail-explanation"><summary>Schedule information</summary><p className="ui-description">Enabled commitments only; recorded paid amounts are excluded from tracked schedules.</p><dl>{commitments.map((item,index)=><Line key={index} label={item.name} value={item.source}/>)}</dl></details>
      </Category></section>
      <section aria-label="Month purchases"><Category icon={ShoppingBag} title="Planned purchases" description={purchases.length?`${purchases.length} planned items`:'No planned purchases'} amount={row.purchases}>
        {purchases.length?<dl>{purchases.map(item=><Line key={item.id} label={item.name} value={formatCurrency(item.amount)}/>)}</dl>:<p className="ui-description">No planned purchases this month.</p>}
      </Category></section>
      {((row.investments ?? 0)>0||!!investmentCapital?.holdings.length)&&<section aria-label="Month investments"><Category icon={TrendingUp} title="Investments (定投)" description="This month's planned cash outflow" amount={row.investments??0}>{investmentCapital&&<><p className="ui-description">{investmentCapital.asOfMonth?`Recorded principal through ${investmentCapital.asOfMonth}.`:'Projected contributions from the forecast start.'} The monthly budget is added once across all tagged stocks.</p><dl>{investmentCapital.holdings.map(holding=><Line key={holding.id} label={holding.name} value={formatCurrency(holding.investedCapital??0)} note="Recorded contributed capital"/>)}<Line label="Additional planned contributions" value={formatCurrency(investmentCapital.planned)}/><Line label="Total capital through this month" value={formatCurrency(investmentCapital.total)} total/></dl></>}<p className="ui-description">No automatic account deduction, investment purchase or assumed returns. Separate from living expenses and emergency targets.</p></Category></section>}
      <section aria-label="Month reconciliation"><details className="month-detail-explanation"><summary>Balance calculation</summary><p className="ui-description">Opening + income + interest − expenses − installments − purchases − investments = closing.</p><dl>
        <Line label="Closing balance" value={formatCurrency(row.closing)} total/>
        <Line label="Net change (closing − opening)" value={signedChange}/>
      </dl></details></section>
    </div>
    <p className="month-forecast-notice"><Info size={18} aria-hidden="true"/><span>Forecast only · Not recorded transactions</span></p>
  </AppDrawer>;
}
