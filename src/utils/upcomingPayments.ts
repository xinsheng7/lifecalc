import type {FinanceState} from '@/src/types/finance';
import type {GoalsState} from '@/src/types/goals';
import {paymentAt,type ListItem} from '@/src/state/lists';
import {getLocalDateIso} from './formatters';
import {isLedgerDate} from './transactionLedger';
import {addWorkflowMonths,unpaidTrackedPayment,workflowPaid} from './financeWorkflows';
import {calculatePurchaseCommitment} from './yieldCalculator';
import {goalInstallmentAt} from './goalInstallments';
import {createFinanceForecast} from './financeForecast';
import {monthDistance} from './installmentAmounts';

export type UpcomingPayment={id:string;name:string;date:string;days:number;amount:number;source:'Subscription'|'Lists'|'Goals'|'Purchase planner'};
export function upcomingPayments(finance:FinanceState,goals:GoalsState,items:ListItem[],now=new Date()) {
  const today=getLocalDateIso(now),month=today.slice(0,7),todayMs=Date.parse(`${today}T00:00:00Z`);
  const dated:UpcomingPayment[]=[],undated:{id:string;name:string;source:UpcomingPayment['source'];amount:number;month?:string}[]=[];
  const add=(id:string,name:string,date:string,amount:number,source:UpcomingPayment['source'])=>{
    if(amount>0&&isLedgerDate(date))dated.push({id,name,date,amount,source,days:Math.round((Date.parse(`${date}T00:00:00Z`)-todayMs)/86400000)});
  };
  for(const sub of finance.subscriptions.filter(sub=>sub.isActive&&sub.amount>0)){
    if(!sub.renewalDate||!isLedgerDate(sub.renewalDate)||sub.startDate&&sub.renewalDate<sub.startDate){
      undated.push({id:sub.id,name:sub.name,source:'Subscription',amount:sub.amount});continue;
    }
    const anchor=sub.billingAnchorDay??Number(sub.renewalDate.slice(8));
    // Keep overdue reminders overdue; never silently advance an unpaid saved renewal.
    for(let occurrence=0;occurrence<3;occurrence++){
      const date=addWorkflowMonths(sub.renewalDate,occurrence*(sub.billingCycle==='annual'?12:1),anchor);
      const amount=Math.max(0,Math.round(sub.amount*100)-workflowPaid(finance,'subscription',sub.id,date))/100;
      add(`sub:${sub.id}:${date}`,sub.name,date,amount,'Subscription');
      const days=(Date.parse(`${date}T00:00:00Z`)-todayMs)/86400000;
      if(days<0||days>30)break;
    }
  }
  for(const item of items.filter(item=>item.kind==='commitment'&&!item.done)){
    if(item.scheduledPayments){
      for(const p of item.scheduledPayments)add(`list:${item.id}:${p.id}`,item.name,p.date,Math.max(0,p.amountCents-(item.paidPayments?.[p.id]??0))/100,'Lists');
    }else{
      const dueMonth=item.startMonth&&item.startMonth>month?item.startMonth:month;
      const amount=paymentAt(item,monthDistance(month,dueMonth),now);
      if(amount>0)undated.push({id:item.id,name:item.name,source:'Lists',amount,month:dueMonth});
    }
  }
  for(const item of goals.installmentItems??[]){
    const dueMonth=item.startMonth>month?item.startMonth:month;
    const amount=goalInstallmentAt(item,dueMonth);
    if(amount>0)undated.push({id:item.id,name:item.name,source:'Goals',amount,month:dueMonth});
  }
  if(finance.purchase.paymentMode==='installment'&&finance.purchase.isActiveCommitment!==false){
    for(const p of calculatePurchaseCommitment(finance.purchase,0,0,0,0,now).payoffSchedule)add(`purchase:${p.dueDate}`,finance.purchase.name||'Purchase installment',p.dueDate,unpaidTrackedPayment(finance,p.dueDate,p.payment),'Purchase planner');
  }
  dated.sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  const upcoming=dated.filter(p=>p.days>=0&&p.days<=30),overdue=dated.filter(p=>p.days<0);
  const forecast=createFinanceForecast(finance,goals,items,now,1);
  const commitments=forecast.commitmentDetails(month,0).reduce((sum,p)=>sum+p.amount,0);
  return {upcoming,overdue,next:dated.find(p=>p.days>30),undated,commitments,total:upcoming.reduce((sum,p)=>sum+Math.round(p.amount*100),0)/100,month};
}
