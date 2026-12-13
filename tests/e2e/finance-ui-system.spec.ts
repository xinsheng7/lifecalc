import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_FINANCE_STATE } from '../../src/state/defaults';

test.beforeEach(async ({page})=>{
 const entries:Record<string,string|null>={'lifecalc.finance':JSON.stringify(DEFAULT_FINANCE_STATE)};
 await page.route('**/api/storage/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/status'))return route.fulfill({json:{initialized:true,keyCount:1}});
  if(url.pathname.endsWith('/batch')){for(const [key,change] of Object.entries(route.request().postDataJSON().changes as Record<string,{value:string|null}>))entries[key]=change.value;return route.fulfill({json:{saved:true}});}
  const key=decodeURIComponent(url.pathname.slice('/api/storage/'.length));return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});
 });
 await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));
});

test('wishlist, snapshots and confirmed transactions preserve explicit save behavior',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/finance/lists');await page.getByRole('button',{name:'+ Add item',exact:true}).click();
 const drawer=page.getByRole('dialog',{name:'Add item',exact:true});
 await drawer.getByLabel('Item name',{exact:true}).fill('Camera for UI regression');await drawer.getByLabel('List',{exact:true}).selectOption('purchase');
 await drawer.getByLabel('Price (RM, optional)',{exact:true}).fill('1234.56');await drawer.getByRole('button',{name:'Add item',exact:true}).click();
 await expect(drawer).toHaveCount(0);await expect(page.getByRole('region',{name:'Shopping list',exact:true}).getByText('Camera for UI regression',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'Edit Camera for UI regression',exact:true}).click();
 await page.getByRole('dialog').getByLabel('Item name',{exact:true}).fill('Cancelled change');await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await expect(page.getByRole('region',{name:'Shopping list',exact:true}).getByText('Camera for UI regression',{exact:false})).toBeVisible();
 await page.goto('/finance/snapshots');await page.getByRole('button',{name:'+ Add snapshot',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Add snapshot'})).toBeVisible();await page.getByRole('button',{name:'Save snapshot',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.goto('/finance/activity');await expect(page.getByRole('heading',{name:'Growth projection',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'12-Month FD maturity ladder',exact:true})).toBeVisible();
 await page.goto('/finance/accounts');await page.getByRole('button',{name:/^Edit .+ balance$/}).first().click();await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue('30000');
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Add holding',exact:true}).click();await page.getByRole('menuitem',{name:'Add place',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Add account'})).toBeVisible();await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.getByRole('button',{name:'Edit New cash account',exact:true})).toHaveCount(0);
});

async function checkDrawer(page:Page,title:string,width:number){
 const drawer=page.getByRole('dialog',{name:title,exact:true});await expect(drawer).toBeVisible();
 const measurements=await drawer.evaluate(node=>{
  const bounds=node.getBoundingClientRect(), header=node.querySelector('.ui-drawer-header')!,body=node.querySelector('.ui-drawer-body')!,footer=node.querySelector('.ui-drawer-footer')!;
  const buttons=[...footer.querySelectorAll('button')];
  return {width:bounds.width,overflow:node.scrollWidth-node.clientWidth,padding:[header,body,footer].map(el=>[getComputedStyle(el).paddingLeft,getComputedStyle(el).paddingRight]),centers:buttons.map(button=>{const r=button.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(button);const c=range.getBoundingClientRect();return Math.abs(r.y+r.height/2-c.y-c.height/2);}),order:buttons.map(button=>button.getBoundingClientRect().x)};
 });
 expect(measurements.width).toBeLessThanOrEqual(Math.min(440,width)+1);expect(measurements.overflow).toBeLessThanOrEqual(1);
 expect(new Set(measurements.padding.flat()).size).toBe(1);
 for(const center of measurements.centers)expect(center).toBeLessThanOrEqual(1);
 expect(measurements.order[0]).toBeLessThan(measurements.order[1]);
 await drawer.getByRole('button',{name:'Cancel',exact:true}).focus();await page.keyboard.press('Tab');await expect(drawer.getByRole('button',{name:/Save|Add/}).last()).toBeFocused();
 await page.screenshot({path:`outputs/finance-system-drawer-${width}.png`});
 return drawer;
}

test('account and budget editors are explicit, cancel-safe, accessible and aligned',async({page})=>{
 test.setTimeout(120000);
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});await page.goto('/finance/accounts');
  await expect(page.locator('main input:not([type=checkbox]):not([type=radio]):visible')).toHaveCount(0);
  const edit=page.getByRole('button',{name:/^Edit .+ balance$/}).first();await edit.click();
  const drawer=await checkDrawer(page,'Edit account',width),balance=drawer.getByLabel('Balance',{exact:true});
  const original=await balance.inputValue();await balance.fill('999.99');await drawer.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(edit).toBeFocused();await edit.click();await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue(original);
  if(width>440)await page.mouse.click(0,300);else await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.screenshot({path:`outputs/finance-system-accounts-${width}.png`,fullPage:true});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
 }
 await page.getByRole('button',{name:/^Edit .+ balance$/}).first().click();
 await page.getByRole('dialog').getByLabel('Balance',{exact:true}).fill('22222.22');await page.getByRole('button',{name:'Save account',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);await page.reload();await page.getByRole('button',{name:/^Edit .+ balance$/}).first().click();await expect(page.getByRole('dialog').getByLabel('Balance',{exact:true})).toHaveValue('22222.22');await page.keyboard.press('Escape');
 await page.goto('/finance/runway');await expect(page.locator('main input:visible')).toHaveCount(0);
 await page.setViewportSize({width:390,height:600});
 await page.getByRole('button',{name:'Edit budget',exact:true}).click();
 const budget=page.getByRole('dialog',{name:'Edit budget'});await expect(budget).toBeVisible();
 expect(await budget.locator('input[type=checkbox]').evaluate(node=>getComputedStyle(node).appearance)).toBe('none');
 const scrolling=await budget.evaluate(node=>{const body=node.querySelector('.ui-drawer-body')!,footer=node.querySelector('.ui-drawer-footer')!;return{bodyHeight:body.clientHeight,contentHeight:body.scrollHeight,bodyBottom:body.getBoundingClientRect().bottom,footerTop:footer.getBoundingClientRect().top};});
 expect(scrolling.contentHeight).toBeGreaterThan(scrolling.bodyHeight);expect(scrolling.bodyBottom).toBeLessThanOrEqual(scrolling.footerTop+1);
 await budget.getByLabel('Base Monthly Living Expenses',{exact:true}).fill('999');
 await page.mouse.click(0,300); // mobile drawer is full width; use accessible Cancel instead of an unavailable backdrop.
 await budget.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('button',{name:'Edit budget',exact:true}).click();await expect(page.getByRole('dialog').getByLabel('Base Monthly Living Expenses',{exact:true})).not.toHaveValue('999');await page.keyboard.press('Escape');
});

test('all sections prioritize data and narrow timeline uses readable cards',async({page})=>{
 test.setTimeout(120000);
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:1000});
  for(const section of ['overview','accounts','activity','planning']){
   await page.goto('/finance/'+section);await expect(page.getByRole('tab',{name:section[0].toUpperCase()+section.slice(1),exact:true})).toHaveAttribute('aria-selected','true');
   await expect(page.locator('main input:not([type=checkbox]):not([type=radio]):not([type=search]):not([type=range]):visible,main textarea:visible')).toHaveCount(0);
   await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.goto('/finance/timeline');await expect(page.getByRole('heading',{name:'Balance timeline',exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if(width<640)expect(await page.locator('.timeline-table-wrap tbody tr').first().evaluate(node=>getComputedStyle(node).display)).toBe('grid');
  await page.screenshot({path:`outputs/finance-system-timeline-${width}.png`,fullPage:true});
  if(width===390){await page.locator('.timeline-table-wrap').scrollIntoViewIfNeeded();await page.screenshot({path:'outputs/finance-system-mobile-months.png'});}
 }
});

test('dragging text selection past drawer edge does not dismiss open dialogs',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/finance/accounts');
 await page.getByRole('button',{name:'Add holding',exact:true}).click();
 await page.getByRole('menuitem',{name:'Add place',exact:true}).click();
 const addDialog=page.getByRole('dialog',{name:'Add account',exact:true});
 await expect(addDialog).toBeVisible();
 const drawerBox=(await addDialog.boundingBox())!;
 for(const label of ['Annual yield','Account name']){
  const input=addDialog.getByLabel(label,{exact:true});
  const box=(await input.boundingBox())!;
  const startY=box.y+box.height/2;
  await page.mouse.move(box.x+Math.min(80,box.width*0.5),startY);
  await page.mouse.down();
  await page.mouse.move(drawerBox.x-80,startY,{steps:6});
  await page.mouse.up();
  await expect(addDialog).toBeVisible();
 }
 await page.mouse.click(drawerBox.x-80,drawerBox.y+drawerBox.height/2);
 await expect(addDialog).toHaveCount(0);

 await page.goto('/finance/timeline');
 await page.locator('#purchases-panel-planned').getByRole('button',{name:'+ Add',exact:true}).click();
 const purchaseDialog=page.getByRole('dialog',{name:'Add purchase',exact:true});
 await expect(purchaseDialog).toBeVisible();
 const pDrawerBox=(await purchaseDialog.boundingBox())!;
 const nameInput=purchaseDialog.getByLabel('Name',{exact:true});
 await nameInput.fill('Selection test');
 const nBox=(await nameInput.boundingBox())!;
 const nY=nBox.y+nBox.height/2;
 await page.mouse.move(nBox.x+80,nY);
 await page.mouse.down();
 await page.mouse.move(pDrawerBox.x-80,nY,{steps:6});
 await page.mouse.up();
 await expect(purchaseDialog).toBeVisible();
 await page.mouse.click(pDrawerBox.x-80,pDrawerBox.y+pDrawerBox.height/2);
 await expect(purchaseDialog).toHaveCount(0);
});
