import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { TrendingUp, Gift, Wallet, Pencil, Trash2, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { FinanceState, TimelineRule } from '@/src/types/finance';
import { applyTimelineRules, expenseRulesOverlap, isTimelineRules } from '@/src/utils/timelineRules';
import { formatCurrency } from '@/src/utils/formatters';
import { useDialogBackdropDismiss } from '@/src/utils/dialogBackdrop';
import { PaymentChoices } from './PaymentChoices';
import './savings-impact.css';
import './planned-purchases.css';
import './forecast-rules.css';

const types = { raise: { title:'Salary increase', hint:'Earn more from a chosen month', icon:TrendingUp }, bonus: { title:'Bonus', hint:'Extra income once or each year', icon:Gift }, expenses: { title:'Living expenses', hint:'Set different spending for chosen months', icon:Wallet } };
const validMonth = (key: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
const labelMonth = (key: string) => validMonth(key) ? new Date(`${key}-01T12:00:00`).toLocaleDateString('en-MY',{month:'short',year:'numeric'}) : 'your chosen month';
const monthName = (key: string) => validMonth(key) ? new Date(`${key}-01T12:00:00`).toLocaleDateString('en-MY',{month:'long'}) : 'the chosen month';
function draftOf(kind: TimelineRule['kind'], month: string): TimelineRule { return { id:crypto.randomUUID(), name:types[kind].title, kind, enabled:true, unit:kind==='bonus'?'salary':kind==='raise'?'percent':'amount', value:kind==='bonus'?1:0, startMonth:month, repeat:kind==='raise'?'ongoing':'once' }; }
function timing(rule: TimelineRule) { return rule.repeat==='once' ? `${labelMonth(rule.startMonth)} only` : rule.repeat==='annual' ? `Every ${monthName(rule.startMonth)} from ${labelMonth(rule.startMonth)}${rule.endMonth?` through ${labelMonth(rule.endMonth)}`:''}` : `From ${labelMonth(rule.startMonth)}${rule.endMonth?` through ${labelMonth(rule.endMonth)}`:''}`; }
function summary(rule: TimelineRule, rules: TimelineRule[], income: number, expenses: number) {
  const salary = applyTimelineRules(rules.filter(item=>item.kind==='raise'),rule.startMonth,income,expenses).income;
  const amount = rule.unit==='percent' ? income*rule.value/100 : rule.unit==='salary' ? salary*rule.value : rule.value;
  return `${rule.kind==='expenses'?'': '+'}${formatCurrency(amount)}${rule.kind==='raise'?' / month':rule.kind==='bonus'?' bonus':' living costs / month'} · ${timing(rule)}`;
}

export function TimelineRules({ rules, firstMonth, onChange, monthlyIncome, baseExpenses }: { rules: TimelineRule[]; firstMonth: string; monthlyIncome: number; baseExpenses: number; onChange: (update: (state: FinanceState) => FinanceState) => Promise<boolean> }) {
  const [draft,setDraft]=useState<TimelineRule|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const backdropDismiss=useDialogBackdropDismiss(()=>dialog.current?.close(), busy);
  useEffect(()=>{if(draft&&dialog.current&&!dialog.current.open)dialog.current.showModal();},[draft]);
  useEffect(()=>{if(!message||message.includes('retry'))return;const timer=window.setTimeout(()=>setMessage(''),4500);return()=>clearTimeout(timer);},[message]);
  const validDraft = draft && isTimelineRules([{...draft,name:draft.name.trim()}]);
  const conflicts = validDraft ? rules.filter(rule=>expenseRulesOverlap(draft,rule)) : [];
  const overlappingRules = rules.filter(rule=>rules.some(other=>expenseRulesOverlap(rule,other)));
  const editing = !!draft && rules.some(rule=>rule.id===draft.id);
  async function write(update: (state: FinanceState)=>FinanceState, success: string) {
    setBusy(true);setError('');
    try {const saved=await onChange(update);setMessage(saved?success:'Saving will retry; check storage status.');return saved;}
    catch {setError('Unable to save. Please try again.');return false;}
    finally {setBusy(false);}
  }
  async function save(event: FormEvent) {
    event.preventDefault();if(!draft||busy)return;
    const rule={...draft,name:draft.name.trim()};
    if(!isTimelineRules([rule])){setError('Check the name, amount and month range. End month must follow start month.');return;}
    if(await write(state=>({...state,timelineRules:[...(state.timelineRules??[]).filter(item=>item.id!==rule.id),rule]}),'Rule saved. Forecast updated.'))setDraft(null);
  }
  function changeType(kind: TimelineRule['kind']) {
    if(!draft || draft.kind===kind)return;
    const next=draftOf(kind,draft.startMonth);
    setDraft({...next,id:draft.id,enabled:draft.enabled,name:draft.name===types[draft.kind].title?next.name:draft.name});setError('');
  }
  return <section className="card timeline-rules forecast-rules" aria-labelledby="timeline-rules-title">
    <header className="forecast-rules-heading"><div><h3 id="timeline-rules-title">Forecast Rules</h3><p>Planned changes to your Balance Timeline.</p></div><div className="forecast-rules-heading-actions"><p role="status" className={`forecast-rule-status${message.includes('retry')?' is-warning':''}`}>{message?<><CheckCircle2 size={14} aria-hidden="true"/><span>{message}</span></>:null}</p><button type="button" disabled={busy} onClick={()=>{setDraft(draftOf('raise',firstMonth));setError('');}}>+ Add Rule</button></div></header>
    {!rules.length&&<p className="forecast-rules-empty">Plan a pay rise, a bonus or a month with different living costs.</p>}
    <ul className="forecast-rules-list">{rules.map(rule=>{const Icon=types[rule.kind].icon;return <li key={rule.id} data-enabled={rule.enabled}>
      <i className="impact-icon-tile"><Icon size={18} aria-hidden="true"/></i><div className="forecast-rule-identity"><strong>{rule.name}</strong><small>{summary(rule,rules,monthlyIncome,baseExpenses)}</small></div>
      <button type="button" className="forecast-rule-switch" role="switch" aria-label={`Rule ${rule.name} enabled`} aria-checked={rule.enabled} disabled={busy} onClick={()=>void write(state=>({...state,timelineRules:(state.timelineRules??[]).map(item=>item.id===rule.id?{...item,enabled:!item.enabled}:item)}),'Rule updated. Forecast updated.')}><span aria-hidden="true"><i/></span>{rule.enabled?'Enabled':'Disabled'}</button>
      <div className="forecast-rule-actions"><button type="button" disabled={busy} aria-label={`Edit rule ${rule.name}`} title="Edit rule" onClick={()=>{setDraft({...rule});setError('');}}><Pencil size={16} aria-hidden="true"/></button><button type="button" disabled={busy} aria-label={`Delete rule ${rule.name}`} title="Delete rule" onClick={()=>{if(window.confirm(`Delete rule “${rule.name}”?`))void write(state=>({...state,timelineRules:(state.timelineRules??[]).filter(item=>item.id!==rule.id)}),'Rule deleted. Forecast updated.');}}><Trash2 size={16} aria-hidden="true"/></button></div>
    </li>;})}</ul>
    {overlappingRules.length>0&&<p className="forecast-rule-overlap-note" role="note"><AlertTriangle size={16} aria-hidden="true"/>{overlappingRules.length} enabled living-cost rules overlap. The last saved matching rule takes priority.</p>}
    <details className="forecast-rule-order"><summary>How rules combine</summary><p>Salary increases add to your baseline take-home salary. Bonuses are added afterwards. Living-cost rules replace base living expenses; subscriptions remain separate.</p><p>For overlapping living-cost rules, the last saved matching enabled rule wins. Saving an edit moves that rule to the end of the list.</p></details>
    {!draft&&error&&<p role="alert">{error}</p>}
    {draft&&<dialog ref={dialog} className="impact-drawer finance-page planned-purchase-drawer forecast-rule-drawer" aria-label={editing?'Edit forecast rule':'Add forecast rule'} onClose={()=>setDraft(null)} onCancel={e=>{if(busy)e.preventDefault();}} {...backdropDismiss}>
      <form className="impact-entry" onSubmit={save} aria-label="Forecast rule editor"><header className="impact-drawer-header"><h3>{editing?'Edit rule':'Add rule'}</h3><button type="button" aria-label="Close rule editor" disabled={busy} onClick={()=>dialog.current?.close()}><X size={18} aria-hidden="true"/></button></header>
      <div className="impact-drawer-body"><fieldset className="forecast-rule-types"><legend>What is changing?</legend><div>{(Object.keys(types) as TimelineRule['kind'][]).map(kind=>{const Icon=types[kind].icon;return <button type="button" key={kind} aria-pressed={draft.kind===kind} disabled={busy} onClick={()=>changeType(kind)}><Icon size={18} aria-hidden="true"/><span><strong>{types[kind].title}</strong><small>{types[kind].hint}</small></span></button>;})}</div></fieldset>
      <div className="impact-form-grid"><label>Rule name<input autoFocus required maxLength={200} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
      {draft.kind!=='expenses'&&<PaymentChoices label="Amount type" value={draft.unit} options={draft.kind==='raise'?[{value:'percent',label:'Percentage (%)'},{value:'amount',label:'Extra RM / month'}]:[{value:'salary',label:'Months of salary'},{value:'amount',label:'Fixed RM'}]} onChange={unit=>setDraft({...draft,unit,value:unit==='salary'?1:0})}/>}
      <label>{draft.unit==='salary'?'Salary months':draft.unit==='percent'?'Increase (%)':draft.kind==='expenses'?'Override monthly living expenses (RM)':'Amount (RM)'}<input type="number" required min="0" max="999999999.99" step="0.01" value={Number.isFinite(draft.value)?draft.value:''} onChange={e=>setDraft({...draft,value:e.target.value===''?NaN:Number(e.target.value)})}/></label>
      <label>Starting month<input type="month" required value={draft.startMonth} onChange={e=>setDraft({...draft,startMonth:e.target.value})}/></label>
      {draft.kind!=='raise'&&<PaymentChoices label={draft.kind==='bonus'?'When will you receive it?':'Which months have this spending?'} value={draft.repeat} options={draft.kind==='bonus'?[{value:'once',label:`Only ${labelMonth(draft.startMonth)}`},{value:'annual',label:`Every ${monthName(draft.startMonth)}`}]:[{value:'once',label:`Only ${labelMonth(draft.startMonth)}`},{value:'ongoing',label:`Monthly from ${labelMonth(draft.startMonth)}`},{value:'annual',label:`Every ${monthName(draft.startMonth)}`}]} onChange={repeat=>setDraft({...draft,repeat,endMonth:undefined})}/>}
      {draft.repeat!=='once'&&<label>End month (optional)<input type="month" min={draft.startMonth} value={draft.endMonth??''} onChange={e=>setDraft({...draft,endMonth:e.target.value||undefined})}/></label>}
      </div>
      <div className="forecast-rule-preview" aria-live="polite"><span>Forecast preview</span><strong>{validDraft?summary(draft,rules,monthlyIncome,baseExpenses):'Enter a valid amount and month to see the impact.'}</strong><p>{draft.kind==='expenses'?`Replaces the ${formatCurrency(baseExpenses)}/month base budget in these months. Included subscriptions are added separately.`:draft.kind==='raise'?`Baseline salary: ${formatCurrency(monthlyIncome)}/month. Percentage increases do not compound each month.`:'Salary-based bonuses use the salary for that month, including enabled pay-rise rules.'}</p><small>Applies to Balance Timeline’s monthly breakdown, closing balances and chart after saving. Actual account balances stay unchanged.{!draft.enabled?' This rule is currently disabled.':''}</small></div>
      {conflicts.length>0&&<div className="forecast-rule-conflict" role="alert"><AlertTriangle size={18} aria-hidden="true"/><div><strong>Overlapping living-cost rules</strong><p>Also matches months covered by {conflicts.map(rule=>`“${rule.name}”`).join(', ')}. Saving this rule gives it priority in those months while enabled.</p></div></div>}
      {error&&<p role="alert">{error}</p>}</div><footer className="impact-actions impact-drawer-footer"><button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</button><button type="submit" disabled={busy}>{busy?'Saving…':'Save rule'}</button></footer></form>
    </dialog>}
  </section>;
}
