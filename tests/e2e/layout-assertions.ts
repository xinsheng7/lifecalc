import {expect} from '@playwright/test';
import type {Locator} from '@playwright/test';

/** Measure rendered content, not the presence of a centering CSS declaration. */
export async function expectVerticallyCentered(container:Locator,contents:Locator,label:string,tolerance=1){
 await expect(container,label+' container must exist').toHaveCount(1);
 await expect(container,label+' container must be visible').toBeVisible();
 const outer=await container.boundingBox();expect(outer,label+' container must have layout bounds').not.toBeNull();
 const children=await contents.all();expect(children.length,label+' must measure at least one visible element').toBeGreaterThan(0);
 for(const [index,child] of children.entries()){
  await expect(child,label+' content '+index+' must be visible').toBeVisible();
  const inner=await child.boundingBox();expect(inner,label+' content must have layout bounds').not.toBeNull();
  const delta=Math.abs(inner!.y+inner!.height/2-outer!.y-outer!.height/2);
  expect(delta,label+' content '+index+' vertical center offset in CSS px').toBeLessThanOrEqual(tolerance);
 }
}
