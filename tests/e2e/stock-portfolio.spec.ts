import {test,expect} from '@playwright/test';
import type {Page} from '@playwright/test';
import {expectVerticallyCentered} from './layout-assertions';
const portfolio={positions:[{symbol:'NASDAQ:MU',quantity:0.1352,averageCost:879.956,totalCost:118.97},{symbol:'AMEX:SPMO',quantity:2,averageCost:143.355,totalCost:286.71}],referenceUsdMyr:4};
const makeQuotes=()=>Object.fromEntries([['NASDAQ:MU',690],['AMEX:SPMO',124.41]].map(([symbol,price])=>[symbol,{symbol,price,currency:'USD',asOf:'2026-11-06T21:00:00Z',source:'TradingView screener · 15m delayed',delaySeconds:900,asOfKind:'provider-update',priceType:'previous-close',status:'previous-close',lastSuccessAt:'2026-11-07T02:00:00Z'}]));
async function storage(page:Page,entries:Record<string,string|null>){
 await page.route('**/api/storage/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.endsWith('/status'))return route.fulfill({json:{initialized:true,keyCount:Object.keys(entries).length}});if(path.endsWith('/batch')){for(const[key,c]of Object.entries(route.request().postDataJSON().changes as Record<string,{value:string|null}>))entries[key]=c.value;return route.fulfill({json:{saved:true}});}const key=decodeURIComponent(path.slice('/api/storage/'.length));return route.fulfill({json:{found:entries[key]!=null,value:entries[key]??null}});});
}
async function holdingAction(page:Page,symbol:string,action:'Edit'|'Delete'){
 await page.getByRole('row',{name:symbol+' holding',exact:true}).getByRole('button',{name:'Actions for '+symbol+' holding',exact:true}).click();
 await page.getByRole('menuitem',{name:action+' '+symbol+' holding',exact:true}).click();
}
test('compact holdings preserve cost, edit safely, align at five widths and retain quotes on failure',async({page})=>{
 const entries:Record<string,string|null>={'lifecalc.stockPortfolio':JSON.stringify(portfolio),'lifecalc.stocks':JSON.stringify([{symbol:'NASDAQ:MU',name:'Micron Technology — a long company name for layout checks',market:'US'},{symbol:'AMEX:SPMO',name:'Invesco S&P 500 Momentum ETF',market:'US'}])};
 let fail=false;await storage(page,entries);
 await page.route('**/api/stocks/quotes?**',route=>fail?route.fulfill({body:'<html>wrong server</html>',contentType:'text/html'}):route.fulfill({json:{quotes:makeQuotes(),errors:{}}}));
 await page.route('https://s3.tradingview.com/**',route=>route.abort());
 await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));await page.goto('/stocks');
 const panel=page.getByRole('region',{name:'Moomoo holdings'});
 await expect(panel.locator('.stock-summary')).toContainText('−US$63.57');await expect(panel.locator('.stock-summary')).toContainText('−15.67%');await expect(panel).toContainText('US$342.11');
 await expect(panel.locator('.stock-summary .stock-money-myr')).toHaveText(['≈ RM1,622.72','≈ RM1,368.43','≈ −RM254.29']);
 await panel.getByRole('button',{name:'Reference exchange rate',exact:true}).click();await expect(page.getByRole('tooltip')).toContainText('汇率 US$1 = RM4.00（固定，非实时）');await page.keyboard.press('Escape');
 const mu=page.getByRole('row',{name:'NASDAQ:MU holding'});await expect(mu).toContainText('US$879.956');await expect(mu).toContainText('−US$25.68');await expect(panel.locator('table .stock-money-myr')).toHaveCount(0);await expect(page.getByRole('row',{name:'AMEX:SPMO holding'}).locator('td[data-label=Quantity]')).toHaveText('2.0000');
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:950});
  const refresh=panel.getByRole('button',{name:'Refresh quotes'});await expectVerticallyCentered(refresh,refresh.locator('svg'),'refresh control');
  for(const row of await panel.locator('tbody tr').all()){
   const cells=await row.locator('th,td').all();
   if(width===1440)for(const cell of cells)await expectVerticallyCentered(cell,cell.locator(':scope>.stock-cell'),'holding table cell');
   else await expectVerticallyCentered(row.locator('th'),row.locator('th>.stock-cell'),'mobile holding identity');
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:`outputs/stocks-audit-${width}.png`,fullPage:true});
 }
 await holdingAction(page,'NASDAQ:MU','Edit');const dialog=page.getByRole('dialog');await expect(dialog.getByLabel('Shares',{exact:true})).toHaveValue('0.1352');await expect(dialog.getByLabel('Average cost per share (USD)',{exact:true})).toHaveValue('879.956');await dialog.getByLabel('Shares',{exact:true}).fill('1');await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect(mu).toContainText('0.1352');
 await holdingAction(page,'NASDAQ:MU','Edit');await dialog.getByLabel('Recorded total cost (USD)',{exact:true}).fill('120');await dialog.getByRole('button',{name:'Save holding'}).click();await expect(dialog).not.toBeVisible();await expect.poll(()=>JSON.parse(entries['lifecalc.stockPortfolio']!).positions[0].totalCost).toBe(120);
 fail=true;await panel.getByRole('button',{name:'Refresh quotes'}).click();await expect(panel).toContainText('Quote API returned HTML');await mu.getByRole('button',{name:'Quote details for NASDAQ:MU'}).click();await expect(page.getByRole('tooltip')).toContainText('Stale');await page.keyboard.press('Escape');await expect(panel.locator('.stock-summary')).toContainText('−US$64.60');
 await page.reload();await expect(panel.locator('.stock-summary')).toContainText('−US$64.60');await expect(panel).toContainText('Stale');
 await panel.locator('summary').click();await expect(panel).toContainText('not a live FX rate');await expect(panel).toContainText('Last successful fetch');
 await mu.getByRole('button',{name:'MU',exact:true}).click();await expect(page.getByRole('region',{name:'Stock details'})).toContainText('NASDAQ:MU');
 page.once('dialog',d=>d.accept());await holdingAction(page,'NASDAQ:MU','Delete');await expect(mu).toHaveCount(0);await expect.poll(()=>JSON.parse(entries['lifecalc.stockPortfolio']!).positions.length).toBe(1);
 expect(Object.keys(entries).some(k=>k==='lifecalc.finance')).toBe(false);
});

test('partial data withholds totals and USD/MYR remain separate',async({page})=>{
 const entries={'lifecalc.stockPortfolio':JSON.stringify({...portfolio,positions:[...portfolio.positions,{symbol:'MYX:1155',quantity:100,averageCost:10,totalCost:1000}]})};await storage(page,entries);
 await page.route('**/api/stocks/quotes?**',route=>new URL(route.request().url()).searchParams.get('symbols')?.includes('MYX:')?route.fulfill({json:{quotes:{'MYX:1155':{symbol:'MYX:1155',price:11,currency:'MYR',asOf:'2026-11-06T08:45:00Z',lastSuccessAt:'2026-11-07T02:00:00Z',source:'Yahoo Finance',status:'delayed',priceType:'delayed'}},errors:{}}}):route.fulfill({json:{quotes:{'NASDAQ:MU':makeQuotes()['NASDAQ:MU']},errors:{'AMEX:SPMO':'Symbol unavailable'}}}));
 await page.route('https://s3.tradingview.com/**',route=>route.abort());await page.goto('/stocks');const panel=page.getByRole('region',{name:'Moomoo holdings'});await expect(panel).toContainText('1 quote(s) unavailable');await expect(panel.locator('.stock-summary')).toContainText('US$405.68');await expect(panel.locator('.stock-summary')).not.toContainText('US$342');await expect(panel.locator('.stock-summary')).toContainText('total unavailable');await expect(panel.locator('.stock-summary-card').nth(1).locator('.stock-money-myr')).toHaveCount(0);await expect(panel.locator('.stock-summary-card').nth(2).locator('.stock-money-myr')).toHaveCount(0);
 await page.getByRole('button',{name:'Malaysia · MYR',exact:true}).click();await expect(panel.locator('.stock-summary')).toContainText('RM1,100.00');await expect(panel.locator('.stock-summary')).toContainText('+RM100.00');await expect(panel.locator('.stock-summary')).not.toContainText('US$');await expect(panel.locator('.stock-money-myr')).toHaveCount(0);await expect(panel.locator('.stock-fx-note')).toHaveCount(0);await panel.getByRole('button',{name:'Quote details for MYX:1155'}).click();await expect(page.getByRole('tooltip')).toContainText('Delayed');await page.keyboard.press('Escape');
});

test('quote API serves JSON, individual MU/SPMO coverage and timestamped prices',async({request})=>{
 const response=await request.get('/api/stocks/quotes?symbols=NASDAQ:MU,AMEX:SPMO');expect(response.headers()['content-type']).toContain('application/json');expect(response.headers()['x-lifecalc-quotes']).toBe('2');const data=await response.json();for(const symbol of ['NASDAQ:MU','AMEX:SPMO']){expect(data.quotes[symbol]?.price).toBeGreaterThan(0);expect(data.quotes[symbol]?.currency).toBe('USD');expect(data.quotes[symbol]?.source).toMatch(/^TradingView screener/);expect(data.quotes[symbol]?.asOfKind).toBe('provider-update');expect(data.quotes[symbol]?.delaySeconds).toBeGreaterThanOrEqual(0);expect(Date.parse(data.quotes[symbol]?.lastSuccessAt)).toBeGreaterThan(0);expect(['previous-close','delayed','stale']).toContain(data.quotes[symbol]?.status);}console.log('Live quote verification:',JSON.stringify(data));
 const missing=await request.get('/api/stocks/unknown');expect(missing.status()).toBe(404);expect(missing.headers()['content-type']).toContain('application/json');
});

test('large amounts, light mode, mobile drawer and missing states stay usable',async({page})=>{
 const entries:Record<string,string|null>={'lifecalc.stockPortfolio':JSON.stringify({...portfolio,positions:[{...portfolio.positions[0],quantity:123456.123456,totalCost:9999999.99}]})};await storage(page,entries);
 await page.route('**/api/stocks/quotes?**',route=>route.fulfill({json:{quotes:makeQuotes(),errors:{}}}));await page.route('https://s3.tradingview.com/**',route=>route.abort());await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','light'));await page.goto('/stocks');
 const panel=page.getByRole('region',{name:'Moomoo holdings'});
 for(const width of [360,390,768,1024,1440]){await page.setViewportSize({width,height:900});await expect(panel.locator('tbody')).toContainText('123,456.123456');expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);}
 await page.setViewportSize({width:390,height:850});await page.screenshot({path:'outputs/stocks-audit-large-390.png',fullPage:true});await panel.getByRole('button',{name:'Add holding',exact:true}).click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();await expect(dialog.getByLabel('TradingView symbol',{exact:true})).toBeFocused();await dialog.getByLabel('TradingView symbol',{exact:true}).fill('NASDAQ:AMD');await dialog.getByLabel('Shares',{exact:true}).fill('1.25');await dialog.getByLabel('Average cost per share (USD)',{exact:true}).fill('50.123');await dialog.getByRole('button',{name:'Use shares × average cost'}).click();expect(Number(await dialog.getByLabel('Recorded total cost (USD)',{exact:true}).inputValue())).toBeCloseTo(62.65375,10);
 const save=dialog.getByRole('button',{name:'Save holding'});await expect(save).toBeVisible();expect(await save.evaluate(node=>{const outer=node.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(node);const inner=range.getBoundingClientRect();return Math.abs(inner.y+inner.height/2-outer.y-outer.height/2);})).toBeLessThanOrEqual(1);await page.screenshot({path:'outputs/stocks-audit-drawer-390.png'});await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();expect(JSON.parse(entries['lifecalc.stockPortfolio']!).positions).toHaveLength(1);
});

test('TradingView regular-session valuation preserves USD/MYR P/L and alignment at five widths',async({page})=>{
 const entries:Record<string,string|null>={'lifecalc.stockPortfolio':JSON.stringify(portfolio)};await storage(page,entries);let fail=false;
 const quotes={
  'NASDAQ:MU':{...makeQuotes()['NASDAQ:MU'],price:694.79,asOf:'2026-11-07T00:59:59Z',session:'regular',marketState:'closed',status:'delayed',priceType:'delayed',extendedHours:true},
  'AMEX:SPMO':{...makeQuotes()['AMEX:SPMO'],price:124.6,asOf:'2026-11-07T00:42:29Z',session:'regular',marketState:'closed',status:'delayed',priceType:'delayed',extendedHours:true}
 };
 await page.route('**/api/stocks/quotes?**',route=>route.fulfill({json:fail?{quotes:{},errors:{'NASDAQ:MU':'Temporarily unavailable','AMEX:SPMO':'Temporarily unavailable'}}:{quotes,errors:{}}}));await page.route('https://s3.tradingview.com/**',route=>route.abort());await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));await page.goto('/stocks');
 const panel=page.getByRole('region',{name:'Moomoo holdings'});await expect(panel.locator('.stock-summary')).toContainText('US$343.14');await expect(panel.locator('.stock-summary')).toContainText('−US$62.54');await expect(panel.locator('.stock-summary')).toContainText('−RM250.18');
 const mu=page.getByRole('row',{name:'NASDAQ:MU holding'});await expect(mu).toContainText('US$694.79');await mu.getByRole('button',{name:'Quote details for NASDAQ:MU'}).click();await expect(page.getByRole('tooltip')).toContainText('Regular session · Delayed');await expect(page.getByRole('tooltip')).toContainText('MYT');await page.keyboard.press('Escape');await expect(mu.locator('.stock-price-time')).toHaveCount(0);await expect(mu.locator('.stock-money-myr')).toHaveCount(0);
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:950});
  for(const row of await panel.locator('tbody tr').all()){
   if(width===1440)for(const cell of await row.locator('th,td').all())await expectVerticallyCentered(cell,cell.locator(':scope>.stock-cell'),'extended quote table cell');
   else await expectVerticallyCentered(row.locator('th'),row.locator('th>.stock-cell'),'extended quote mobile identity');
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await page.screenshot({path:`outputs/stocks-extended-${width}.png`,fullPage:true});
 }
 fail=true;await panel.getByRole('button',{name:'Refresh quotes'}).click();await mu.getByRole('button',{name:'Quote details for NASDAQ:MU'}).click();await expect(page.getByRole('tooltip')).toContainText('Regular session · Stale');await page.keyboard.press('Escape');await expect(panel.locator('.stock-summary')).toContainText('−US$62.54');
 await panel.locator('summary').click();await expect(panel).toContainText('Now: Market closed');await expect(panel).toContainText('cached for two minutes');
 expect(JSON.parse(entries['lifecalc.stockPortfolio']!)).toEqual(portfolio);
});

test('compact dashboard menus, quote dots and summary-only RM remain accessible',async({page})=>{
 const entries:Record<string,string|null>={'lifecalc.stockPortfolio':JSON.stringify(portfolio),'lifecalc.stocks':JSON.stringify([{symbol:'NASDAQ:MU',name:'Micron Technology',market:'US'},{symbol:'AMEX:SPMO',name:'Invesco S&P 500 Momentum ETF',market:'US'},{symbol:'NASDAQ:AAPL',name:'Apple',market:'US'}])};await storage(page,entries);
 await page.route('**/api/stocks/quotes?**',route=>route.fulfill({json:{quotes:makeQuotes(),errors:{}}}));await page.route('https://s3.tradingview.com/**',route=>route.abort());await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));await page.goto('/stocks');
 const panel=page.getByRole('region',{name:'Moomoo holdings'});await expect(panel.locator('.stock-summary .stock-money-myr')).toHaveCount(3);await expect(panel.locator('table .stock-money-myr')).toHaveCount(0);await expect(panel.locator('.stock-summary-card>span small')).toHaveCount(0);await expect(page.locator('.stock-owned-badge')).toHaveCount(2);
 const borders=await panel.locator('.stock-summary-card').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).borderColor));expect(new Set(borders).size).toBe(1);
 await page.setViewportSize({width:1440,height:1000});
 for(const row of await panel.locator('tbody tr').all()){
  expect((await row.boundingBox())!.height).toBeLessThanOrEqual(76);
  for(const label of ['Quantity','Avg cost','Current price','Market value','Unrealized P/L']){
   const cell=row.locator(`td[data-label="${label}"]`);
   const delta=await cell.evaluate((node,label)=>{const container=node.getBoundingClientRect(),padding=parseFloat(getComputedStyle(node).paddingRight);const value=label==='Current price'?node.querySelector('.stock-price-number')!:label==='Unrealized P/L'?node.querySelector('strong')!:node.querySelector('.stock-cell')!;const range=document.createRange();range.selectNodeContents(value);return Math.abs(range.getBoundingClientRect().right-container.right+padding);},label);expect(delta).toBeLessThanOrEqual(1);
  }
 }
 const row=page.getByRole('row',{name:'NASDAQ:MU holding'}),trigger=row.getByRole('button',{name:'Actions for NASDAQ:MU holding'});
 await trigger.click();const menu=page.getByRole('menu',{name:'Actions for NASDAQ:MU holding'});await expect(menu.getByRole('menuitem',{name:'Edit NASDAQ:MU holding'})).toBeFocused();await page.keyboard.press('ArrowDown');await expect(menu.getByRole('menuitem',{name:'Delete NASDAQ:MU holding'})).toBeFocused();await page.keyboard.press('Escape');await expect(menu).not.toBeVisible();await expect(trigger).toBeFocused();
 for(const width of [360,390,768,1024,1440]){
  await page.setViewportSize({width,height:900});
  const quote=row.getByRole('button',{name:'Quote details for NASDAQ:MU'});await quote.click();const tip=page.getByRole('tooltip');await expect(tip).toContainText('Previous close');await expect(tip).toContainText('Provider update (not last trade)');const box=(await tip.boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);await page.keyboard.press('Escape');
  await trigger.click();await expect(menu).toBeVisible();const bounds=(await menu.boundingBox())!;expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(width);expect(bounds.y).toBeGreaterThanOrEqual(0);expect(bounds.y+bounds.height).toBeLessThanOrEqual(900);await page.keyboard.press('Escape');
  await page.getByRole('heading',{name:'Moomoo holdings'}).click();await page.screenshot({path:`outputs/stocks-compact-${width}.png`,fullPage:true});
 }
 await page.getByRole('button',{name:'Chart data information'}).click();await expect(page.getByRole('tooltip')).toContainText('refresh independently');await page.keyboard.press('Escape');
 expect(JSON.parse(entries['lifecalc.stockPortfolio']!)).toEqual(portfolio);
});


test('TradingView snapshots keep regular value and pre-market reference separate; SPX links out',async({page})=>{
 const entries:Record<string,string|null>={'lifecalc.stockPortfolio':JSON.stringify(portfolio),'lifecalc.stocks':JSON.stringify([{symbol:'NASDAQ:MU',name:'Micron Technology',market:'US'},{symbol:'SP:SPX',name:'S&P 500 Index',market:'US'}]),'lifecalc.stockQuoteCache':JSON.stringify({'NASDAQ:MU':{...makeQuotes()['NASDAQ:MU'],source:'Yahoo Finance stream · unofficial',price:9999,asOf:new Date().toISOString()}})};
 await storage(page,entries);let sockets=0;page.on('websocket',socket=>{if(socket.url().includes('streamer.finance.yahoo'))sockets++;});
 await page.route('**/api/stocks/quotes?**',route=>route.fulfill({json:{quotes:Object.fromEntries(Object.entries(makeQuotes()).map(([symbol,q])=>[symbol,{...q,session:'regular',marketState:'pre-market',extendedQuote:{price:709.29,session:'pre-market',sessionStart:new Date(Date.now()-60000).toISOString()},asOf:new Date().toISOString()}])),errors:{}}}));
 await page.route('https://s3.tradingview.com/**',route=>route.abort());await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));await page.goto('/stocks');await page.locator('.stocks-pick').filter({hasText:'Micron Technology'}).click();
 const detail=page.getByRole('region',{name:'Stock details'});await expect(detail).toContainText('Pre-market reference · US$709.29');await expect(detail).toContainText('TradingView snapshot · 15m delayed');await expect(page.getByRole('region',{name:'Moomoo holdings'})).not.toContainText('9,999');await expect(page.locator('.stock-stream-status')).toHaveCount(0);await expect(page.getByRole('row',{name:'NASDAQ:MU holding'})).toContainText('US$690.00');await expect(page.getByRole('region',{name:'Moomoo holdings'})).toContainText('Refresh every 2 min');
 for(const width of [360,390,768,1024,1440]){await page.setViewportSize({width,height:950});expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);const refresh=page.getByRole('button',{name:'Refresh quotes'});await expectVerticallyCentered(refresh,refresh.locator('svg'),'restored refresh control');await page.screenshot({path:`outputs/stocks-restored-pre-${width}.png`,fullPage:true});}
 await page.locator('.stocks-pick').filter({hasText:'S&P 500 Index'}).click();await expect(detail.getByRole('link',{name:'View S&P 500 on TradingView'})).toHaveAttribute('href','https://www.tradingview.com/symbols/SP-SPX/');await expect(detail.locator('.stocks-chart')).toHaveCount(0);await expect(detail).toContainText('index measured in points');await page.screenshot({path:'outputs/stocks-restored-spx-1440.png',fullPage:true});expect(sockets).toBe(0);expect(JSON.parse(entries['lifecalc.stockPortfolio']!)).toEqual(portfolio);
});

test('holdings automatically refresh TradingView prices after two minutes and retain costs',async({page})=>{
 const entries:Record<string,string|null>={'lifecalc.stockPortfolio':JSON.stringify(portfolio)};await storage(page,entries);await page.clock.install();let calls=0;
 await page.route('**/api/stocks/quotes?**',route=>{
  const symbols=new URL(route.request().url()).searchParams.get('symbols')!;
  if(!symbols.includes('SPMO'))return route.fulfill({json:{quotes:{},errors:{}}});
  calls++;const quotes=makeQuotes();if(calls>1){quotes['NASDAQ:MU'].price=800;quotes['AMEX:SPMO'].price=140;}
  return route.fulfill({json:{quotes,errors:{}}});
 });await page.route('https://s3.tradingview.com/**',route=>route.abort());await page.goto('/stocks');
 const panel=page.getByRole('region',{name:'Moomoo holdings'});await expect(panel.locator('.stock-summary')).toContainText('US$342.11');expect(calls).toBe(1);
 await page.clock.fastForward(119000);expect(calls).toBe(1);await page.clock.fastForward(2000);await expect(panel.locator('.stock-summary')).toContainText('US$388.16');await expect(panel.locator('.stock-summary')).toContainText('−US$17.52');expect(calls).toBe(2);expect(JSON.parse(entries['lifecalc.stockPortfolio']!)).toEqual(portfolio);
});
