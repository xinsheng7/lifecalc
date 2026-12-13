import { expect, test } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  // Exercise persistence without touching the user's real SQLite database.
  const entries: Record<string, string | null> = {};
  await page.route('**/api/storage/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/status')) return route.fulfill({ json: { initialized: true, keyCount: 0 } });
    if (path.endsWith('/batch')) {
      const changes = route.request().postDataJSON().changes as Record<string, { value: string | null }>;
      for (const [key, change] of Object.entries(changes)) entries[key] = change.value;
      return route.fulfill({ json: { saved: true } });
    }
    const key = decodeURIComponent(path.slice('/api/storage/'.length));
    return route.fulfill({ json: { found: entries[key] != null, value: entries[key] ?? null } });
  });
});

test('installments default to a compact list with one shared add-edit drawer', async ({ page }) => {
  await page.goto('/finance/subscriptions');
  await page.getByRole('tab',{name:'Installments',exact:true}).click();
  await page.getByRole('button',{name:'Switch to dark mode'}).filter({visible:true}).click();
  await expect(page.getByRole('heading',{name:'Installments',exact:true})).toHaveCount(1);
  await expect(page.getByLabel('Commitment name',{exact:true})).toHaveCount(0);
  await expect(page.getByText(/Additional saved installment records/)).toHaveCount(0);
  await page.getByRole('button',{name:'+ Add New',exact:true}).click();
  await page.getByRole('button',{name:'Bill or installment',exact:false}).click();
  const drawer=page.getByRole('dialog',{name:'Add commitment',exact:true});
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button',{name:'Phone installment',exact:true}).click();
  await drawer.getByLabel('Total price (RM)',{exact:true}).fill('3000');
  await drawer.getByRole('button',{name:'6 months',exact:true}).click();
  await expect(drawer.locator('.installment-preview')).toContainText('RM500.00');
  for(const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect((await drawer.boundingBox())!.width).toBeLessThanOrEqual(Math.min(width,440));
    const centered=await drawer.locator('.payment-choices button').evaluateAll(buttons=>buttons.every(button=>{const a=button.getBoundingClientRect(),b=button.querySelector('span')!.getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2)<1;}));
    expect(centered).toBe(true);
    if(width===390||width===1440) await drawer.screenshot({path:`test-results/installment-drawer-${width}.png`});
  }
  await drawer.getByRole('button',{name:'Add commitment',exact:true}).click();
  await expect(drawer).toHaveCount(0);
  const row=page.locator('.installment-manager .installments-list > li');
  await expect(row).toContainText('Phone installment');
  await expect(row).toContainText('6 payments scheduled');
  await expect(row).toContainText('RM500.00');
  for(const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const aligned=await row.evaluate(root=>{const a=root.querySelector('.installment-actions')!.getBoundingClientRect(),b=root.querySelector('.installment-amount')!.getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2);});
    expect(aligned).toBeLessThanOrEqual(1);
    if(width===390||width===1440) await page.locator('.installment-manager').screenshot({path:`test-results/installment-list-${width}.png`});
  }
  await row.getByRole('button',{name:'Edit Phone installment',exact:true}).click();
  const edit=page.getByRole('dialog',{name:'Edit commitment',exact:true});
  await expect(edit.getByLabel('Total price (RM)',{exact:true})).toHaveValue('3000.00');
  await edit.getByLabel('Commitment name',{exact:true}).fill('Phone updated');
  await edit.getByRole('button',{name:'Save commitment',exact:true}).click();
  await page.reload();
  await page.getByRole('tab',{name:'Installments',exact:true}).click();
  await expect(row).toContainText('Phone updated');
  await row.getByLabel('Actions for Phone updated',{exact:true}).click();
  await row.getByRole('switch',{name:'Phone updated enabled',exact:true}).click();
  await expect(row).toContainText('Disabled');
  await expect(row.getByRole('switch',{name:'Phone updated enabled',exact:true})).not.toBeChecked();
  page.once('dialog',dialog=>dialog.accept());
  await row.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(row).toHaveCount(0);
});
