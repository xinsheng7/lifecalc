import type {FinanceState} from '@/src/types/finance';
import {monthDistance} from './installmentAmounts';

export function taggedInvestmentHoldings(finance:FinanceState) {
  return finance.holdings.filter(holding=>holding.isStock&&!holding.isEpf&&holding.recurringInvestment);
}

/** One shared contribution amount. The snapshot is principal, never valuation. */
export function investmentCapitalAt(finance:FinanceState,month:string,firstForecastMonth:string) {
  const holdings=taggedInvestmentHoldings(finance);
  const recorded=holdings.reduce((sum,holding)=>sum+(holding.investedCapital??0),0);
  const asOfMonth=holdings.length?finance.runway.investmentCapitalAsOfMonth:undefined;
  const projectedMonths=asOfMonth?Math.max(0,monthDistance(asOfMonth,month)):Math.max(0,monthDistance(firstForecastMonth,month)+1);
  const planned=projectedMonths*Math.max(0,finance.runway.monthlyInvestment??0);
  return {holdings,recorded,asOfMonth,planned,total:recorded+planned,projectedMonths};
}
