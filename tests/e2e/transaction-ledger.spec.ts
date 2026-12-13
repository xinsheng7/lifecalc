import { expect, test } from '@playwright/test';
import type { Page, APIRequestContext } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { DEFAULT_FINANCE_STATE, normalizeFinanceState } from '../../src/state/defaults';
import type { FinanceState } from '../../src/types/finance';

const seed: FinanceState = {...DEFAULT_FINANCE_STATE, activeTab:'activity',holdings:[
  {id:'a',name:'Bank A — emergency savings and daily spending account',balance:1000.25,annualRatePercent:3,isEpf:false,fixedDepositTenureMonths:null},
  {id:'b',name:'E-wallet',balance:100,annualRatePercent:0,isEpf:false,fixedDepositTenureMonths:null},
  {id:'fd',name:'Fixed deposit',balance:5000,annualRatePercent:4,isEpf:false,fixedDepositTenureMonths:12},
]};
const legacy=[{id:'legacy',kind:'history',name:'Old headphones',price:800,done:true,purchasedOn:'2026-01-01'}];
async function stored(request: APIRequestContext): Promise<FinanceState> { const result=await request.get('/api/storage/lifecalc.finance');return JSON.parse((await result.json()).value); }

test.use({ actionTimeout: 15000 });

test.beforeEach(async({page,request})=>{
  const status=await request.get('/api/storage/status').then(r=>r.json());
  expect(status.databasePath).toContain('finance-ledger-e2e-');
  if(!status.initialized)expect((await request.post('/api/storage/import',{data:{entries:{}}})).ok()).toBeTruthy();
  await request.put('/api/storage/lifecalc.finance',{data:{value:JSON.stringify(seed)}});
  await request.put('/api/storage/lifecalc.lists',{data:{value:JSON.stringify(legacy)}});
  await page.addInitScript(()=>localStorage.setItem('lifecalc.theme','dark'));
  await page.route('**/api/f1/**',route=>route.fulfill({status:503,json:{error:'Not used in ledger test'}}));
});
async function enable(page:Page) {
  await page.goto('/finance/activity');await expect(page.getByText('Old headphones',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Preview opening balances',exact:true}).click();
  await expect(page.getByRole('heading',{name:/Opening balance preview/})).toBeVisible();
  await page.getByRole('button',{name:'Enable transactions',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Opening balances preserved'})).toBeVisible();
}
async function add(page:Page,kind:string,name:string,amount:string,to?:string) {
  await page.locator(`[data-ledger-add="${kind}"]`).click();
  const form=page.getByRole('form',{name:'Record transaction'});
  await form.getByLabel('Description',{exact:true}).fill(name);
  await form.getByLabel('Amount (RM)',{exact:true}).fill(amount);
  if(to)await form.getByRole('combobox',{name:'To account',exact:true}).selectOption({label:'E-wallet'});
  await form.getByRole('button',{name:'Confirm transaction',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Account balances updated once'})).toBeVisible();
}

test('real SQLite: activation, payments, transfer, reversal, reload and backup restore',async({page,request})=>{
  test.setTimeout(120000);await enable(page);
  expect((await stored(request)).holdings).toEqual(normalizeFinanceState(seed).holdings);expect((await stored(request)).ledger!.entries).toHaveLength(0);
  await add(page,'expense','New headphones','800');
  expect((await stored(request)).holdings[0].balance).toBe(200.25);
  await page.reload();await expect(page.getByText('New headphones',{exact:true})).toBeVisible();
  expect((await stored(request)).ledger!.entries).toHaveLength(1);
  await add(page,'transfer','Top up wallet','100','b');
  let result=await stored(request);expect(result.holdings[0].balance).toBe(100.25);expect(result.holdings[1].balance).toBe(200);
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Reverse Top up wallet',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Transaction reversed'})).toBeVisible();
  result=await stored(request);expect(result.holdings[0].balance).toBe(200.25);expect(result.holdings[1].balance).toBe(100);expect(result.ledger!.entries).toHaveLength(3);
  await add(page,'income','Salary received','1234.56');await add(page,'refund','Refund received','10.20');
  await page.getByLabel('Search transactions',{exact:true}).fill('headphones');await expect(page.locator('.ledger-entry')).toHaveCount(1);await page.getByLabel('Search transactions',{exact:true}).fill('');
  await page.getByText('Filter transactions',{exact:true}).click();await page.getByRole('combobox',{name:'Type',exact:true}).selectOption('transfer');await expect(page.locator('.ledger-entry')).toHaveCount(1);await page.getByRole('combobox',{name:'Type',exact:true}).selectOption('all');
  await page.getByLabel('Include reversed entries',{exact:true}).uncheck();await expect(page.locator('.ledger-entry')).toHaveCount(3);await page.getByLabel('Include reversed entries',{exact:true}).check();
  const finance=await stored(request);
  // Exercise the app's validated restore path, not just a serializer round trip.
  await page.goto('/');await expect(page.getByRole('button',{name:'Export data',exact:true})).toBeVisible();
  const savedBackupResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/storage/backups'&&response.request().method()==='POST');await page.getByRole('button',{name:'Export data',exact:true}).click();const backupResponse=await savedBackupResponse;expect(backupResponse.ok()).toBeTruthy();const savedMeta=await backupResponse.json() as {path:string};const backupBytes=await readFile(savedMeta.path);const backup=JSON.parse(backupBytes.toString());
  expect(backup['lifecalc.finance'].ledger.entries).toHaveLength(5);expect(backup['lifecalc.lists']).toEqual(legacy);
  page.once('dialog',dialog=>dialog.accept());await page.locator('input[type=file]').setInputFiles({name:'ledger-backup.json',mimeType:'application/json',buffer:backupBytes});
  await expect(page.getByText('Imported ledger-backup.json.',{exact:true})).toBeVisible();
  await expect.poll(async()=>(await stored(request)).ledger!.entries.length).toBe(5);
  await page.goto('/finance/accounts');await expect(page.locator('#holding-a-balance')).toHaveValue(String(finance.holdings[0].balance));
  await page.locator('#holding-a-balance').fill('1500');await page.locator('#holding-a-balance').blur();
  await expect.poll(async()=>(await stored(request)).ledger!.entries.length).toBe(6);expect((await stored(request)).ledger!.entries.at(-1)!.kind).toBe('adjustment');
  await page.goto('/finance/activity');const paymentValue=await request.get('/api/storage/lifecalc.lists').then(r=>r.json());expect(JSON.parse(paymentValue.value)).toEqual(legacy);
});

test('responsive actual forms, quick add, validation and recovery download',async({page,request},testInfo)=>{
  test.setTimeout(120000);await enable(page);
  for(const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    await page.locator('[data-ledger-add="transfer"]').click();
    const form=page.getByRole('form',{name:'Record transaction'});await form.getByLabel('Description',{exact:true}).fill('Transfer with a long descriptive name for a household purchase payment');await form.getByLabel('Amount (RM)',{exact:true}).fill('999999999.99');
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({path:`outputs/ledger-${testInfo.project.name}-${width}.png`,fullPage:true});
    await form.getByRole('button',{name:'Cancel',exact:true}).click();
  }
  await page.getByRole('button',{name:'+ Add New',exact:true}).click();await page.getByRole('button',{name:'Expense or purchase Confirm a payment from an account'}).click();
  const form=page.getByRole('form',{name:'Record transaction'});await expect(form).toBeVisible();await form.getByLabel('Description',{exact:true}).fill('Too much');await form.getByLabel('Amount (RM)',{exact:true}).fill('2000');await form.getByRole('button',{name:'Confirm transaction',exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(/negative/);expect((await stored(request)).ledger!.entries).toHaveLength(0);
  await form.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByText('Opening balances, reconciliation & recovery',{exact:true}).click();
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download opening checkpoint',exact:true}).click();const file=await download;const contents=JSON.parse(await readFile((await file.path())!,'utf8'));expect(contents.finance.holdings).toEqual(normalizeFinanceState(seed).holdings);
  page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Undo activation',exact:true}).click();await expect(page.getByRole('button',{name:'Preview opening balances',exact:true})).toBeVisible();expect((await stored(request)).ledger).toBeUndefined();
});

test('legacy payment linking stays explicit, responsive and duplicate-safe',async({page,request},testInfo)=>{
  await enable(page);await page.setViewportSize({width:360,height:900});
  await page.getByText('Purchase history & legacy records',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Record payment',exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:'outputs/ledger-legacy-'+testInfo.project.name+'.png',fullPage:true});
  await page.getByRole('button',{name:'Record payment',exact:true}).click();
  const form=page.getByRole('form',{name:'Record transaction'});await expect(form.getByLabel('Description',{exact:true})).toHaveValue('Old headphones');await expect(form.getByLabel('Amount (RM)',{exact:true})).toHaveValue('800');
  page.once('dialog',dialog=>dialog.accept());await form.getByRole('button',{name:'Confirm transaction',exact:true}).click();
  await expect(page.getByText('Payment linked',{exact:true})).toBeVisible();
  expect((await stored(request)).ledger!.entries).toHaveLength(1);expect((await stored(request)).ledger!.entries[0].sourcePurchaseId).toBe('legacy');expect((await stored(request)).holdings[0].balance).toBe(200.25);
  await expect(page.getByRole('button',{name:'Record payment',exact:true})).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
