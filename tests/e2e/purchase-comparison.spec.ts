import {test,expect} from '@playwright/test';
import {DEFAULT_FINANCE_STATE,DEFAULT_GOALS_STATE} from '../../src/state/defaults';

test('compact purchase comparison preserves calculations, all editing, schedules and data',async({page,isMobile})=>{
 test.setTimeout(90000);
 await page.clock.setFixedTime(new Date('2026-11-06T04:00:00Z'));
 let writes=0;
 const entries:Record<string,string>={
  'lifecalc.finance':JSON.stringify({...DEFAULT_FINANCE_STATE,holdings:[{...DEFAULT_FINANCE_STATE.holdings[0],balance:10000,annualRatePercent:0}],purchase:{...DEFAULT_FINANCE_STATE.purchase,isActiveCommitment:false},runway:{...DEFAULT_FINANCE_STATE.runway,monthlyBaseExpenses:0,monthlyHouseholdContribution:0,includeSubscriptions:false},timelinePurchases:[],timelineRules:[]}),
  'lifecalc.goals':JSON.stringify({...DEFAULT_GOALS_STATE,monthlyIncome:0,installmentItems:[]}),
  'lifecalc.lists':JSON.stringify([{id:'camera',kind:'purchase',name:'Camera with extra batteries and extended warranty',price:1000,done:false,purchasePlan:{enabled:true,mode:'cash',month:'2026-11',months:1}}])
 };
 await page.route('**/api/storage/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.endsWith('/status'))return route.fulfill({json:{initialized:true,keyCount:3}});if(path.endsWith('/batch')){writes++;return route.fulfill({json:{saved:true}});}const key=decodeURIComponent(path.slice('/api/storage/'.length));return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});});
 await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));
 await page.goto('/finance/timeline');
 await expect(page.locator('.timeline-controls strong')).toHaveText('RM9,000.00');const before=writes;
 const trigger=page.getByRole('button',{name:'Compare purchase',exact:true});await trigger.click();const dialog=page.locator('dialog.purchase-comparison');
 await expect(dialog.locator('.comparison-edit[open]')).toHaveCount(0);
 await dialog.getByText('Choose from wishlist',{exact:true}).click();await dialog.getByRole('button',{name:'Camera with extra batteries and extended warranty',exact:true}).click();
 await expect(dialog.getByRole('heading',{name:'Camera with extra batteries and extended warranty',exact:true})).toBeVisible();await expect(dialog.locator('.comparison-load')).not.toHaveAttribute('open');
 await dialog.getByText('Item & month',{exact:true}).click();await dialog.getByLabel('Item name',{exact:true}).fill('Camera comparison');await dialog.getByLabel('First payment month',{exact:true}).fill('2026-12');await expect(dialog.locator('.ui-drawer-subtitle')).toHaveText('First payment · Dec 2026');await dialog.getByText('Item & month',{exact:true}).click();
 const a=dialog.getByRole('region',{name:'Option A',exact:true}),b=dialog.getByRole('region',{name:'Option B',exact:true});
 await dialog.getByLabel('Option B total price',{exact:true}).fill('1100');await b.getByText('Edit Option B terms',{exact:true}).click();await dialog.getByRole('group',{name:'Option B duration',exact:true}).getByRole('button',{name:'3 mo',exact:true}).click();
 const table=dialog.locator('.purchase-comparison-table').first();
 await expect(table.getByRole('row',{name:/Projected closing balance/})).toContainText('RM9,000.00');await expect(table.getByRole('row',{name:/Projected closing balance/})).toContainText('RM8,900.00');await expect(table.getByRole('row',{name:/Extra vs cheapest/})).toContainText('RM100.00');
 await expect(a).toHaveAttribute('data-best','true');await expect(dialog.locator('.comparison-recommendation')).toContainText('RM100.00 more cash');
 await dialog.getByLabel('Option B total price').fill('1000');await expect(dialog.locator('.comparison-recommendation')).toContainText('Joint best forecast value');await expect(dialog.locator('.comparison-recommendation')).toContainText('Same projected balance');
 await dialog.getByLabel('Option B total price').fill('900');await expect(b).toHaveAttribute('data-best','true');await dialog.getByLabel('Option B total price').fill('1100');
 await b.locator('.comparison-schedule > summary').click();await expect(b.locator('.comparison-schedule')).toContainText('RM366.68');await b.locator('.comparison-schedule > summary').click();
 await dialog.getByLabel('Option B number of payments').fill('0');await expect(dialog.getByRole('alert')).toBeVisible();await expect(table).toHaveCount(0);await dialog.getByLabel('Option B number of payments').fill('3');
 await b.getByRole('button',{name:'Pay in full',exact:true}).click();await expect(b.locator('.comparison-method')).toHaveText('Pay in full');await expect(b.locator('.comparison-payment')).toContainText('RM1,100.00');await b.getByRole('button',{name:'Installments',exact:true}).click();await expect(b.locator('.comparison-payment')).toContainText('RM366.66');await b.getByText('Edit Option B terms',{exact:true}).click();
 await expect(dialog.getByLabel('Cash safety line (RM, optional)')).toHaveValue('');
 await expect(dialog.locator('.cash-month-table')).not.toHaveAttribute('open');
 await expect(dialog.locator('.cash-chart-heading')).toContainText('Dec 2026 – Nov 2027');
 await expect(dialog.locator('.cash-month-detail')).toContainText('Dec 2026');
 await expect(dialog.locator('.comparison-impact-metrics')).toContainText('RM633.34');
 await dialog.getByLabel('Cash safety line (RM, optional)').fill('9000');
 await expect(dialog.locator('.cash-safety-chart svg')).toBeVisible();expect(await dialog.locator('.cash-safety-line').evaluate(node=>getComputedStyle(node).strokeDasharray)).not.toBe('none');
 await expect(dialog.locator('.cash-difference-chart .cash-breach').first()).toBeVisible();
 await dialog.getByRole('slider',{name:'Inspect cash comparison month'}).focus();await page.keyboard.press('End');
 await expect(dialog.locator('.cash-month-detail')).toContainText('Below safety line: Option B');
 await expect(dialog.getByRole('alert')).toContainText('Option B: below RM9,000.00');
 await dialog.getByLabel('Cash safety line (RM, optional)').fill('');
 await expect(dialog.locator('.cash-safety-line')).toHaveCount(0);
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});
  await expect(dialog.locator('.comparison-edit[open],.comparison-schedule[open]')).toHaveCount(0);
  const geometry=await dialog.evaluate(root=>{const body=root.querySelector('.ui-drawer-body')!,cards=[...root.querySelectorAll('.comparison-option')].map(node=>node.getBoundingClientRect());const result=root.querySelector('.comparison-results')!.getBoundingClientRect(),close=root.querySelector('.ui-drawer-header button')!;const center=(node:Element)=>{const box=node.getBoundingClientRect();return [...node.children].map(child=>{const r=child.getBoundingClientRect();return Math.abs(r.y+r.height/2-box.y-box.height/2);});};return{overflow:body.scrollWidth-body.clientWidth,heights:cards.map(card=>card.height),tops:cards.map(card=>card.top),cardsBottom:Math.max(...cards.map(card=>card.bottom)),resultTop:result.top,centerings:[...root.querySelectorAll('.comparison-option header,.comparison-verdict,.comparison-edit > summary,.comparison-schedule > summary')].flatMap(center),close:center(close)};});
  expect(geometry.overflow).toBeLessThanOrEqual(1);expect(geometry.centerings.length).toBeGreaterThan(10);for(const delta of [...geometry.centerings,...geometry.close])expect(delta).toBeLessThanOrEqual(1);expect(Math.abs(geometry.heights[0]-geometry.heights[1])).toBeLessThanOrEqual(1);expect(geometry.heights[0]).toBeLessThanOrEqual(280);if(width>600)expect(Math.abs(geometry.tops[0]-geometry.tops[1])).toBeLessThanOrEqual(1);expect(geometry.resultTop-geometry.cardsBottom).toBeLessThan(90);
  const chart=dialog.locator('.cash-difference-chart');await chart.scrollIntoViewIfNeeded();
  const chartBox=await chart.boundingBox();expect(chartBox).not.toBeNull();
  if(isMobile)await chart.tap({position:{x:chartBox!.width-18,y:90}});else await chart.click({position:{x:chartBox!.width-18,y:90}});
  await expect(dialog.getByRole('slider',{name:'Inspect cash comparison month'})).toHaveValue('11');
  await expect(dialog.locator('.cash-month-detail')).toContainText('Nov 2027');
  await dialog.getByRole('slider',{name:'Inspect cash comparison month'}).focus();await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('.cash-month-detail')).toContainText('Jan 2027');
  const title=dialog.locator('.cash-detail-title');const centers=await title.evaluate(node=>{const box=node.getBoundingClientRect();return [...node.children].map(child=>{const r=child.getBoundingClientRect();return {delta:Math.abs(r.y+r.height/2-box.y-box.height/2),top:r.top};});});expect(centers).toHaveLength(2);if(centers[0].top===centers[1].top)for(const item of centers)expect(item.delta).toBeLessThanOrEqual(1);
  const details=dialog.locator('.cash-month-table');await details.locator('summary').click();await expect(details.locator('tbody tr')).toHaveCount(12);
  const alignment=await details.locator('tbody td').evaluateAll(cells=>cells.map(cell=>{const range=document.createRange();range.selectNodeContents(cell);const text=range.getBoundingClientRect(),box=cell.getBoundingClientRect();return Math.abs(text.y+text.height/2-box.y-box.height/2);}));expect(alignment).toHaveLength(24);for(const delta of alignment)expect(delta).toBeLessThanOrEqual(1);
  await details.locator('summary').click();await expect(details).not.toHaveAttribute('open');
  if(width===390||width===1440){await dialog.locator('.comparison-monthly').scrollIntoViewIfNeeded();await page.screenshot({path:`outputs/purchase-cash-chart-${width}.png`});}
  const kpis=dialog.locator('.cash-chart-kpis');const kpiBoxes=await kpis.locator('strong').evaluateAll(nodes=>nodes.map(node=>{const box=node.getBoundingClientRect(),parent=node.parentElement!.getBoundingClientRect();return {top:box.top,delta:Math.abs(box.y+box.height/2-parent.y-parent.height/2)};}));expect(kpiBoxes).toHaveLength(3);if(width>760)expect(Math.max(...kpiBoxes.map(box=>box.top))-Math.min(...kpiBoxes.map(box=>box.top))).toBeLessThanOrEqual(1);else if(width>380)for(const box of kpiBoxes)expect(box.delta).toBeLessThanOrEqual(1);
  if(width===390||width===1440){await dialog.getByLabel('Cash safety line (RM, optional)').fill('9000');await dialog.locator('.cash-safety-chart').scrollIntoViewIfNeeded();await page.screenshot({path:`outputs/purchase-cash-safety-${width}.png`});await dialog.getByLabel('Cash safety line (RM, optional)').fill('');}
  if(width>760){const alignment=await table.locator('tbody td').evaluateAll(cells=>cells.map(cell=>{const range=document.createRange();range.selectNodeContents(cell);const text=range.getBoundingClientRect(),box=cell.getBoundingClientRect();return Math.abs(text.y+text.height/2-box.y-box.height/2);}));expect(alignment).toHaveLength(12);for(const delta of alignment)expect(delta).toBeLessThanOrEqual(1);}
  if(width===390||width===1440){await dialog.locator('.ui-drawer-body').evaluate(node=>node.scrollTop=0);await page.screenshot({path:`outputs/purchase-comparison-compact-${width}.png`});await table.scrollIntoViewIfNeeded();await page.screenshot({path:`outputs/purchase-comparison-table-${width}.png`});}
 }
 // All four options remain editable and the matrix reflows without clipping large amounts.
 await dialog.getByRole('button',{name:'Add option',exact:true}).click();await dialog.getByRole('button',{name:'Add option',exact:true}).click();await expect(dialog.locator('.comparison-option')).toHaveCount(4);await expect(dialog.getByRole('button',{name:'Add option',exact:true})).toHaveCount(0);
 for(const label of ['A','B','C','D'])await dialog.getByLabel(`Option ${label} total price`,{exact:true}).fill('999999999.99');
 for(const width of [360,390,601,768,1440]){await page.setViewportSize({width,height:900});const overflow=await dialog.locator('.ui-drawer-body').evaluate(node=>node.scrollWidth-node.clientWidth);expect(overflow).toBeLessThanOrEqual(1);const kpiOverflow=await dialog.locator('.cash-chart-kpis strong').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().right-node.parentElement!.getBoundingClientRect().right));for(const delta of kpiOverflow)expect(delta).toBeLessThanOrEqual(1);if(width===360){await dialog.locator('.cash-month-table summary').click();expect(await dialog.locator('.ui-drawer-body').evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);await dialog.locator('.cash-month-table summary').click();}if(width===390||width===1440){await table.scrollIntoViewIfNeeded();await page.screenshot({path:`outputs/purchase-comparison-four-${width}.png`});}}
 await dialog.getByRole('button',{name:'Remove Option C',exact:true}).click();await dialog.getByRole('button',{name:'Remove Option D',exact:true}).click();await expect(dialog.locator('.comparison-option')).toHaveCount(2);
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();await expect(page.locator('.timeline-controls strong')).toHaveText('RM9,000.00');expect(writes).toBe(before);
 await trigger.click();await expect(dialog.getByLabel('Option A total price')).toHaveValue('');const terms=dialog.locator('.comparison-edit > summary').first();await terms.focus();await page.keyboard.press('Enter');await expect(dialog.getByRole('group',{name:'Option A payment method',exact:true})).toBeVisible();await dialog.getByRole('button',{name:'Close Compare one item',exact:true}).click();
});







