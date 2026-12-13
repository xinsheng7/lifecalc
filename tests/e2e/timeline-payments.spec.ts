import {expect,test} from '@playwright/test';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE} from '../../src/state/defaults';

test.beforeEach(async({page})=>{
 await page.clock.setFixedTime(new Date('2026-11-06T04:00:00Z'));
 const entries:Record<string,string|null>={
  'lifecalc.finance':JSON.stringify({...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],id:'cash',name:'Savings',balance:10000,annualRatePercent:0}],subscriptions:[],runway:{...DEFAULT_FINANCE_STATE.runway,monthlyBaseExpenses:500,includeSubscriptions:true},purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false}}),
  'lifecalc.goals':JSON.stringify({...DEFAULT_GOALS_STATE,monthlyIncome:3000,installmentItems:[]}),
  'lifecalc.lists':JSON.stringify([{id:'phone',kind:'commitment',name:'Phone installment',price:100,totalPrice:300,months:3,startMonth:'2026-12',done:false}]),
 };
 await page.route('**/api/storage/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/status'))return route.fulfill({json:{initialized:true,keyCount:3}});
  if(path.endsWith('/batch')){for(const[key,change]of Object.entries(route.request().postDataJSON().changes as Record<string,{value:string|null}>))entries[key]=change.value;return route.fulfill({json:{saved:true}});}
  const key=decodeURIComponent(path.slice('/api/storage/'.length));return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});
 });
 await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));
});

test('monthly breakdown manages shared payments and immediately refreshes the forecast',async({page})=>{
 await page.goto('/finance/timeline');
 await page.getByRole('button',{name:'Next month · 2026-12',exact:true}).click();
 const management=page.getByRole('region',{name:'Manage monthly payments',exact:true});
 const firstMonth=page.locator('.timeline-table-wrap tbody tr').first();
 await expect(firstMonth.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,400.00');
 await management.getByRole('button',{name:'Edit Phone installment',exact:true}).click();
 let drawer=page.getByRole('dialog',{name:'Edit commitment',exact:true});
 await drawer.getByLabel('Total price (RM)',{exact:true}).fill('600');
 await drawer.getByRole('button',{name:'Save commitment',exact:true}).click();
 await expect(firstMonth.locator('[data-label="Commitments"] button').first()).toHaveText('RM200.00');
 await expect(firstMonth.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,300.00');
 await management.getByRole('tab',{name:'Subscriptions & bills',exact:true}).click();
 await management.locator('.subscription-manager').getByRole('button',{name:'+ Add',exact:true}).click();
 drawer=page.getByRole('dialog',{name:'Add subscription',exact:true});
 await drawer.getByLabel('Subscription / Bill Name',{exact:true}).fill('Home internet');
 await drawer.getByLabel('Monthly Amount',{exact:true}).fill('50');
 await drawer.getByRole('button',{name:'Save subscription',exact:true}).click();
 await expect(firstMonth.locator('[data-label="Expenses"] button').first()).toHaveText('RM550.00');
 await expect(firstMonth.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,250.00');
 await management.getByRole('button',{name:'Edit Home internet',exact:true}).click();
 await page.getByRole('dialog').getByLabel('Monthly Amount',{exact:true}).fill('999');
 await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(firstMonth.locator('[data-label="Expenses"] button').first()).toHaveText('RM550.00');
 await management.locator('summary[aria-label="Actions for Home internet"]').click();
 await management.getByRole('button',{name:'Pause subscription',exact:true}).click();
 await expect(firstMonth.locator('[data-label="Expenses"] button').first()).toHaveText('RM500.00');
 await page.reload();await page.getByRole('button',{name:'Next month · 2026-12',exact:true}).click();await expect(firstMonth.locator('[data-label="Commitments"] button').first()).toHaveText('RM200.00');
 await expect(page.getByRole('button',{name:/^Bills & installments/})).toHaveCount(0);
 await expect(management.getByRole('button',{name:'Edit Phone installment',exact:true})).toBeVisible();
 await management.getByRole('tab',{name:'Subscriptions & bills',exact:true}).click();
 await expect(management.locator('.subscription-manager-list')).toContainText('Home internet');
 await expect(management.locator('.subscription-manager-list')).toContainText('Paused');
 await page.goto('/finance/accounts');await page.getByRole('button',{name:'Edit Savings balance',exact:true}).click();
 await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue('10000');
});

test('November unpaid salary is included by default and forecast starts stay synchronized',async({page})=>{
 test.setTimeout(90000);await page.goto('/finance/timeline');
 const firstRow=page.locator('.timeline-table-wrap tbody tr').first();
 const starts=page.getByRole('group',{name:'Forecast starts',exact:true});
 await expect(starts.getByRole('button',{name:'This month · 2026-11',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(firstRow.locator('th')).toHaveText('2026-11');
 await expect(firstRow.getByRole('button',{name:'2026-11 Income details',exact:true})).toHaveText('RM3,000.00');
 await expect(firstRow.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,500.00');
 await starts.getByRole('button',{name:'Next month · 2026-12',exact:true}).click();
 await expect(firstRow.locator('th')).toHaveText('2026-12');
 await expect(firstRow.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,400.00');
 await starts.getByRole('button',{name:'This month · 2026-11',exact:true}).click();
 await page.getByRole('button',{name:'Add other one-time purchase',exact:true}).click();
 const purchase=page.getByRole('dialog',{name:'Other planned purchase',exact:true});
 await expect(purchase.getByLabel('Month',{exact:true})).toHaveAttribute('min','2026-11');
 await purchase.getByLabel('Month',{exact:true}).fill('2026-11');
 await purchase.getByLabel('Purchase name',{exact:true}).fill('November remaining purchase');
 await purchase.getByLabel('Price (RM)',{exact:true}).fill('250');
 await purchase.getByRole('button',{name:'Add purchase',exact:true}).click();
 await expect(purchase).toHaveCount(0);await expect(firstRow.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,250.00');
 for(const months of [12,24,36]){await page.getByLabel('Forecast length',{exact:true}).selectOption(String(months));await expect(firstRow.locator('th')).toHaveText('2026-11');await expect(page.locator('.timeline-table-wrap tbody tr')).toHaveCount(months);}
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});await starts.scrollIntoViewIfNeeded();
  const deltas=await starts.getByRole('button').evaluateAll(buttons=>buttons.map(button=>{const outer=button.getBoundingClientRect(),inner=button.querySelector('span')!.getBoundingClientRect();return Math.abs(outer.y+outer.height/2-inner.y-inner.height/2);}));
  expect(deltas).toHaveLength(2);for(const delta of deltas)expect(delta).toBeLessThanOrEqual(1);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if(width===390||width===1440)await page.screenshot({path:`outputs/forecast-current-month-${width}.png`});
 }
 await starts.getByRole('button',{name:'Next month · 2026-12',exact:true}).click();
 await expect(firstRow.locator('th')).toHaveText('2026-12');await expect(firstRow.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,400.00');
 await page.reload();await expect(firstRow.locator('th')).toHaveText('2026-11');await expect(firstRow.locator('[data-label="Closing balance"] button').first()).toHaveText('RM12,250.00');
 await page.goto('/finance/accounts');await page.getByRole('button',{name:'Edit Savings balance',exact:true}).click();await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue('10000');
});

test('payment tabs, row actions and drawers remain aligned at every supported width',async({page})=>{
 test.setTimeout(90000);await page.goto('/finance/timeline');
 const management=page.getByRole('region',{name:'Manage monthly payments',exact:true});
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});await management.getByRole('tab',{name:'Installments',exact:true}).click();
  await management.scrollIntoViewIfNeeded();
  const errors=await management.locator('.installments-heading>button,.installment-icon-action').evaluateAll(buttons=>buttons.map(button=>{const outer=button.getBoundingClientRect(),svg=button.querySelector('svg');const range=document.createRange();range.selectNodeContents(button);const inner=svg?.getBoundingClientRect()??range.getBoundingClientRect();return Math.abs(outer.y+outer.height/2-inner.y-inner.height/2);}));
  expect(errors.length).toBeGreaterThan(0);for(const error of errors)expect(error).toBeLessThanOrEqual(1);
  await management.getByRole('button',{name:'Edit Phone installment',exact:true}).click();
  const drawer=page.getByRole('dialog',{name:'Edit commitment',exact:true});await expect(drawer).toBeVisible();
  expect((await drawer.boundingBox())!.width).toBeLessThanOrEqual(Math.min(width,440)+1);
  await drawer.getByRole('button',{name:'Cancel',exact:true}).click();
  await management.getByRole('tab',{name:'Installments',exact:true}).focus();await page.keyboard.press('ArrowRight');
  await expect(management.getByRole('tab',{name:'Subscriptions & bills',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(management.locator('input:visible')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:`outputs/timeline-payments-subscriptions-${width}.png`});
  await management.getByRole('tab',{name:'Installments',exact:true}).click();await page.screenshot({path:`outputs/timeline-payments-installments-${width}.png`});
 }
});

test('closing balance tooltip shows signed monthly change on hover, focus and touch',async({page,isMobile})=>{
 test.setTimeout(90000);await page.goto('/finance/timeline');
 const closing=page.getByRole('button',{name:'2026-11 Closing balance details',exact:true});
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});await closing.scrollIntoViewIfNeeded();
  if(isMobile)await closing.tap();else {await page.mouse.move(0,0);await closing.hover();}
  const tooltip=page.getByRole('tooltip').filter({visible:true});
  await expect(tooltip).toContainText('Monthly balance change');await expect(tooltip.locator('.timeline-popover-total')).toHaveText('Net change this month+RM2,500.00');
  await expect(tooltip.locator('.timeline-popover-items')).toContainText('RM10,000.00');await expect(tooltip.locator('.timeline-popover-items')).toContainText('RM12,500.00');
  const box=(await tooltip.boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);expect(box.y).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(900);
  const alignment=await closing.evaluate(button=>{const outer=button.getBoundingClientRect(),inner=button.querySelector('strong')!.getBoundingClientRect();return Math.abs(outer.y+outer.height/2-inner.y-inner.height/2);});expect(alignment).toBeLessThanOrEqual(1);
  if(width===390||width===1440)await page.screenshot({path:`outputs/timeline-closing-tooltip-${width}.png`});
  await closing.focus();await expect(tooltip).toBeVisible();await page.keyboard.press('Escape');await expect(tooltip).toHaveCount(0);
 }
 const december=page.getByRole('button',{name:'2026-12 Closing balance details',exact:true});await december.focus();await expect(page.getByRole('tooltip').filter({visible:true}).locator('.timeline-popover-total')).toHaveText('Net change this month+RM2,400.00');await page.keyboard.press('Escape');
 await page.locator('.forecast-rules').getByRole('button',{name:'+ Add Rule',exact:true}).click();
 const editor=page.getByRole('dialog');await editor.getByRole('button',{name:/^Living expenses/}).click();
 await editor.getByLabel('Override monthly living expenses (RM)',{exact:true}).fill('10000');await editor.getByRole('button',{name:'Save rule',exact:true}).click();
 await closing.focus();await expect(closing).toHaveText('RM3,000.00');await expect(page.getByRole('tooltip').filter({visible:true}).locator('.timeline-popover-total')).toHaveText('Net change this month−RM7,000.00');await page.keyboard.press('Escape');
 await page.locator('.forecast-rules').getByRole('button',{name:/^Edit rule/}).click();await page.getByRole('dialog').getByLabel('Override monthly living expenses (RM)',{exact:true}).fill('3000');await page.getByRole('dialog').getByRole('button',{name:'Save rule',exact:true}).click();
 await closing.focus();await expect(page.getByRole('tooltip').filter({visible:true}).locator('.timeline-popover-total')).toHaveText('Net change this monthRM0.00');
});

test('installment enable switch updates forecasts, persists and stays aligned',async({page})=>{
 test.setTimeout(90000);await page.goto('/finance/timeline');
 const manager=page.getByRole('region',{name:'Manage monthly payments',exact:true});
 const row=manager.locator('.installment-manager .installments-list>li').first();
 const toggle=row.getByRole('switch',{name:'Phone installment enabled',exact:true});
 await expect(row.locator('.installment-menu')).not.toHaveAttribute('open');await expect(toggle).toBeVisible();
 await expect(toggle).toBeChecked();await expect(row.getByRole('button',{name:'Close commitment',exact:true})).toHaveCount(0);
 await toggle.focus();await page.keyboard.press('Space');await expect(toggle).not.toBeChecked();await expect(row.locator('.installment-identity')).toContainText('Disabled');
 const december=page.locator('.timeline-table-wrap tbody tr').nth(1).getByRole('button',{name:'2026-12 Commitments details',exact:true});await expect(december).toHaveText('RM0.00');
 await page.reload();await expect(toggle).not.toBeChecked();await toggle.click();await expect(toggle).toBeChecked();await expect(december).toHaveText('RM100.00');
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});await toggle.scrollIntoViewIfNeeded();
  const delta=await toggle.evaluate(button=>{const outer=button.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(button);const inner=range.getBoundingClientRect();return Math.abs(outer.y+outer.height/2-inner.y-inner.height/2);});expect(delta).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if(width===390||width===1440)await page.screenshot({path:`outputs/installment-enabled-toggle-${width}.png`});
 }
 await page.goto('/finance/subscriptions');await page.getByRole('tab',{name:'Installments',exact:true}).click();await expect(page.getByRole('switch',{name:'Phone installment enabled',exact:true})).toBeChecked();await expect(page.getByRole('switch',{name:'Phone installment enabled',exact:true})).toBeVisible();
});
