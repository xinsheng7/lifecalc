import {expect,test} from '@playwright/test';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE} from '../../src/state/defaults';

test.beforeEach(async({page})=>{
 await page.clock.setFixedTime(new Date('2026-11-06T04:00:00Z'));
 const entries:Record<string,string|null>={
  'lifecalc.finance':JSON.stringify({...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:37240,annualRatePercent:0}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{monthlyBaseExpenses:900,includeSubscriptions:true,targetRunwayMonths:6},subscriptions:[{id:'bill',name:'Bill',amount:40,billingCycle:'monthly',category:'other',isActive:true}]}),
  'lifecalc.goals':JSON.stringify({...DEFAULT_GOALS_STATE,monthlyIncome:4300,installmentItems:[]}),
  'lifecalc.lists':'[]',
 };
 await page.route('**/api/storage/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/status'))return route.fulfill({json:{initialized:true,keyCount:3}});
  if(path.endsWith('/batch')){for(const[key,change]of Object.entries(route.request().postDataJSON().changes as Record<string,{value:string|null}>))entries[key]=change.value;return route.fulfill({json:{saved:true}});}
  const key=decodeURIComponent(path.slice('/api/storage/'.length));return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});
 });
 await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));
});

test('household budget persists and affects runway and forecast once without changing accounts',async({page})=>{
 await page.goto('/finance/runway');const budget=page.getByRole('region',{name:'Monthly budget',exact:true});
 const household=budget.locator('dl>div').filter({has:page.getByText('Household contribution (家用)',{exact:true})});
 await expect(household.locator('dd')).toHaveText('RM0.00 / month');
 await page.getByRole('button',{name:'Edit budget',exact:true}).click();let editor=page.getByRole('dialog',{name:'Edit budget',exact:true});
 await editor.getByLabel('Monthly household contribution (家用)',{exact:true}).fill('500.25');await editor.getByRole('button',{name:'Cancel',exact:true}).click();await expect(household.locator('dd')).toHaveText('RM0.00 / month');
 await page.getByRole('button',{name:'Edit budget',exact:true}).click();editor=page.getByRole('dialog',{name:'Edit budget',exact:true});
 await editor.getByLabel('Monthly household contribution (家用)',{exact:true}).fill('500.25');await expect(editor.locator('.toggle-hint')).toContainText('RM1,440.25');await editor.getByRole('button',{name:'Save budget',exact:true}).click();
 await expect(editor).toHaveCount(0);await expect(household.locator('dd')).toHaveText('RM500.25 / month');await expect(page.locator('.runway-big-number strong')).toHaveText('25.9');await expect(page.locator('.target-cell').first()).toContainText('RM8,641.50');
 await page.reload();await expect(household.locator('dd')).toHaveText('RM500.25 / month');
 await page.goto('/finance/timeline');const row=page.locator('.timeline-table-wrap tbody tr').first();await expect(row.getByRole('button',{name:'2026-11 Expenses details',exact:true})).toHaveText('RM1,440.25');await expect(row.getByRole('button',{name:'2026-11 Closing balance details',exact:true})).toHaveText('RM40,099.75');
 await row.getByRole('button',{name:'2026-11 Expenses details',exact:true}).click();const tooltip=page.getByRole('tooltip').filter({visible:true});await expect(tooltip).toContainText('Household contribution (家用)');await expect(tooltip).toContainText('RM500.25');await page.keyboard.press('Escape');
 await page.goto('/finance/accounts');await page.getByRole('button',{name:/^Edit .+ balance$/}).first().click();await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue('37240');
});

test('runway spacing and visible controls align at desktop and phone widths',async({page})=>{
 test.setTimeout(90000);await page.goto('/finance/runway');
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});const card=page.locator('.emergency-runway-card');await card.scrollIntoViewIfNeeded();
  const layout=await card.evaluate(node=>{
   const hero=node.querySelector('.runway-hero-banner')!.getBoundingClientRect(),budget=node.querySelector('.runway-budget')!.getBoundingClientRect(),heading=node.querySelector('.runway-budget .ui-section-header')!.getBoundingClientRect(),edit=node.querySelector('.runway-budget .ui-section-header>button')!.getBoundingClientRect(),target=node.querySelector('.runway-target-comparison')!.getBoundingClientRect(),content=node.querySelector('.runway-hero-content')!.getBoundingClientRect();
   return{gap:budget.y-hero.bottom,headerCenter:Math.abs(heading.y+heading.height/2-edit.y-edit.height/2),targetSameLine:target.x>content.right-1,targetCenter:Math.abs(hero.y+hero.height/2-target.y-target.height/2),leftDifference:Math.abs(hero.x-budget.x),overflow:node.scrollWidth-node.clientWidth};
  });
  expect(layout.gap).toBeGreaterThanOrEqual(20);expect(layout.leftDifference).toBeLessThanOrEqual(1);expect(layout.overflow).toBeLessThanOrEqual(1);expect(layout.headerCenter).toBeLessThanOrEqual(1);if(layout.targetSameLine)expect(layout.targetCenter).toBeLessThanOrEqual(1);
  await page.getByRole('button',{name:'Edit budget',exact:true}).click();const editor=page.getByRole('dialog',{name:'Edit budget',exact:true});
  await expect(editor.getByLabel('Monthly household contribution (家用)',{exact:true})).toBeVisible();expect((await editor.boundingBox())!.width).toBeLessThanOrEqual(Math.min(width,440)+1);
  const centers=await editor.locator('.preset-selector-row button').evaluateAll(buttons=>buttons.map(button=>{const outer=button.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(button);const inner=range.getBoundingClientRect();return Math.abs(outer.y+outer.height/2-inner.y-inner.height/2);}));expect(centers).toHaveLength(4);for(const center of centers)expect(center).toBeLessThanOrEqual(1);
  if(width===390||width===1440)await page.screenshot({path:`outputs/household-budget-editor-${width}.png`});
  await editor.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if(width===390||width===1440)await page.screenshot({path:`outputs/household-budget-summary-${width}.png`,fullPage:true});
 }
});
