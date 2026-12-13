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

test('forecast rules update monthly totals and persist without changing actual cash', async ({ page }) => {
  await page.goto('/finance/timeline');
  await page.getByRole('button', { name:'Switch to dark mode' }).filter({visible:true}).click();
  const actual = await page.locator('.timeline-heading strong').textContent();
  const rules = page.locator('.timeline-rules');
  const table = page.getByRole('table', { name:'Projected cash flow by month' });
  const baseIncome = await table.locator('tbody tr').first().locator('td').nth(1).textContent();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await rules.getByRole('button', { name:'+ Add Rule', exact:true }).click();
  let editor = rules.getByRole('form', { name:'Forecast rule editor' });
  await editor.getByLabel('Increase (%)', { exact:true }).fill('10');
  await editor.getByRole('button', { name:'Save rule', exact:true }).click();
  await expect(rules.getByRole('status')).toContainText('Rule saved');
  await expect(table.locator('tbody tr').first().locator('td').nth(1)).not.toHaveText(baseIncome!);
  await rules.getByRole('button', { name:'+ Add Rule', exact:true }).click();
  await page.getByRole('group', { name:'What is changing?' }).getByRole('button', { name:/^Bonus/ }).click();
  editor = rules.getByRole('form', { name:'Forecast rule editor' });
  await editor.getByRole('button', { name:/^Every /  }).click();
  await editor.getByRole('button', { name:'Save rule', exact:true }).click();
  await expect(table.locator('tbody tr').first().locator('td').nth(1)).toContainText('RM17,600.00');
  await rules.getByRole('button', { name:'+ Add Rule', exact:true }).click();
  await page.getByRole('group', { name:'What is changing?' }).getByRole('button', { name:/^Living expenses/ }).click();
  editor = rules.getByRole('form', { name:'Forecast rule editor' });
  await editor.getByLabel('Override monthly living expenses (RM)', { exact:true }).fill('2000');
  for (const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const centered = await editor.locator('.payment-choices button').evaluateAll(buttons=>buttons.every(button=>{ const a=button.getBoundingClientRect(),b=button.querySelector('span')!.getBoundingClientRect(); return Math.abs(a.top+a.height/2-b.top-b.height/2)<1; }));
    expect(centered).toBe(true);
    if(width===390 || width===1440) { await page.getByRole('dialog').screenshot({path:`test-results/timeline-rules-drawer-${width}.png`}); }
  }
  await editor.getByRole('button', { name:'Save rule', exact:true }).click();
  await expect(rules.locator('li')).toHaveCount(3);
  await expect(table.locator('tbody tr').first().locator('td').nth(3)).toContainText('RM2,380.67');
  await expect(page.locator('.timeline-heading strong')).toHaveText(actual!);
  await page.reload();
  await expect(rules.locator('li')).toHaveCount(3);
  await expect(table.locator('tbody tr').first().locator('td').nth(3)).toContainText('RM2,380.67');
  await expect(table.locator('tbody tr').first().locator('td').nth(1)).toContainText('RM17,600.00');
  await rules.getByRole('button',{name:'Edit rule Salary increase',exact:true}).click();
  await rules.getByLabel('Increase (%)',{exact:true}).fill('5');
  await rules.getByRole('button',{name:'Save rule',exact:true}).click();
  await expect(table.locator('tbody tr').first().locator('td').nth(1)).toContainText('RM16,800.00');  await rules.getByRole('button',{name:'+ Add Rule',exact:true}).click();
  await page.getByRole('group',{name:'What is changing?'}).getByRole('button',{name:/^Living expenses/}).click();
  editor=rules.getByRole('form',{name:'Forecast rule editor'});
  await editor.getByLabel('Rule name',{exact:true}).fill('Holiday spending');
  await editor.getByLabel('Override monthly living expenses (RM)',{exact:true}).fill('2500');
  await expect(editor.getByRole('alert')).toContainText('Overlapping living-cost rules');
  await expect(editor.locator('.forecast-rule-preview')).toContainText('RM2,500.00');
  await editor.getByRole('button',{name:'Save rule',exact:true}).click();
  await expect(table.locator('tbody tr').first().locator('td').nth(3)).toContainText('RM2,880.67');
  await expect(rules.getByRole('note')).toContainText('2 enabled living-cost rules overlap');
  await rules.getByRole('switch',{name:'Rule Holiday spending enabled',exact:true}).click();
  await expect(rules.getByRole('switch',{name:'Rule Holiday spending enabled',exact:true})).toHaveAttribute('aria-checked','false');
  await expect(rules.getByRole('note')).toHaveCount(0);
  await expect(table.locator('tbody tr').first().locator('td').nth(3)).toContainText('RM2,380.67');
  for(const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const row=rules.locator('li').first();
    const centered=await row.evaluate(root=>{const a=root.querySelector('.forecast-rule-actions')!.getBoundingClientRect();const b=root.getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2);});
    expect(centered).toBeLessThanOrEqual(1);
    if(width===390||width===1440){await page.mouse.move(0,0);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`test-results/forecast-rule-list-${width}.png`,fullPage:true});}
  }
  await rules.getByRole('button',{name:'Edit rule Bonus',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Edit forecast rule'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});