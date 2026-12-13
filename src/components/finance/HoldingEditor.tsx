import { useState } from 'react';
import {monthKey} from '@/src/utils/plannedPurchaseForecast';
import type { FormEvent } from 'react';
import { AppDrawer, DrawerActions } from '@/src/components/common/AppDrawer';
import { NumberInput } from '@/src/components/common/NumberInput';
import { TextInput } from '@/src/components/common/TextInput';
import { PaymentChoices } from './PaymentChoices';
import type { CashHolding, GoalTag } from '@/src/types/finance';
import { formatCurrency } from '@/src/utils/formatters';
import { isFixedDeposit, getFixedDepositDates, calculateFixedDepositMaturityValue } from '@/src/utils/yieldCalculator';

export function HoldingEditor({ holding, isNew=false, onClose, onSave,capitalAsOfMonth }: { holding:CashHolding; capitalAsOfMonth?:string; isNew?:boolean; onClose:()=>void; onSave:(holding:CashHolding)=>void|Promise<unknown> }) {
  const [draft,setDraft]=useState({...holding}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [zeroCapitalConfirmed,setZeroCapitalConfirmed]=useState(false);
  const update=(patch:Partial<CashHolding>)=>setDraft(current=>({...current,...patch}));
  const fd=isFixedDeposit(draft),stock=draft.isStock===true;
  async function save(event:FormEvent) {
    event.preventDefault();if(busy)return;
    if(!draft.name.trim()||!Number.isFinite(draft.balance)||draft.balance<0||!Number.isFinite(draft.annualRatePercent)||draft.annualRatePercent<0){setError('Enter a name and valid non-negative balance and rate.');return;}
    if(stock&&draft.recurringInvestment&&(!Number.isFinite(draft.investedCapital)||draft.investedCapital!<0)){setError('Enter the recorded contributed capital, separate from market value.');return;}
    if(stock&&draft.recurringInvestment&&draft.balance>0&&draft.investedCapital===0&&!zeroCapitalConfirmed){setError('Set your starting invested capital, or confirm that this recurring plan has no invested capital yet.');return;}
    setBusy(true);
    try {const saved=await onSave({...draft,name:draft.name.trim()});if(saved!==false)onClose();else setError('Saving will retry; check storage status.');}
    catch(reason){setError(reason instanceof Error?reason.message:'Unable to save account.');}finally{setBusy(false);}
  }
  return <AppDrawer open title={isNew?'Add account':'Edit account'} onClose={onClose} onSubmit={save} busy={busy} className="finance-page" footer={<DrawerActions onCancel={onClose} busy={busy} label={isNew?'Add account':'Save account'}/>}>
    <div className="ui-fields"><TextInput id={`holding-${holding.id}-name`} label="Account name" value={draft.name} onChange={name=>update({name})}/>
      <NumberInput id={`holding-${holding.id}-balance`} label={fd?'Principal':stock?'Market value':'Balance'} value={draft.balance} onChange={balance=>update({balance})} prefix="RM" step={0.01}/>
      {!stock&&<NumberInput id={`holding-${holding.id}-yield`} label={draft.isEpf?'Annual dividend assumption':'Annual yield'} value={draft.annualRatePercent} onChange={annualRatePercent=>update({annualRatePercent})} suffix="% p.a." step={0.01}/>}
      {stock&&<section className="holding-recurring-plan"><label className="holding-recurring-toggle"><input type="checkbox" checked={draft.recurringInvestment===true} onChange={event=>{setZeroCapitalConfirmed(false);update({recurringInvestment:event.target.checked,investedCapital:draft.investedCapital??0});}}/><span>Recurring investment plan (定投)</span></label>{draft.recurringInvestment&&<><NumberInput id={`holding-${holding.id}-capital`} label="Recorded invested capital" value={draft.investedCapital??0} onChange={investedCapital=>update({investedCapital})} prefix="RM" step={0.01} hint="Your contributed principal, not today's market value. Include only capital belonging to this recurring plan."/>{(draft.investedCapital??0)===0&&draft.balance>0&&<div className="holding-capital-confirmation"><p className="ui-description">Your market value is {formatCurrency(draft.balance)}, but starting invested capital is zero. Confirm the contributed amount so the breakdown starts correctly.</p><button type="button" className="ui-button ui-secondary" onClick={()=>update({investedCapital:draft.balance})}>Use {formatCurrency(draft.balance)} as starting capital</button><span className="input-hint">Use this only if market value equals the capital you contributed. Otherwise enter the actual principal above.</span><label className="holding-recurring-toggle"><input type="checkbox" checked={zeroCapitalConfirmed} onChange={event=>{setZeroCapitalConfirmed(event.target.checked);update({investedCapital:0});}}/><span>This plan has no invested capital yet</span></label></div>}<p className="ui-description">Uses the single Monthly budget investment amount across all tagged stocks. Recorded through {capitalAsOfMonth??monthKey(new Date())} · shared with all tagged stocks. Change this checkpoint in Monthly budget. Contributions through that month are already included; later months are projected.</p></>}</section>}
      <PaymentChoices label="Purpose" value={draft.goalTag??'general'} options={[{value:'general',label:'General'},{value:'emergency',label:'Emergency'},{value:'sinking_fund',label:'Sinking fund'},{value:'investment',label:'Investment'}]} onChange={goalTag=>update({goalTag:goalTag as GoalTag})}/>
      {fd&&<><NumberInput id={`holding-${holding.id}-tenure`} label="FD tenure" value={draft.fixedDepositTenureMonths??12} onChange={fixedDepositTenureMonths=>update({fixedDepositTenureMonths})} suffix="months" min={1} integer step={1}/><label>Placement date<input type="date" value={draft.placementDate??''} onChange={event=>update({placementDate:event.target.value||null})}/></label><p className="ui-description">Expected maturity value: {formatCurrency(calculateFixedDepositMaturityValue(draft))} · {getFixedDepositDates(draft)?.maturity.toLocaleDateString('en-MY')}. Simple interest; no automatic renewal.</p></>}
      {draft.isEpf&&<p className="ui-description">EPF is excluded from liquid cash and emergency runway. Dividend yield is an estimate.</p>}
      {stock&&<p className="ui-description">Use current market value. Stocks are excluded from liquid cash; future gains are not assumed.</p>}
    </div>{error&&<p role="alert">{error}</p>}
  </AppDrawer>;
}
