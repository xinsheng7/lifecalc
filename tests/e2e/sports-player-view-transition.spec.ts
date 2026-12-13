import {test,expect} from '@playwright/test';

test('Football and NBA share interruptible Grid/List motion and respect reduced motion',async({page},info)=>{
 await page.addInitScript(()=>{
   localStorage.setItem('lifecalc.theme','dark');
   const original=Element.prototype.animate;
   (window as unknown as {sportsMotion:unknown[]}).sportsMotion=[];
   Element.prototype.animate=function(frames,options){
     if(this.classList.contains('sports-player-view-content'))(window as unknown as {sportsMotion:unknown[]}).sportsMotion.push({frames,options});
     return original.call(this,frames,options);
   };
 });
 await page.route('**/api/storage/**',route=>route.fulfill({json:{initialized:true,keyCount:0,found:false,value:null,saved:true}}));
 await page.route('**/api/football**',route=>route.fulfill({json:{source:'ESPN',players:[],unavailable:[]}}));
 await page.route('**/api/nba**',route=>route.fulfill({json:{}}));
 const samples:unknown[]=[];
 for(const sport of ['football','nba']){
   await page.goto('/'+sport);if(sport==='nba')await page.getByRole('tab',{name:'My Players',exact:true}).click();
   const section=page.locator(sport==='football'?'.football-my-players':'.nba-players');const content=section.locator('.sports-player-view-content');
   const original=await content.getAttribute('data-view'),next=original==='grid'?'list':'grid';
   await section.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:next==='list'?'List':'Grid',exact:true}).click();await expect(content).toHaveAttribute('data-view',next);
   samples.push(await page.evaluate(()=>(window as unknown as {sportsMotion:unknown[]}).sportsMotion.at(-1)));
   for(const view of [original,next,original]){await section.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:view==='list'?'List':'Grid',exact:true}).click();await expect(content).toHaveAttribute('data-view',view!);}
   await expect.poll(()=>content.evaluate(e=>e.getAnimations().filter(a=>a.playState==='running').length)).toBe(0);
   await page.emulateMedia({reducedMotion:'reduce'});const count=await page.evaluate(()=>(window as unknown as {sportsMotion:unknown[]}).sportsMotion.length);
   await section.getByRole('group',{name:'Player view',exact:true}).getByRole('button',{name:next==='list'?'List':'Grid',exact:true}).click();await expect(content).toHaveAttribute('data-view',next);expect(await page.evaluate(()=>(window as unknown as {sportsMotion:unknown[]}).sportsMotion.length)).toBe(count);
   await section.screenshot({path:info.outputPath(sport+'-view.png')});await page.emulateMedia({reducedMotion:'no-preference'});
 }
 expect(samples[0]).toEqual(samples[1]);expect(samples[0]).toMatchObject({options:{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'}});
});
