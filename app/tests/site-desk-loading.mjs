import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base=(process.env.SITE_URL || 'http://127.0.0.1:4382/elma-emy').replace(/\/$/,'');
const output=process.env.TEST_OUTPUT || 'test-results/site-desk';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const results=[];
async function check(name,run){await run();results.push(name);console.log('PASS '+name);}
const ready=page=>page.waitForFunction(()=>window.__site?.inspect().ready==='true');
const photo=page=>page.waitForFunction(()=>window.__site?.inspect().scene?.prints>0,null,{timeout:25000});
try {
 for(const [width,dpr] of [[1280,1],[1440,2],[390,3]])await check(`${width}@${dpr}: preload, CSS and WebGL share one full-resolution image`,async()=>{
  const context=await browser.newContext({viewport:{width,height:850},deviceScaleFactor:dpr}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
  await page.goto(base+'/');await photo(page);
  const state=await page.evaluate(()=>({texture:window.__site.inspect().scene.deskTexture,viewHeight:window.__site.inspect().scene.contentHeight,cssSize:getComputedStyle(document.body).backgroundSize,preload:document.querySelector('link[rel="preload"][as="image"]').href,css:getComputedStyle(document.body).backgroundImage,resources:performance.getEntriesByType('resource').map(r=>({name:r.name,transfer:r.transferSize,bytes:r.encodedBodySize,start:r.startTime,end:r.responseEnd}))}));
  assert.equal(state.texture.url,state.preload);assert(state.css.includes(new URL(state.preload).pathname), JSON.stringify(state));assert.equal(state.texture.width,3072);assert.equal(state.texture.height,2304);
  const cssDimensions=state.cssSize.split(' ').map(parseFloat);assert(Math.abs(cssDimensions[0]-1.6/state.viewHeight*850)<.1);assert(Math.abs(cssDimensions[1]-1.2/state.viewHeight*850)<.1);
  const desk=state.resources.filter(r=>r.name===state.preload && r.transfer>0);assert.equal(desk.length,1);assert.equal(desk[0].bytes,420871);
  assert(!state.resources.some(r=>/desk-display\.avif|\/desk\.webp/.test(r.name)));
  const binary=state.resources.find(r=>/fall-classic-\d+\.bin\.gz$/.test(r.name)),sun=state.resources.find(r=>r.name.includes('photo-sun.exr')),environment=state.resources.find(r=>r.name.includes('photo-environment.exr'));
  assert(binary&&sun&&environment,'The first clip and photo lighting must be present');
  assert(!state.resources.some(r=>r.name.endsWith('/fall-classic.bin.gz')),'Startup must not download the whole motion archive');
  await page.screenshot({path:`${output}/home-${width}-dpr${dpr}.png`});
  await page.locator('[data-photo-entry]').first().click();await ready(page);assert.equal(await page.locator('#site-canvas').evaluate(e=>e.hidden),true);
  assert.deepEqual(errors,[]);await context.close();
 });
 await check('mobile static desk is visible before the scene module arrives',async()=>{
  const context=await browser.newContext({viewport:{width:390,height:850},deviceScaleFactor:3}),page=await context.newPage();let release;
  const gate=new Promise(resolve=>release=resolve);await page.route('**/*site-scene*.js',async route=>{await gate;await route.continue();});
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});await ready(page);
  const state=await page.evaluate(async()=>{const href=document.querySelector('link[rel="preload"][as="image"]').href;const image=new Image();image.src=href;await image.decode();return{scene:window.__site.inspect().scene,css:getComputedStyle(document.body).backgroundImage,size:getComputedStyle(document.body).backgroundSize};});
  assert(!state.scene);assert(state.css.includes('desk-detail.avif'));assert(Math.abs(parseFloat(state.size)-1.6/.66*850)<.1);
  await page.screenshot({path:`${output}/mobile-static-before-scene.png`});release();await photo(page);await context.close();
 });
 await check('AVIF failure switches CSS and WebGL to the same WebP fallback',async()=>{
  const context=await browser.newContext(),page=await context.newPage();await page.route('**/desk-detail.avif',r=>r.abort('failed'));
  await page.goto(base+'/');await photo(page);const state=await page.evaluate(()=>({texture:window.__site.inspect().scene.deskTexture,css:getComputedStyle(document.body).backgroundImage}));assert(state.texture.url.endsWith('/elma-emy/assets/site/sunlit/desk.webp'));assert(state.css.includes(new URL(state.texture.url).pathname), JSON.stringify(state));assert(!state.css.includes('desk-detail.avif'));await context.close();
 });
 await check('lighting failure preserves entry and retries on return home',async()=>{
  const context=await browser.newContext(),page=await context.newPage();let attempts=0;
  await page.route('**/photo-sun.exr',r=>++attempts===1?r.fulfill({status:503,body:'temporary failure'}):r.continue());
  await page.goto(base+'/');await ready(page);await page.waitForFunction(()=>!document.querySelector('.site-status').hidden);
  await page.locator('[data-photo-entry]').first().click();await ready(page);assert.equal(await page.evaluate(()=>window.__site.inspect().section),'letters');
  await page.locator('[data-site-nav="photos"]').click();await photo(page);assert.equal(attempts,2);await context.close();
 });
}finally{await writeFile(output+'/desk-loading.json',JSON.stringify({browser:browser.version(),checks:results},null,2));await browser.close();}
