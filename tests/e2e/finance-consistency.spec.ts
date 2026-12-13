import { expect, test } from '@playwright/test';
import { DEFAULT_FINANCE_STATE, DEFAULT_GOALS_STATE } from '../../src/state/defaults';
import { activateLedger } from '../../src/utils/transactionLedger';
import { createFinanceForecast } from '../../src/utils/financeForecast';
import { monthKey } from '../../src/utils/plannedPurchaseForecast';
import { formatCurrency } from '../../src/utils/formatters';
import type { FinanceState } from '../../src/types/finance';
import type { ListItem } from '../../src/state/lists';

test('saved forecasts reconcile with table and never post actual money movements',async({page})=>{
  const today=new Date();
  const first=monthKey(today,1);
  const finance=activateLedger({...DEFAULT_FINANCE_STATE,holdings:[{id:'bank',name:'Bank',balance:10000,annualRatePercent:0,isEpf:false,isStock:false,placementDate:null,fixedDepositTenureMonths:null}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},subscriptions:[{id:'sub',name:'Bill',amount:100,billingCycle:'monthly',category:'other',isActive:true}],runway:{...DEFAULT_FINANCE_STATE.runway,monthlyBaseExpenses:1000,includeSubscriptions:true},timelinePurchases:[],timelineRules:[]},`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-01`,today);
  const goals={...DEFAULT_GOALS_STATE,monthlyIncome:3000,installmentItems:[]};
  const items: ListItem[]=[{id:'installment',kind:'commitment',name:'Three payments',price:100/3,totalPrice:100,months:3,startMonth:first,done:false},{id:'shop',kind:'purchase',name:'Wishlist item',price:100,done:false,purchasePlan:{enabled:false,mode:'installment',months:3,month:first}}];
  const entries: Record<string,string|null>={'lifecalc.finance':JSON.stringify(finance),'lifecalc.goals':JSON.stringify(goals),'lifecalc.lists':JSON.stringify(items)};
  await page.route('**/api/storage/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith('/status'))return route.fulfill({json:{initialized:true,keyCount:3}});
    if(path.endsWith('/batch')){const changes=route.request().postDataJSON().changes as Record<string,{value:string|null}>;for(const [key,change]of Object.entries(changes))entries[key]=change.value;return route.fulfill({json:{saved:true}});}
    const key=decodeURIComponent(path.slice('/api/storage/'.length));return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});
  });
  await page.goto('/finance/timeline');
  const table=page.getByRole('table',{name:'Projected cash flow by month'});
  await expect(table.locator('tbody tr').first().locator('td').nth(3).getByRole('button')).toHaveText('RM1,100.00');
  const planned=page.getByRole('region',{name:'Future wishlist items'});
  await planned.getByRole('checkbox',{name:'Wishlist item',exact:true}).click();
  await expect.poll(()=>JSON.parse(entries['lifecalc.lists']!).find((item:ListItem)=>item.id==='shop').purchasePlan.enabled).toBe(true);
  const rules=page.locator('.forecast-rules');
  await rules.getByRole('button',{name:'+ Add Rule',exact:true}).click();
  await page.getByRole('dialog').getByLabel('Increase (%)',{exact:true}).fill('10');
  await page.getByRole('dialog').getByRole('button',{name:'Save rule',exact:true}).click();
  await expect.poll(()=>JSON.parse(entries['lifecalc.finance']!).timelineRules.length).toBe(1);
  for(const months of [12,24,36]){
    await page.getByLabel('Forecast length',{exact:true}).selectOption(String(months));
    const current=JSON.parse(entries['lifecalc.finance']!) as FinanceState;
    const currentItems=JSON.parse(entries['lifecalc.lists']!) as ListItem[];
    const expected=createFinanceForecast(current,goals,currentItems,today,months).rows;
    await expect(page.locator('.timeline-controls strong')).toHaveText(formatCurrency(expected.at(-1)!.closing));
    await expect(table.locator('tbody tr')).toHaveCount(months);
    for(let index=0;index<3;index++){
      const cells=table.locator('tbody tr').nth(index).locator('td');
      await expect(cells.nth(4).getByRole('button')).toHaveText(formatCurrency(expected[index].commitments));
      await expect(cells.nth(5).getByRole('button')).toHaveText(formatCurrency(expected[index].purchases));
    }
    expect(current.holdings).toEqual(finance.holdings);
    expect(current.ledger).toEqual(finance.ledger);
    expect(currentItems.find(item=>item.id==='installment')).toEqual(items[0]);
  }
  await page.reload();
  await expect(table.locator('tbody tr').first().locator('td').nth(1).getByRole('button')).toHaveText('RM3,300.00');
  await expect(planned.getByRole('checkbox',{name:'Wishlist item',exact:true})).toBeChecked();
});
