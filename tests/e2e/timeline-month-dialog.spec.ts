import {expect,test} from '@playwright/test';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE} from '../../src/state/defaults';

test.beforeEach(async({page})=>{
 await page.clock.setFixedTime(new Date('2026-11-06T04:00:00Z'));
 const entries:Record<string,string|null>={
  'lifecalc.finance':JSON.stringify({...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:37240,annualRatePercent:0}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{monthlyBaseExpenses:900,monthlyHouseholdContribution:500,includeSubscriptions:true,targetRunwayMonths:6},subscriptions:[{id:'monthly',name:'Mobile bill',amount:40,billingCycle:'monthly',category:'utilities',isActive:true},{id:'annual',name:'Cloud backup',amount:120,billingCycle:'annual',category:'software',isActive:true},{id:'paused',name:'Paused service',amount:999,billingCycle:'monthly',category:'other',isActive:false}],timelinePurchases:[{id:'manual',name:'Laptop with an extended warranty and accessories for the home office',amount:250,month:'2026-11'}],timelineRules:[{id:'raise',name:'Salary increase',enabled:true,kind:'raise',unit:'amount',value:500,startMonth:'2026-11',repeat:'ongoing'},{id:'bonus',name:'November bonus',enabled:true,kind:'bonus',unit:'amount',value:1000,startMonth:'2026-11',repeat:'once'},{id:'cost',name:'November spending',enabled:true,kind:'expenses',unit:'amount',value:700,startMonth:'2026-11',repeat:'once'}]}),
  'lifecalc.goals':JSON.stringify({...DEFAULT_GOALS_STATE,monthlyIncome:4300,installmentItems:[{id:'extra',name:'Additional loan',monthlyPayment:50,startMonth:'2026-11',endMonth:'2026-12'}]}),
  'lifecalc.lists':JSON.stringify([{id:'phone',kind:'commitment',name:'Phone installment',price:100,totalPrice:300,months:3,startMonth:'2026-11',done:false},{id:'tracked',kind:'commitment',name:'Tracked plan',price:200,totalPrice:200,months:1,startMonth:'2026-11',done:false,scheduledPayments:[{id:'due',date:'2026-11-10',amountCents:20000}],paidPayments:{due:5000}},{id:'wishlist',kind:'purchase',name:'Headphones',price:100,done:false,purchasePlan:{enabled:true,mode:'cash',month:'2026-11',months:1}}]),
 };
 await page.route('**/api/storage/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/status'))return route.fulfill({json:{initialized:true,keyCount:3}});
  if(path.endsWith('/batch')){for(const[key,change]of Object.entries(route.request().postDataJSON().changes as Record<string,{value:string|null}>))entries[key]=change.value;return route.fulfill({json:{saved:true}});}
  const key=decodeURIComponent(path.slice('/api/storage/'.length));return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});
 });
 await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));
});

test('month dialog reconciles all itemized forecast data and preserves other interactions',async({page})=>{
 await page.goto('/finance/timeline');
 const trigger=page.getByRole('button',{name:'Open 2026-11 month details',exact:true});await trigger.click();
 let dialog=page.getByRole('dialog',{name:'November 2026',exact:true});await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('heading',{name:'November 2026',exact:true})).toBeVisible();await expect(dialog.getByText('Monthly cash flow · Forecast',{exact:true})).toBeVisible();await expect(dialog.getByRole('button',{name:'Close',exact:true})).toHaveCount(0);await expect(dialog.locator('.month-category[open]')).toHaveCount(0);
 await expect(dialog.locator('.month-detail-summary')).toContainText('RM37,240.00');await expect(dialog.locator('.month-detail-summary')).toContainText('+RM3,900.00');await expect(dialog.locator('.month-detail-summary')).toContainText('RM41,140.00');
 await expect(dialog.locator('.month-flow-totals')).toContainText('RM5,800.00');await expect(dialog.locator('.month-flow-totals')).toContainText('RM1,900.00');
 await expect(dialog.getByRole('img',{name:'Net saved: RM3,900.00 (67.2%). Outflow: RM1,900.00 (32.8%).',exact:true})).toBeVisible();
 const ratio=await dialog.locator('.month-flow-bar').evaluate(bar=>bar.querySelector('span')!.getBoundingClientRect().width/bar.getBoundingClientRect().width);expect(ratio).toBeCloseTo(3900/5800,2);
 for(const summary of await dialog.locator('.month-category > summary').all())await summary.click();
 const income=dialog.getByRole('region',{name:'Month income',exact:true});await expect(income).toContainText('Take-home salary');await expect(income).toContainText('Salary increase');await expect(income).toContainText('November bonus');await expect(income.locator('.month-section-total')).toHaveText('RM5,800.00');
 const expenses=dialog.getByRole('region',{name:'Month expenses',exact:true});await expect(expenses).toContainText('Override: November spending');await expect(expenses).toContainText('Household contribution (家用)');await expect(expenses).toContainText('RM500.00');await expenses.locator('.month-detail-subscriptions > summary').click();await expect(expenses.locator('dt').filter({hasText:'Mobile bill'})).toBeVisible();await expect(expenses).toContainText('Cloud backup');await expect(expenses).toContainText('RM10.00');await expect(expenses).not.toContainText('Paused service');await expect(expenses.locator('.month-section-total')).toHaveText('RM1,250.00');
 const installments=dialog.getByRole('region',{name:'Month installments',exact:true});await expect(installments).toContainText('Phone installment');await expect(installments).toContainText('Additional loan');await expect(installments).toContainText('Tracked plan');await expect(installments).toContainText('RM150.00');await expect(installments.locator('.month-section-total')).toHaveText('RM300.00');
 const purchases=dialog.getByRole('region',{name:'Month purchases',exact:true});await expect(purchases).toContainText('Laptop with an extended warranty');await expect(purchases).toContainText('Headphones');await expect(purchases.locator('.month-section-total')).toHaveText('RM350.00');
 await dialog.getByRole('region',{name:'Month interest'}).locator('.month-detail-explanation > summary').click();await expect(dialog.getByRole('region',{name:'Month interest'}).getByText('Effective monthly yield',{exact:true})).toBeVisible();await installments.locator('.month-detail-explanation > summary').click();await expect(installments.getByText('Goals',{exact:true})).toBeVisible();await dialog.getByRole('region',{name:'Month reconciliation'}).locator('summary').click();await expect(dialog.getByRole('region',{name:'Month reconciliation'})).toContainText('Opening + income + interest');
 await dialog.getByRole('button',{name:'Close November 2026',exact:true}).click();await expect(trigger).toBeFocused();
 await page.getByRole('button',{name:'2026-11 Closing balance details',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('tooltip').filter({visible:true})).toContainText('+RM3,900.00');await page.keyboard.press('Escape');
 await page.locator('.timeline-table-wrap tbody tr').nth(1).locator('[data-label="Opening balance"]').click();dialog=page.getByRole('dialog',{name:'December 2026',exact:true});await expect(dialog).toBeVisible();await expect(dialog.getByRole('region',{name:'Month income'})).not.toContainText('November bonus');await expect(dialog.getByRole('region',{name:'Month purchases'})).toContainText('No planned purchases this month.');await page.keyboard.press('Escape');
 await page.goto('/finance/accounts');await page.getByRole('button',{name:/^Edit .+ balance$/}).first().click();await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue('37240');
});

test('month dialog stays centered, scrollable and keyboard accessible at all widths',async({page,isMobile})=>{
 test.setTimeout(90000);await page.goto('/finance/timeline');
 const trigger=page.getByRole('button',{name:'Open 2026-11 month details',exact:true});
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});
  await trigger.scrollIntoViewIfNeeded();const triggerAlignment=await trigger.evaluate(button=>{const outer=button.getBoundingClientRect();return [...button.children].map(child=>{const inner=child.getBoundingClientRect();return Math.abs(outer.y+outer.height/2-inner.y-inner.height/2);});});expect(triggerAlignment).toHaveLength(2);for(const delta of triggerAlignment)expect(delta).toBeLessThanOrEqual(1);
  if(isMobile)await trigger.tap();else {await trigger.focus();await page.keyboard.press('Enter');}
  const dialog=page.getByRole('dialog',{name:'November 2026',exact:true});await expect(dialog).toBeVisible();const box=(await dialog.boundingBox())!;expect(Math.abs(box.x+box.width/2-width/2)).toBeLessThanOrEqual(1);expect(Math.abs(box.y+box.height/2-450)).toBeLessThanOrEqual(1);expect(box.width).toBeLessThanOrEqual(width-24);
  const layout=await dialog.evaluate(node=>{const body=node.querySelector('.ui-drawer-body')!,header=node.querySelector('.ui-drawer-header')!,close=header.querySelector('button')!,outer=close.getBoundingClientRect(),inner=close.querySelector('svg')!.getBoundingClientRect();return{overflow:node.scrollWidth-node.clientWidth,bodyOverflow:body.scrollWidth-body.clientWidth,bodyHeight:body.clientHeight,bodyScrollHeight:body.scrollHeight,bodyBottom:body.getBoundingClientRect().bottom,dialogBottom:node.getBoundingClientRect().bottom,heroHeight:node.querySelector('.month-detail-summary')!.getBoundingClientRect().height,closeCenter:Math.abs(outer.y+outer.height/2-inner.y-inner.height/2)};});
  expect(layout.overflow).toBeLessThanOrEqual(1);expect(layout.bodyOverflow).toBeLessThanOrEqual(1);expect(layout.bodyBottom).toBeLessThanOrEqual(layout.dialogBottom);expect(layout.closeCenter).toBeLessThanOrEqual(1);expect(layout.heroHeight).toBeLessThanOrEqual(160);await expect(dialog.locator('.ui-drawer-footer')).toHaveCount(0);await expect(dialog.locator('.month-category[open]')).toHaveCount(0);
  const sections=await dialog.locator('.month-section-header').evaluateAll(headers=>headers.map(header=>{const box=header.getBoundingClientRect(),title=header.querySelector('h3')!.getBoundingClientRect(),amount=header.querySelector('strong')!.getBoundingClientRect();return{titleLeft:title.x,amountRight:amount.right,top:box.y,deltas:[...header.children].map(child=>{const r=child.getBoundingClientRect();return Math.abs(r.y+r.height/2-box.y-box.height/2);})};}));expect(sections).toHaveLength(5);for(let i=0;i<sections.length;i++){expect(Math.abs(sections[i].titleLeft-sections[0].titleLeft)).toBeLessThanOrEqual(1);expect(Math.abs(sections[i].amountRight-sections[0].amountRight)).toBeLessThanOrEqual(1);for(const delta of sections[i].deltas)expect(delta).toBeLessThanOrEqual(1);if(i>0)expect(sections[i].top).toBeGreaterThan(sections[i-1].top);}
  const totalBaselines=await dialog.locator('.month-flow-totals dd').evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().bottom));expect(totalBaselines).toHaveLength(2);expect(Math.abs(totalBaselines[0]-totalBaselines[1])).toBeLessThanOrEqual(1);
  if(width===390||width===1440)await page.screenshot({path:`outputs/month-details-compact-${width}.png`});
  const incomeSummary=dialog.getByRole('region',{name:'Month income'}).locator('.month-category > summary');await incomeSummary.focus();await page.keyboard.press('Space');await expect(dialog.getByRole('region',{name:'Month income'}).getByText('Take-home salary',{exact:true})).toBeVisible();
  for(const summary of (await dialog.locator('.month-category > summary').all()).slice(1))await summary.click();
  const expandedHeight=await dialog.locator('.ui-drawer-body').evaluate(node=>node.scrollHeight);expect(expandedHeight).toBeGreaterThan(layout.bodyScrollHeight+200);
  if(width===390||width===1440){await dialog.getByRole('region',{name:'Month reconciliation'}).scrollIntoViewIfNeeded();await page.screenshot({path:`outputs/month-details-expanded-${width}.png`});}
  if(width>600)await page.mouse.click(0,450);else await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
 }
 await page.getByLabel('Forecast length',{exact:true}).selectOption('36');await page.getByRole('button',{name:'Open 2029-10 month details',exact:true}).click();await expect(page.getByRole('dialog',{name:'October 2029',exact:true})).toBeVisible();
});

test('cash flow presentation distinguishes a deficit from money saved',async({page})=>{
 await page.goto('/finance/timeline');const rules=page.locator('.forecast-rules');
 await rules.getByRole('button',{name:'Edit rule November spending',exact:true}).click();await page.getByRole('dialog').getByLabel('Override monthly living expenses (RM)',{exact:true}).fill('10000');await page.getByRole('dialog').getByRole('button',{name:'Save rule',exact:true}).click();
 const trigger=page.getByRole('button',{name:'Open 2026-11 month details',exact:true});await trigger.click();let dialog=page.getByRole('dialog',{name:'November 2026',exact:true});await expect(dialog.locator('.month-hero-change')).toContainText('−RM5,400.00');await expect(dialog.locator('.month-hero-amount')).toHaveText('RM31,840.00');await expect(dialog.getByRole('img',{name:'Income covered: RM5,800.00 (51.8%). Savings used: RM5,400.00 (48.2%).',exact:true})).toBeVisible();await expect(dialog.locator('.month-flow-totals')).toContainText('RM11,200.00');await dialog.getByRole('button',{name:'Close November 2026',exact:true}).click();
 await rules.getByRole('button',{name:'Edit rule November spending',exact:true}).click();await page.getByRole('dialog').getByLabel('Override monthly living expenses (RM)',{exact:true}).fill('4600');await page.getByRole('dialog').getByRole('button',{name:'Save rule',exact:true}).click();await trigger.click();dialog=page.getByRole('dialog',{name:'November 2026',exact:true});await expect(dialog.locator('.month-hero-change')).toContainText('RM0.00');await expect(dialog.locator('.month-hero-amount')).toHaveText('RM37,240.00');await expect(dialog.getByRole('img',{name:'Net saved: RM0.00 (0%). Outflow: RM5,800.00 (100%).',exact:true})).toBeVisible();
});




