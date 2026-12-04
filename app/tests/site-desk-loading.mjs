import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base=(process.env.SITE_URL || 'http://127.0.0.1:4322/elma-emy').replace(/\/$/,'');
const output=process.env.TEST_OUTPUT || 'test-results/site-desk';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const results=[];
async function check(name,run){await run();results.push(name);console.log('PASS '+name);}
const ready=page=>page.waitForFunction(()=>window.__site?.inspect().ready==='true');
const photo=async page=>{await page.waitForFunction(()=>window.__site?.inspect().scene?.prints>0,null,{timeout:25000});await page.evaluate(()=>window.__siteDesk.ready());};
try {
 await check('first photo waits for the high-resolution desk without a blurry preview',async()=>{
  const context=await browser.newContext({viewport:{width:390,height:850},deviceScaleFactor:3}),page=await context.newPage();
  let release,started;const gate=new Promise(resolve=>release=resolve),requested=new Promise(resolve=>started=resolve);
  await page.route('**/desk-tiles/**',async route=>{started();await gate;await route.continue();});
  try {
   await page.goto(base+'/',{waitUntil:'domcontentloaded'});await requested;
   await page.waitForFunction(()=>!!window.__site);await page.waitForTimeout(300);
   const initial=await page.evaluate(()=>({first:performance.getEntriesByName('photo:first-render-end').length,css:getComputedStyle(document.body).backgroundImage,preloads:[...document.querySelectorAll('link[rel="preload"],link[rel="modulepreload"]')].map(e=>e.href)}));
   assert.equal(initial.first,0);assert(!initial.css.includes('data:image/webp'));
   assert(!initial.preloads.some(url=>/site-scene|\.exr$|display-lut/.test(url)),'No early scene or lighting requests');
   release();await photo(page);
   const final=await page.evaluate(()=>({texture:window.__site.inspect().scene.deskTexture.url,css:getComputedStyle(document.body).backgroundImage}));
   assert(final.texture.startsWith('blob:'));assert(final.css.includes(final.texture));
  }finally{release();await context.close();}
 });
 for(const [width,height,dpr,name,w,h,bytes] of [
  [1280,850,1,'landscape',2304,1216,169595],
  [1440,850,2,'landscape',2304,1216,169595],
  [2560,1080,1,'mobile',3072,1536,294368],
 ])await check(`${width}x${height}@${dpr}: preload, CSS and WebGL share the ${name} image`,async()=>{
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
  await page.goto(base+'/');await photo(page);
  const state=await page.evaluate(()=>({texture:window.__site.inspect().scene.deskTexture,viewHeight:window.__site.inspect().scene.contentHeight,cssSize:getComputedStyle(document.body).backgroundSize,preload:document.querySelector('link[data-site-desk]').href,css:getComputedStyle(document.body).backgroundImage,resources:performance.getEntriesByType('resource').map(r=>({name:r.name,transfer:r.transferSize,bytes:r.encodedBodySize,start:r.startTime,end:r.responseEnd}))}));
  assert.equal(state.texture.url,state.preload);assert(state.css.includes(new URL(state.preload).pathname), JSON.stringify(state));assert(state.preload.endsWith('/desk-'+name+'.avif'));assert.equal(state.texture.width,w);assert.equal(state.texture.height,h);
  const cssDimensions=state.cssSize.split(' ').map(parseFloat);assert(Math.abs(cssDimensions[0]-(w/1920)/state.viewHeight*height)<.1);assert(Math.abs(cssDimensions[1]-(h/1920)/state.viewHeight*height)<.1);
  const desk=state.resources.filter(r=>r.name===state.preload && r.transfer>0);assert.equal(desk.length,1);assert.equal(desk[0].bytes,bytes);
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
  const state=await page.evaluate(async()=>{const desk=await window.__siteDesk.ready();return{scene:window.__site.inspect().scene,css:getComputedStyle(document.body).backgroundImage,url:desk.image.src,tiles:performance.getEntriesByType('resource').filter(r=>r.name.includes('/desk-tiles/')).map(r=>r.encodedBodySize)};});
  assert(!state.scene);assert(state.css.includes(state.url));assert.equal(state.tiles.length,6);assert.equal(state.tiles.reduce((a,b)=>a+b,0),101861);
  await page.screenshot({path:`${output}/mobile-static-before-scene.png`});release();await photo(page);await context.close();
 });
 await check('AVIF failure switches CSS and WebGL to the same WebP fallback',async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:850}}),page=await context.newPage();await page.route(/\/desk-(landscape|detail)\.avif$/,r=>r.abort('failed'));
  await page.goto(base+'/');await photo(page);const state=await page.evaluate(()=>({texture:window.__site.inspect().scene.deskTexture,css:getComputedStyle(document.body).backgroundImage}));assert(state.texture.url.endsWith('/elma-emy/assets/site/sunlit/desk.webp'));assert(state.css.includes(new URL(state.texture.url).pathname), JSON.stringify(state));assert(!state.css.includes('desk-detail.avif'));await context.close();
 });
 await check('desktop resize and mobile rotation keep CSS and WebGL in sync',async()=>{
  const context=await browser.newContext({viewport:{width:1920,height:1080}}),page=await context.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(String(error)));
  const synced=mode=>page.waitForFunction(mode=>{
   const scene=window.__site?.inspect().scene,css=getComputedStyle(document.body).backgroundImage;
   return scene?.deskTexture.url.endsWith('/desk-'+mode+'.avif') && css.includes('/desk-'+mode+'.avif');
  },mode);
  await page.goto(base+'/');await photo(page);await synced('landscape');
  for(const [width,height,mode] of [[2560,1080,'mobile'],[1920,1080,'mobile'],[390,850,'mobile'],[740,390,'mobile'],[390,850,'mobile']]){
   await page.setViewportSize({width,height});await synced(mode);
  }
  await page.locator('[data-photo-entry]').first().click();await ready(page);
  assert.equal(await page.locator('#site-canvas').evaluate(e=>e.hidden),true);
  assert(!(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundImage)).includes('/desk-'));
  await page.locator('[data-site-nav="photos"]').click();await photo(page);await synced('mobile');
  assert.deepEqual(errors,[]);await context.close();
 });
 await check('direct mobile reading downloads no desk until opening photos',async()=>{
  const context=await browser.newContext({viewport:{width:390,height:850},deviceScaleFactor:3}),page=await context.newPage();
  const requests=[];page.on('request',r=>{if(r.url().includes('/desk-tiles/')||/\/desk-(?:detail|landscape|portrait|mobile)\.avif$/.test(r.url()))requests.push(r.url());});
  await page.goto(base+'/site/letters/');await ready(page);assert.deepEqual(requests,[]);
  await page.locator('[data-site-nav="photos"]').click();await photo(page);
  assert.equal(requests.length,6);assert(requests.every(url=>url.includes('/desk-tiles/')));
  await context.close();
 });
 await check('slow resize preserves the aligned desk and ignores out-of-order responses',async()=>{
  const context=await browser.newContext({viewport:{width:1920,height:1080}}),page=await context.newPage();
  let release, requested;
  const held=new Promise(resolve=>release=resolve),started=new Promise(resolve=>requested=resolve);
  await page.route('**/desk-tiles/3/1_0.avif',async route=>{requested();await held;await route.continue();});
  const mode=()=>page.evaluate(()=>({active:document.documentElement.dataset.deskVariant,underlay:document.documentElement.dataset.deskUnderlay,css:getComputedStyle(document.body).backgroundImage,texture:window.__site?.inspect().scene?.deskTexture.url}));
  try{
   await page.goto(base+'/');await photo(page);
   await page.setViewportSize({width:900,height:1200});
   await Promise.race([started,new Promise((_,reject)=>setTimeout(()=>reject(Error('full desk request did not start')),5000))]);
   let state=await mode();assert.equal(state.active,'landscape');assert.equal(state.underlay,'true');
   assert(state.css.includes('data:image/webp'));assert(state.texture.endsWith('desk-landscape.avif'));
   await page.setViewportSize({width:390,height:850});
   await page.waitForFunction(()=>window.__site?.inspect().scene?.deskTexture.url.startsWith('blob:'));
   const response=page.waitForResponse('**/desk-tiles/3/1_0.avif');release();await response;
   await page.evaluate(async()=>{const image=new Image();image.src=new URL('assets/site/sunlit/desk-detail.avif',location.href).href;await image.decode();});
   state=await mode();assert.equal(state.active,'tiles');assert.equal(state.underlay,'false');
   assert(state.texture.startsWith('blob:'));
  }finally{release();await context.close();}
 });
 await check('a failed initial crop falls back to the full AVIF before WebP',async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:850}}),page=await context.newPage();
  await page.route('**/desk-landscape.avif',route=>route.abort());
  await page.goto(base+'/');await photo(page);
  const state=await page.evaluate(()=>({css:getComputedStyle(document.body).backgroundImage,texture:window.__site.inspect().scene.deskTexture.url}));
  assert(state.css.includes('desk-detail.avif'));assert(state.texture.endsWith('desk-detail.avif'));
  await context.close();
 });
 await check('without WebGL the photo page retains the selected wood background',async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:850}}),page=await context.newPage();
  await context.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return String(type).includes('webgl')?null:get.call(this,type,...args);};});
  await page.goto(base+'/');await ready(page);
  await page.waitForFunction(()=>document.body.dataset.siteRenderer==='dom');await page.evaluate(()=>window.__siteDesk.ready());
  assert((await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundImage)).includes('desk-landscape.avif'));
  await context.close();
 });
 await check('with scripts disabled the static page still uses the full WebP desk',async()=>{
  const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:1280,height:850}}),page=await context.newPage();
  const response=page.waitForResponse('**/desk.webp');
  await page.goto(base+'/');assert((await response).ok());await context.close();
 });
 await check('lighting failure preserves entry and retries on return home',async()=>{
  const context=await browser.newContext(),page=await context.newPage();let attempts=0;
  await page.route('**/photo-sun.exr',r=>++attempts===1?r.fulfill({status:503,body:'temporary failure'}):r.continue());
  await page.goto(base+'/');await ready(page);await page.waitForFunction(()=>!document.querySelector('.site-status').hidden);
  await page.locator('[data-photo-entry]').first().click();await ready(page);assert.equal(await page.evaluate(()=>window.__site.inspect().section),'letters');
  await page.locator('[data-site-nav="photos"]').click();await photo(page);assert.equal(attempts,2);await context.close();
 });
}finally{await writeFile(output+'/desk-loading.json',JSON.stringify({browser:browser.version(),checks:results},null,2));await browser.close();}
