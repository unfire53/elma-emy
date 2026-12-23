import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { readFile } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
const root=resolve(process.env.STARTUP_ROOT||'dist-site');
await mkdir('test-results/startup',{recursive:true});
const prefix=process.env.STARTUP_PREFIX||'';
const expectedPhotoIds=JSON.parse(await readFile(resolve(root,'assets/photos-study/manifest.json'),'utf8')).map(photo=>photo.id);
const base='http://127.0.0.1:4336'+prefix+'/';
const server=createServer(async(req,res)=>{try {
 const requestPath=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(prefix&&!requestPath.startsWith(prefix+'/')){res.writeHead(404).end();return;}
 const path=requestPath.slice(prefix.length);
 const file=resolve(root,'.'+path+(path.endsWith('/')?'index.html':''));
 if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
 res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp'})[extname(file)]||'application/octet-stream');res.end(await readFile(file));
}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4336,'127.0.0.1',r));
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
for(const viewport of [{width:1440,height:960,dpr:1},{width:1440,height:960,dpr:2},{width:390,height:844,dpr:3}]){
 const page=await browser.newPage({viewport,deviceScaleFactor:viewport.dpr});
 const requests=[];page.on('request',r=>requests.push(new URL(r.url()).pathname));
 await page.route('**/*.js',r=>r.abort());
 let release; const gate=new Promise(r=>release=r);
 await page.route('**/*.css',async r=>{await gate;await r.continue();});
 await page.goto(base,{waitUntil:'domcontentloaded'});
 const inspect=()=>page.evaluate(()=>[...document.querySelectorAll('.site-header,.site-header nav,.site-photo-logo,.site-photo-entries,.site-photo-entries a,.site-photo-tools')].map(e=>{const b=e.getBoundingClientRect(),s=getComputedStyle(e);return {x:b.x,y:b.y,w:b.width,h:b.height,display:s.display,font:s.fontSize,opacity:s.opacity};}));
 const before=await inspect();
 if(viewport.width>760) assert.equal(await page.locator('link[data-site-desk]').getAttribute('as'),'image');
 assert(!(await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundImage)).includes('data:image/webp'),'No low-resolution startup background');
 assert.equal(await page.locator('[data-photo-ui-toggle]').isVisible(),false,'No toggle if JavaScript is unavailable');
 if(await page.evaluate(()=>!!window.__photoStartup.metadata.clipFiles)) {
   await page.waitForFunction(()=>window.__photoStartup.motionPayload);
   await page.evaluate(()=>window.__photoStartup.motionPayload);
   const selected=await page.evaluate(()=>window.__photoStartup.metadata.clipFiles[window.__photoStartup.pose.clip]);
   assert.deepEqual(requests.filter(p=>/fall-classic.*bin/.test(p)),[selected]);
   assert(!requests.some(p=>p.endsWith('/manifest.json')||p.endsWith('/fall-classic.json')));
 }
 assert.deepEqual(await page.evaluate(()=>window.__photoStartup.photos.map(photo=>photo.id)),expectedPhotoIds);
 const photoPreloads=requests.filter(p=>/\/assets\/photos\/[^/]+\.webp$/.test(p));
 assert.equal(photoPreloads.length,1,'Only the opening photo may preload');
 assert.equal(await page.evaluate(()=>window.__photoStartup.claimed),false);
 assert.equal(await page.evaluate(()=>window.__photoStartup.source),await page.evaluate(()=>innerWidth>760&&devicePixelRatio>1.5 ? window.__photoStartup.photos[window.__photoStartup.pose.photo].highSrc ?? window.__photoStartup.photos[window.__photoStartup.pose.photo].src : window.__photoStartup.photos[window.__photoStartup.pose.photo].src));
 assert.equal(await page.locator('.site-reader-tools').isVisible(),false);
 assert.equal(await page.locator('[data-photo-reset]').isDisabled(),true);
 assert.equal(before[2].opacity,'1');
 assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(73, 58, 43)');
 const deskCoverage=await page.evaluate(()=>{
   const style=getComputedStyle(document.body);
   const [width,height]=style.backgroundSize.split(',')[0].trim().split(/\s+/).map(parseFloat);
   const x=parseFloat(style.backgroundPositionX.split(',')[0]);
   return {width,height,x};
 });
 assert(deskCoverage.width>=viewport.width&&deskCoverage.height>=viewport.height,'The world-aligned desk crop must cover the static viewport');
 assert(deskCoverage.x<=.5&&deskCoverage.x+deskCoverage.width>=viewport.width-.5,'The desk crop must leave no horizontal gap');
 await page.locator('[data-photo-entry], [data-site-nav="letters"]').first().focus();
 assert.equal(await page.locator('[data-photo-entry], [data-site-nav="letters"]').first().evaluate(e=>getComputedStyle(e).outlineStyle),'solid');
 await page.screenshot({path:`test-results/startup/critical-${viewport.width}.png`});
 release();await page.waitForFunction(()=>document.querySelector('link[data-site-styles]').media==='all');
 assert.deepEqual(await inspect(),before,'Complete stylesheet must preserve shell geometry');
 await page.locator('[data-photo-entry], [data-site-nav="letters"]').first().click();
 await page.waitForURL('**/site/letters/');
 assert.equal(await page.locator('link[data-site-styles]').getAttribute('media'),'all');
 console.log(`PASS critical CSS, layout continuity and native navigation: ${viewport.width}, DPR ${viewport.dpr}`);
 await page.close();
}
// The manual switch only affects the opening logo and the two reading entrances.
for(const profile of [
 {name:'desktop',viewport:{width:1440,height:960}},
 {name:'phone',viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:3,reducedMotion:'reduce'},
 {name:'landscape',viewport:{width:667,height:375},hasTouch:true,isMobile:true}
]){
 const {name,...options}=profile;
 const page=await browser.newPage(options);
 await page.goto(base,{waitUntil:'domcontentloaded'});
 const toggle=page.locator('[data-photo-ui-toggle]');
 const overlay=page.locator('#site-photo-welcome');
 const entries=overlay.locator('a');
 await toggle.waitFor({state:'visible'});
 await entries.first().waitFor({state:'visible'});
 assert.equal(await entries.count(),2);
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 const buttonBox=await toggle.boundingBox();
 assert(buttonBox&&buttonBox.height>=44&&buttonBox.x>=0&&buttonBox.y>=0);
 for(const selector of ['#site-photo-welcome a','.site-header nav','[data-photo-reset]']){
  for(const element of await page.locator(selector).all()){
   const b=await element.boundingBox();
   assert(b&&!(b.x<buttonBox.x+buttonBox.width&&b.x+b.width>buttonBox.x&&b.y<buttonBox.y+buttonBox.height&&b.y+b.height>buttonBox.y),name+' toggle overlaps '+selector);
  }
 }
 if(name!=='landscape')await page.screenshot({path:'test-results/startup/overlay-'+name+'-visible.png'});
 if(name==='desktop'){
  await toggle.focus();
  await page.keyboard.press('Enter');
  assert.equal(await toggle.evaluate(e=>e.matches(':focus-visible')),true);
 }else await toggle.tap();
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 assert.equal(await overlay.evaluate(e=>e.inert),true);
 await overlay.waitFor({state:'hidden'});
 assert.equal(await page.getByRole('navigation',{name:'书信与日记'}).count(),0);
 assert.equal(await page.locator('.site-header nav').isVisible(),true);
 if(name==='phone')assert.equal(await overlay.evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
 if(name!=='landscape')await page.screenshot({path:'test-results/startup/overlay-'+name+'-hidden.png'});
 if(name==='desktop')await page.keyboard.press('Space'); else await toggle.tap();
 await overlay.waitFor({state:'visible'});
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 assert.equal(await overlay.evaluate(e=>e.inert),false);
 if(name==='desktop'){
  const frames=await overlay.evaluate(async element=>{
   const toggle=document.querySelector('[data-photo-ui-toggle]');
   const sample=async()=>{
    getComputedStyle(element).opacity;
    toggle.click();
    getComputedStyle(element).opacity;
    const animations=element.getAnimations();
    const fade=animations.find(animation=>animation.transitionProperty==='opacity');
    if(!fade)return null;
    const duration=fade.effect.getTiming().duration;
    fade.currentTime=duration/2;
    const style=getComputedStyle(element);
    const frame={duration,opacity:Number(style.opacity),visibility:style.visibility};
    await Promise.all(animations.map(animation=>animation.finished));
    return frame;
   };
   await Promise.all(element.getAnimations().map(animation=>animation.finished));
   return [await sample(),await sample()];
  });
  for(const frame of frames){
   assert(frame&&frame.duration>=400,'The overlay should use a visible fade in both directions: '+JSON.stringify(frames));
   assert(frame.opacity>0&&frame.opacity<1&&frame.visibility==='visible','The overlay must remain visible at intermediate opacity');
  }
 }
 await entries.first().click();
 await page.waitForURL(url=>url.pathname.endsWith('/site/letters/'));
 await toggle.waitFor({state:'hidden'});
 console.log('PASS manual photo overlay switch, controls do not overlap: '+name);
 await page.close();
}
// Loaded entry code must not make native links wait for the scene or full CSS.
const early=await browser.newPage({viewport:{width:390,height:844}});
let releaseStyles;const stylesGate=new Promise(r=>releaseStyles=r);
await early.route('**/*.css',async r=>{await stylesGate;await r.continue();});
await early.goto(base,{waitUntil:'domcontentloaded'});
await early.waitForFunction(()=>!!window.__site);
assert.equal(await early.locator('[data-photo-entry], [data-site-nav="letters"]').first().evaluate(e=>getComputedStyle(e).pointerEvents),'auto');
await early.locator('[data-photo-entry], [data-site-nav="letters"]').first().evaluate(e=>{if(e instanceof HTMLElement)e.click();});
releaseStyles();await early.waitForURL('**/site/letters/');
await early.waitForFunction(()=>window.__site?.inspect().section==='letters'&&window.__site.inspect().ready==='true');
console.log('PASS native navigation while entry script is running and CSS is pending');
await early.close();
// Exercise normal initialization too: the stylesheet gate must release the app.
const live=await browser.newPage({viewport:{width:390,height:844}});
const liveRequests=[];live.on('request',r=>liveRequests.push(new URL(r.url()).pathname));
const errors=[];live.on('pageerror',e=>errors.push(e.message));
await live.addInitScript(()=>{
  const requests=[];window.__motionRequestLog=requests;const original=window.fetch;
  window.fetch=(...args)=>{const url=String(args[0]);if(/fall-classic.*bin/.test(url))requests.push(url);return original(...args);};
  window.addEventListener('site-photo-started',()=>{window.__firstMotionRequests=[...requests];},{once:true});
});
await live.goto(base);
await live.waitForFunction(()=>window.__site?.inspect().ready==='true');
await live.waitForFunction(()=>!document.querySelector('[data-photo-reset]').disabled);
assert.equal(await live.evaluate(()=>window.__photoStartup.claimed),true);
const liveToggle=live.locator('[data-photo-ui-toggle]');
await liveToggle.click();
const atHide=await live.evaluate(()=>window.__site.inspect().scene.renders);
await live.waitForFunction(atHide=>window.__site.inspect().scene?.prints>0&&window.__site.inspect().scene.renders>atHide,atHide);
assert.equal(await liveToggle.getAttribute('aria-expanded'),'false','Photo activity must not restore the overlay');
await liveToggle.click();
assert.equal(await live.evaluate(()=>window.__site.inspect().scene.photoPoses[0].photo),await live.evaluate(()=>window.__photoStartup.pose.photo));
assert.equal(await live.evaluate(()=>window.__site.inspect().scene.photoPoses[0].clip),await live.evaluate(()=>window.__photoStartup.pose.clip));
assert.equal(await live.evaluate(()=>window.__site.inspect().scene.photoPoses[0].turn),await live.evaluate(()=>window.__photoStartup.pose.turn));
const firstWave=await live.evaluate(()=>window.__firstMotionRequests);
const selectedClip=await live.evaluate(()=>window.__photoStartup.metadata.clipFiles[window.__photoStartup.pose.clip]);
if(firstWave)assert.deepEqual(firstWave,[selectedClip]);
else assert.equal(await live.evaluate(()=>window.__motionRequestLog[0]),selectedClip);
const firstSource=await live.evaluate(()=>new URL(window.__photoStartup.source,location.href).pathname);
assert.equal(liveRequests.filter(p=>p===firstSource).length,1,'First image preload must be reused');
assert(!liveRequests.some(p=>p.endsWith('/fall-classic.bin.gz')||p.endsWith('/manifest.json')||p.endsWith('/fall-classic.json')));
await live.locator('[data-photo-reset]').click();
await live.waitForFunction(()=>!document.querySelector('[data-photo-reset]').disabled);
await live.locator('[data-photo-entry], [data-site-nav="letters"]').first().click();
await live.waitForFunction(()=>window.__site?.inspect().section==='letters'&&window.__site.inspect().ready==='true').catch(async e=>{console.log(JSON.stringify({errors,state:await live.evaluate(()=>window.__site.inspect()),status:await live.locator('.site-status').textContent()}));throw e;});
await live.waitForTimeout(500);
const renders=await live.evaluate(()=>window.__site.inspect().scene.renders);
await live.waitForTimeout(300);
assert.equal(await live.evaluate(()=>window.__site.inspect().scene.renders),renders,'Home animation must stop rendering in reading');
await live.locator('[data-site-nav="photos"]').click();
await live.waitForFunction(()=>window.__site.inspect().section==='photos'&&window.__site.inspect().ready==='true');
await live.waitForFunction(()=>window.__site.inspect().scene.prints>0);
assert.deepEqual(errors,[]);
console.log('PASS normal initialization, reset and reading navigation');
await live.close();
// Keep asynchronous shader polling pending while navigation/reset invalidate
// the opening. Stale preparation must never attach a print or restart a fall.
for(const action of ['navigate','reset']){
 const pending=await browser.newPage({viewport:{width:390,height:844}});
 await pending.addInitScript(()=>{
   window.__releasePhotoPrograms=false;
   const get=WebGL2RenderingContext.prototype.getProgramParameter;
   WebGL2RenderingContext.prototype.getProgramParameter=function(program,parameter){
     if(parameter===0x91B1&&!window.__releasePhotoPrograms)return false;
     return get.call(this,program,parameter);
   };
 });
 await pending.goto(base);
 await pending.waitForFunction(()=>performance.getEntriesByName('photo:programs-start').length>0);
 assert.equal(await pending.evaluate(()=>performance.getEntriesByName('photo:print-ready').length),0);
 const session=await pending.evaluate(()=>window.__site.inspect().scene.photoSession);
 if(action==='navigate'){
   await pending.locator('[data-photo-entry]').first().click();
   await pending.waitForFunction(()=>window.__site.inspect().section==='letters'&&window.__site.inspect().ready==='true');
 }else{
   await pending.locator('[data-photo-reset]').click();
   await pending.waitForFunction(session=>window.__site.inspect().scene.photoSession!==session,session);
 }
 await pending.evaluate(()=>window.__releasePhotoPrograms=true);
 await pending.waitForFunction(()=>performance.getEntriesByName('photo:programs-ready').length>0);
 if(action==='navigate'){
   assert.equal(await pending.evaluate(()=>window.__site.inspect().scene.prints),0);
   assert.equal(await pending.locator('#site-canvas').evaluate(e=>e.hidden),true);
   await pending.locator('[data-site-nav="photos"]').click();
 }
 await pending.waitForFunction(()=>window.__site.inspect().scene.prints===1);
 assert.equal(await pending.evaluate(()=>performance.getEntriesByName('photo:print-ready').length),1);
 console.log(`PASS ${action} during asynchronous opening shader preparation`);
 await pending.close();
}
const direct=await browser.newPage({viewport:{width:390,height:844}});const backRequests=[];
direct.on('request',r=>backRequests.push(new URL(r.url()).pathname));
await direct.goto(base+'site/letters/');await direct.waitForFunction(()=>window.__site?.inspect().ready==='true');
await direct.locator('[data-site-nav="photos"]').click();
await direct.waitForFunction(()=>window.__site?.inspect().scene?.prints>0);
assert(!backRequests.some(p=>p.endsWith('/fall-classic.bin.gz')),'Direct reading-to-home must also load one clip');
assert(backRequests.some(p=>/fall-classic-\d+\.bin\.gz$/.test(p)));
console.log('PASS direct reading-to-home uses motion chunks');await direct.close();
// The photo entrance remains visible even when the browser requests reduced motion.
const reduced=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
await reduced.goto(base);
await reduced.waitForFunction(()=>window.__site?.inspect().scene?.photoPoses.some(p=>p.progress<1));
const first=await reduced.evaluate(()=>window.__site.inspect().scene.photoPoses[0]);
await reduced.waitForFunction(()=>window.__site.inspect().scene.photoPoses[0]?.progress===1);
const landed=await reduced.evaluate(()=>window.__site.inspect().scene.photoPoses[0]);
assert.notEqual(first.z,landed.z,'Reduced-motion photos must change height while falling');
console.log('PASS reduced-motion 3D photos fall');await reduced.close();
// Simulate a browser without WebGL and inspect the actual fallback animation.
const fallback=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
await fallback.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return /^webgl/.test(type)?null:get.call(this,type,...args);};});
await fallback.goto(base);
await fallback.waitForFunction(()=>document.querySelector('.site-photo-fallback img')?.getAnimations().length>0);
const animation=await fallback.locator('.site-photo-fallback img').first().evaluate(e=>{const a=e.getAnimations()[0];return {duration:a.effect.getTiming().duration,frames:a.effect.getKeyframes()};});
assert.equal(animation.duration,900);
assert.match(animation.frames[0].transform,/translateY\(-90px\)/);
assert.match(animation.frames[1].transform,/translateY\(0/);
console.log('PASS reduced-motion WebGL fallback photos fall');await fallback.close();
}finally{await browser.close();await new Promise(r=>server.close(r));}
