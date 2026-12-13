import type {FinanceState} from '@/src/types/finance';
import type {GoalsState} from '@/src/types/goals';
import type {ListItem} from '@/src/state/lists';
import {createFinanceForecast} from './financeForecast';
import {monthKey,wishlistForecastPurchases} from './plannedPurchaseForecast';
import {monthDistance} from './installmentAmounts';

export interface PurchaseOption {id:string; label:string; total:number; months:number}
/** Payment cash flow is kept separate from the interest-inclusive forecast. */
export function purchaseCashImpact(a:ReturnType<typeof comparePurchaseOptions>['results'][number],b:ReturnType<typeof comparePurchaseOptions>['results'][number],start:string) {
  let paidA=0,paidB=0;
  const rows=a.rows.map((row,index)=>{
    paidA+=a.payments.filter(payment=>payment.month===row.month).reduce((sum,payment)=>sum+Math.round(payment.amount*100),0);
    paidB+=b.payments.filter(payment=>payment.month===row.month).reduce((sum,payment)=>sum+Math.round(payment.amount*100),0);
    return {month:row.month,paidA:paidA/100,paidB:paidB/100,cashDifference:(paidB-paidA)/100,balanceA:row.closing,balanceB:b.rows[index].closing,balanceDifference:row.closing-b.rows[index].closing};
  }).filter(row=>row.month>=start);
  const peak=rows.reduce((best,row)=>Math.abs(row.cashDifference)>Math.abs(best.cashDifference)?row:best,rows[0]);
  const cheaper=a.total<b.total?a:b.total<a.total?b:undefined;
  const direction=cheaper?.id===a.id?1:-1;
  // A lead must persist through the remaining comparison period, not merely appear for one month.
  const crossover=cheaper?rows.find((row,index)=>direction*row.cashDifference>0&&rows.slice(index).every(later=>direction*later.cashDifference>0)):undefined;
  const forecastCrossover=cheaper?rows.find((row,index)=>Math.round(direction*row.balanceDifference*100)>0&&rows.slice(index).every(later=>Math.round(direction*later.balanceDifference*100)>0)):undefined;
  const upfront=rows[0];
  const locked=a.months===1&&b.months>1?Math.max(0,-upfront.cashDifference):b.months===1&&a.months>1?Math.max(0,upfront.cashDifference):0;
  return {rows,peak,cheaper,crossover,forecastCrossover,upfront,locked};
}
/** Rank by displayed endpoint currency, so sub-cent differences are shown as ties. */
export function purchaseRecommendation(results:{id:string;label:string;final:number}[]) {
  const bestCents=Math.max(...results.map(result=>Math.round(result.final*100)));
  const winners=results.filter(result=>Math.round(result.final*100)===bestCents);
  const others=results.filter(result=>Math.round(result.final*100)<bestCents);
  const runnerUp=others.reduce<typeof results[number]|undefined>((best,result)=>!best||result.final>best.final?result:best,undefined);
  return {winners,runnerUp,advantage:runnerUp?(bestCents-Math.round(runnerUp.final*100))/100:0};
}
/** Isolated what-if forecasts. Prices include all fees; never posts or saves a purchase. */
export function comparePurchaseOptions(finance:FinanceState,goals:GoalsState,items:ListItem[],today:Date,startMonth:string,options:PurchaseOption[],replacedItemId?:string,startMonthOffset:0|1=0) {
  const offset=monthDistance(monthKey(today,startMonthOffset),startMonth);
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(startMonth)||!Number.isFinite(offset)||!options.length||offset<0||offset>24||options.some(option=>!Number.isFinite(option.total)||option.total<=0||option.total>999999999.99||!Number.isInteger(option.months)||option.months<1||option.months>600))throw new Error('Enter positive total prices, 1–600 payments and a start within the next 24 months.');
  const months=Math.max(12+offset,offset+Math.max(...options.map(option=>option.months)));
  // Replace the loaded wishlist item's impact, rather than counting it twice.
  const otherItems=items.filter(item=>item.id!==replacedItemId);
  const baseline=createFinanceForecast(finance,goals,otherItems,today,months,{startMonthOffset});
  const cheapest=Math.min(...options.map(option=>option.total));
  const results=options.map(option=>{
    const item:ListItem={id:'comparison-candidate',kind:'purchase',name:option.label,price:option.total,done:false,purchasePlan:{enabled:true,mode:option.months===1?'cash':'installment',months:option.months,month:startMonth}};
    const payments=wishlistForecastPurchases([item],startMonth);
    const rows=createFinanceForecast(finance,goals,[...otherItems,item],today,months,{startMonthOffset}).rows;
    const final=rows.at(-1)!.closing;
    const lostInterest=baseline.rows.reduce((sum,row,index)=>sum+row.interest-rows[index].interest,0);
    return {...option,payments,rows,final,lostInterest,extraCost:option.total-cheapest,lowest:Math.min(baseline.opening,...rows.map(row=>row.closing))};
  });
  return {results,baseline,months,endMonth:baseline.rows.at(-1)!.month,bestBalance:Math.max(...results.map(result=>result.final))};
}

