import {writeFile,readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {gzipSync} from 'node:zlib';
import {chromium} from 'playwright';
const browser=await chromium.launch({channel:'msedge',headless:true});
const base=(process.env.SITE_URL || 'http://127.0.0.1:4382/elma-emy').replace(/\/$/,'');
const out=process.env.TEST_OUTPUT || 'test-results/reading-performance';
await mkdir(out,{recursive:true});
const checks=[],paperPixels=[];
const ready=p=>p.waitForFunction(()=>window.__site?.inspect().ready==='true');
const lang=(p,l)=>p.waitForFunction(l=>window.__site.inspect().reader.language===l,l);
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
const full=JSON.parse(await readFile('dist-site/api/reading/catalog.json','utf8'));
const sizes={full:gzipSync(JSON.stringify(full)).length};
try{
 for(const language of ['zh-CN','ja','en']){
  const data=JSON.parse(await readFile(`dist-site/api/reading/catalog/${language}.json`,'utf8'));
  sizes[language]=gzipSync(JSON.stringify(data)).length;
  await check('language package integrity '+language,async()=>{
   assert.deepEqual(data.entries.map(e=>e.id),full.entries.map(e=>e.id));
   for(let i=0;i<data.entries.length;i++){assert.deepEqual(Object.keys(data.entries[i].documents),[language]);assert.deepEqual(data.entries[i].documents[language],full.entries[i].documents[language]);assert.deepEqual(data.entries[i].sources,full.entries[i].sources);}
   for(let i=0;i<data.originals.length;i++){assert.deepEqual(Object.keys(data.originals[i].ranges),[language]);assert.deepEqual(data.originals[i].ranges[language],full.originals[i].ranges[language]);}
  });
 }
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:850}}),p=await context.newPage(),errors=[],requests=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>requests.push(r.url()));p.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
  await p.addInitScript(()=>localStorage.setItem('elma-emy:language:v1','ja'));
  await p.goto(base+'/site/letters/?lang=en&entry=06-26');await ready(p);
  await check(`${width} explicit language precedes stored language`,async()=>{assert.equal(await p.evaluate(()=>window.__site.inspect().reader.language),'en');assert.deepEqual(requests.filter(u=>u.includes('/catalog/')).map(u=>u.split('/').at(-1)),['en.json']);});
  await p.locator('[data-menu-open]').click();
  await p.route('**/catalog/ja.json',async r=>{await new Promise(resolve=>setTimeout(resolve,600));await r.continue();});
  await p.route('**/catalog/zh-CN.json',async r=>{await new Promise(resolve=>setTimeout(resolve,200));await r.continue();});
  await check(`${width} language rapid switch keeps last selection`,async()=>{
   await p.locator('[data-reader-language]').selectOption('ja');await p.locator('[data-reader-language]').selectOption('zh-CN');await lang(p,'zh-CN');await p.waitForTimeout(800);assert.equal(await p.evaluate(()=>window.__site.inspect().reader.language),'zh-CN');
   await p.locator('[data-reader-language]').selectOption('ja');await lang(p,'ja');
   await p.locator('[data-reader-language]').selectOption('en');await lang(p,'en');
  });
  await check(`${width} search deep link and progress`,async()=>{
   await p.locator('[data-search]').fill('the');await p.locator('.site-search-results a').first().waitFor();
   const href=await p.locator('.site-search-results a').first().getAttribute('href');assert(href.includes('#'));
   await p.locator('.site-search-results a').first().click();await p.waitForTimeout(150);
   const before=await p.evaluate(()=>window.__site.inspect().reader);await p.reload();await ready(p);const after=await p.evaluate(()=>window.__site.inspect().reader);assert.equal(after.entry,before.entry);assert.equal(after.language,before.language);assert.equal(after.original,before.original);assert.equal(after.view,before.view);
  });
  await check(`${width} diary layout and close views`,async()=>{
   await p.evaluate(()=>window.__site.navigate('/elma-emy/site/elma/?lang=zh-CN'));await ready(p);
   if(width>760){await p.locator('[data-view-right]').click();assert.equal(await p.evaluate(()=>window.__site.inspect().reader.side),1);await p.locator('[data-view]').click();await p.locator('[data-view]').click();assert.equal(await p.evaluate(()=>window.__site.inspect().reader.side),0);}
   else{await p.locator('.site-dom').evaluate(e=>e.scrollTop=150);}
   await p.screenshot({path:`${out}/candidate-${width}-diary.png`});
   assert(!requests.some(u=>/paper-2d|grain.webp/.test(u)));
  });
  await check(`${width} CSS paper pixels stay unchanged after entry`,async()=>{
   const fresh=await browser.newContext({viewport:{width,height:850}}),q=await fresh.newPage();await q.goto(base+'/site/letters/?entry=08-31-closing&lang=zh-CN');await ready(q);
   const clip=await q.locator('.site-dom > .site-paper:not([hidden])').first().evaluate(e=>{const r=e.getBoundingClientRect();return{x:Math.max(0,r.left)+12,y:Math.max(0,r.top)+100,width:8,height:100};});
   const first=await q.screenshot({clip,path:`${out}/paper-first-${width}.png`});await q.waitForTimeout(450);const settled=await q.screenshot({clip,path:`${out}/paper-settled-${width}.png`});const a=await sharp(first).raw().toBuffer(),b=await sharp(settled).raw().toBuffer();assert.equal(a.length,b.length);
   const differences=Array.from(a,(value,index)=>Math.abs(value-b[index]));const max=Math.max(...differences),mean=differences.reduce((sum,value)=>sum+value,0)/differences.length;
   paperPixels.push({width,maxChannelDelta:max,meanChannelDelta:mean});assert(max<=2 && mean<.5,`paper color changed: max=${max}, mean=${mean}`);
   await q.screenshot({path:`${out}/candidate-${width}-letters-stable.png`});await fresh.close();
  });
  await check(`${width} reading survives renderer failure`,async()=>{await p.evaluate(()=>window.dispatchEvent(new Event('site-render-failed')));assert.equal(await p.evaluate(()=>document.body.dataset.siteRenderer),'paper-2d');});
  assert(!requests.some(u=>/site-scene[^/]*\.js/.test(u)));
  assert.deepEqual(errors,[]);await context.close();
 }
 await check('failed language request can retry',async()=>{
  const c=await browser.newContext(),p=await c.newPage();await p.goto(base+'/site/letters/?lang=zh-CN');await ready(p);await p.locator('[data-menu-open]').click();let count=0;
  await p.route('**/catalog/ja.json',r=>++count===1?r.fulfill({status:503,body:'retry'}):r.continue());
  await p.locator('[data-reader-language]').selectOption('ja');await p.waitForFunction(()=>document.querySelector('[data-reader-language]').value==='zh-CN');assert.equal(await p.evaluate(()=>window.__site.inspect().reader.language),'zh-CN');
  await p.locator('[data-reader-language]').selectOption('ja');await lang(p,'ja');assert.equal(count,2);await c.close();
 });
 await check('late photo module cannot reveal canvas or overwrite reading',async()=>{
  const c=await browser.newContext(),p=await c.newPage();await p.route('**/*site-scene*.js',async r=>{await new Promise(resolve=>setTimeout(resolve,1500));await r.continue();});await p.goto(base+'/');await ready(p);await p.locator('[data-photo-entry]').first().click();await ready(p);await p.waitForTimeout(2200);assert.equal(await p.evaluate(()=>document.body.dataset.siteSection),'letters');assert.equal(await p.locator('#site-canvas').evaluate(e=>e.hidden),true);assert.equal(await p.evaluate(()=>document.body.dataset.siteRenderer),'paper-2d');
  await p.evaluate(async()=>{for(const path of ['/site/','/site/elma/','/site/','/site/letters/'])window.__site.navigate('/elma-emy'+path);});await ready(p);await p.waitForTimeout(400);assert.equal(await p.evaluate(()=>window.__site.inspect().section),'letters');assert.equal(await p.locator('#site-canvas').evaluate(e=>e.hidden),true);await c.close();
 });
 await check('leaving a reading route invalidates its pending language choice',async()=>{
  const c=await browser.newContext(),p=await c.newPage();await p.goto(base+'/site/letters/?lang=zh-CN');await ready(p);await p.locator('[data-menu-open]').click();
  await p.route('**/catalog/ja.json',async r=>{await new Promise(resolve=>setTimeout(resolve,800));await r.continue();});
  await p.locator('[data-reader-language]').selectOption('ja');await p.evaluate(()=>window.__site.navigate('/elma-emy/site/elma/?lang=zh-CN'));await ready(p);await p.waitForTimeout(1100);
  assert.equal(await p.evaluate(()=>window.__site.inspect().reader.section),'elma');assert.equal(await p.evaluate(()=>window.__site.inspect().reader.language),'zh-CN');await c.close();
 });
 await check('late photo lighting cannot restart drops after leaving home',async()=>{
  const c=await browser.newContext(),p=await c.newPage();let started=false;
  await p.route('**/photo-sun.exr',async r=>{started=true;await new Promise(resolve=>setTimeout(resolve,1600));await r.continue();});
  await p.goto(base+'/');await ready(p);await p.waitForFunction(()=>window.__site.inspect().scene);for(let i=0;i<50&&!started;i++)await p.waitForTimeout(100);assert(started);
  await p.locator('[data-photo-entry]').first().click();await ready(p);await p.waitForTimeout(2200);const inspect=await p.evaluate(()=>window.__site.inspect());assert.equal(inspect.section,'letters');assert.equal(inspect.scene.prints,0);assert.equal(await p.locator('#site-canvas').evaluate(e=>e.hidden),true);await c.close();
 });
 await check('WebGL disabled supports home navigation and reading',async()=>{
  const c=await browser.newContext(),p=await c.newPage();await p.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return /^webgl/.test(type)?null:get.call(this,type,...args);};});await p.goto(base+'/');await ready(p);await p.locator('[data-photo-entry]').last().click();await ready(p);await p.waitForTimeout(1000);assert.equal(await p.evaluate(()=>window.__site.inspect().reader.section),'elma');assert.equal(await p.locator('#site-canvas').evaluate(e=>e.hidden),true);await c.close();
 });
 await check('reduced motion preserves readable page turning',async()=>{
  const c=await browser.newContext({reducedMotion:'reduce'}),p=await c.newPage();await p.goto(base+'/site/letters/');await ready(p);const before=await p.locator('[data-counter]').textContent();await p.locator('[data-next]').click();await p.waitForFunction(()=>!document.body.hasAttribute('data-site-transitioning'));assert.notEqual(await p.locator('[data-counter]').textContent(),before);await c.close();
 });
}finally{await writeFile(out+'/regression.json',JSON.stringify({sizes,paperPixels,checks},null,2));await browser.close();}
