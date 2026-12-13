import type { FinanceState } from '@/src/types/finance';
import type { GoalsState } from '@/src/types/goals';
import { paymentAt } from '@/src/state/lists';
import type { ListItem } from '@/src/state/lists';
import { calculatePortfolioBalance, calculatePurchaseCommitment, calculateWeightedAnnualRate, getLiquidHoldings } from './yieldCalculator';
import { calculateSubscriptionTotals, subscriptionMonthlyTotalForMonth } from './subscriptionCalculator';
import { unpaidTrackedPayment } from './financeWorkflows';
import { projectTimeline } from './financeTimeline';
import { goalInstallmentAt } from './goalInstallments';
import { monthKey, wishlistForecastPurchases } from './plannedPurchaseForecast';
import { getHouseholdExpenses, getMonthlyLivingExpenses, getMonthlyInvestment } from './runwayCalculator';
import {taggedInvestmentHoldings} from './investmentCapital';

export function createFinanceForecast(finance: FinanceState, goals: GoalsState, items: ListItem[], today: Date, months: number, options: { commitments?: boolean; shopping?: boolean; startMonthOffset?: 0 | 1; incomeForMonth?: (month: string, offset: number) => number } = {}) {
  const startMonthOffset = options.startMonthOffset ?? 0;
  const liquid=getLiquidHoldings(finance.holdings);
  const opening=calculatePortfolioBalance(liquid), rate=calculateWeightedAnnualRate(liquid);
  const livingExpenses=getMonthlyLivingExpenses(finance.runway);
  const subscriptions=finance.runway.includeSubscriptions?calculateSubscriptionTotals(finance.subscriptions).monthlyTotal:0;
  const householdExpenses=getHouseholdExpenses(finance.runway);
  const investment=getMonthlyInvestment(finance.runway);
  const expenses=livingExpenses+subscriptions;
  const subscriptionExpenses=(month:string)=>finance.runway.includeSubscriptions?subscriptionMonthlyTotalForMonth(finance.subscriptions,month):0;
  const schedule=finance.purchase.paymentMode==='installment'&&finance.purchase.isActiveCommitment!==false?calculatePurchaseCommitment(finance.purchase,0,0,0,0,today).payoffSchedule:[];
  const commitmentDetails=(month:string,offset:number)=>{
    if(options.commitments===false)return [];
    return [
      ...items.filter(item=>item.kind==='commitment').map(item=>({name:item.name,amount:paymentAt(item,offset,today),source:'Lists'})),
      ...(goals.installmentItems??[]).map(item=>({name:item.name,amount:goalInstallmentAt(item,month),source:'Goals'})),
      ...schedule.filter(item=>item.dueDate.startsWith(month)).map(item=>({name:finance.purchase.name||'Purchase installment',amount:unpaidTrackedPayment(finance,item.dueDate,item.payment),source:'Purchase planner'})),
    ].filter(item=>item.amount>0);
  };
  const purchases=[...(finance.timelinePurchases??[]),...(options.shopping===false?[]:wishlistForecastPurchases(items,monthKey(today,startMonthOffset)))];
  const rows=projectTimeline({opening,income:goals.monthlyIncome,incomeForMonth:options.incomeForMonth,annualRate:rate,expenses:livingExpenses,subscriptions:subscriptionExpenses,monthlyInvestment:investment,investmentRecordedThrough:taggedInvestmentHoldings(finance).length?finance.runway.investmentCapitalAsOfMonth:undefined,baseExpenses:finance.runway.monthlyBaseExpenses,rules:finance.timelineRules,purchases,today,months,startMonthOffset,commitments:(month,offset)=>commitmentDetails(month,offset).reduce((sum,item)=>sum+item.amount,0)});
  return { opening,rate,subscriptions,householdExpenses,investment,expenses,purchases,commitmentDetails,rows };
}
