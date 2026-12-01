import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const base=process.env.SITE_URL||'http://127.0.0.1:4321';
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[];
await mkdir('test-results/photo-lifecycle',{recursive:true});
const inspect=page=>page.evaluate(()=>window.__site.inspect().scene);
try {
 const page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});
 page.on('pageerror',error=>errors.push(error.message));
 await page.clock.install();
 await page.goto(base+'/site/');
 await page.waitForFunction(()=>window.__site?.inspect().scene?.photoSession);
 // Keep real GPU/texture latency out of the 200ms reduced-motion fade checks.
 await page.clock.pauseAt(await page.evaluate(()=>Date.now()+100));
 let before=await inspect(page);
 assert.equal(new Set(before.photoOrder).size,21);
 await page.locator('[data-photo-reset]').click();
 await page.waitForFunction(session=>window.__site.inspect().scene.photoSession!==session,before.photoSession);
 let after=await inspect(page);assert.notDeepEqual(after.photoOrder,before.photoOrder);assert.equal(after.prints,0);
 console.log('Reset starts a fresh shuffled photo session.');
 const poses=[];
 for(let count=1;count<=17;count++) {
  const previous=await inspect(page);
  await page.clock.fastForward(previous.nextDropDelay+10);
  await page.waitForFunction(expected=>window.__site.inspect().scene.sequence===expected,count);
  const state=await inspect(page);poses.push(state.photoPoses.at(-1));
  if(count===17) {
   assert.equal(state.prints,17);assert.equal(state.fadingPhotos,1);
   await page.clock.fastForward(100);
   await page.waitForTimeout(50);
   const halfway=await inspect(page);assert.ok(halfway.photoPoses[0].opacity>0&&halfway.photoPoses[0].opacity<1);
   await page.clock.fastForward(200);
   await page.waitForTimeout(50);
   const end=await inspect(page);assert.equal(end.prints,16);assert.equal(end.fadingPhotos,0);
   assert.ok(end.geometries<25);assert.ok(end.textures<26);
  }
 }
 assert.equal(new Set(poses.map(p=>p.photo)).size,17);
 assert.equal(new Set(poses.slice(0,16).map(p=>p.slot)).size,16);
 assert.equal(new Set(poses.slice(0,8).map(p=>p.clip)).size,8);
 console.log('17 drops cover unique photos, independent clip/landing cycles, cap fade and bounded GPU resources.');
 before=await inspect(page);
 await page.evaluate(()=>window.__site.navigate('/site/letters/'));
 await page.evaluate(()=>window.__site.navigate('/site/'));
 await page.waitForFunction(session=>window.__site.inspect().scene.photoSession!==session,before.photoSession);
 after=await inspect(page);assert.notDeepEqual(after.photoOrder,before.photoOrder);
 console.log('Returning to photos starts another shuffle.');
 before=after;await page.reload();
 await page.waitForFunction(()=>window.__site?.inspect().scene?.photoSession);
 after=await inspect(page);assert.notEqual(after.photoSession,before.photoSession);assert.notDeepEqual(after.photoOrder,before.photoOrder);
 console.log('Reload starts a fresh shuffle rather than restoring the old snapshot.');
 await page.close();

 // Normal motion must keep the retiring image for the full 1.5 seconds.
 // Install before navigation so the first scheduled drop also uses this clock.
 const normal=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'no-preference'});
 normal.on('pageerror',error=>errors.push(error.message));
 await normal.clock.install();
 await normal.goto(base+'/site/');
 await normal.waitForFunction(()=>window.__site?.inspect().scene?.photoSession&&!document.body.hasAttribute('data-site-routing')&&!document.body.hasAttribute('data-site-transitioning'));
 await normal.clock.pauseAt(await normal.evaluate(()=>Date.now()+100));
 const initial=await inspect(normal);
 await normal.locator('[data-photo-reset]').click();
 await normal.waitForFunction(session=>window.__site.inspect().scene.photoSession!==session,initial.photoSession);
 for(let count=1;count<=36;count++) {
  const previous=await inspect(normal);
  await normal.clock.fastForward(previous.nextDropDelay+10);
  for(let attempt=0;attempt<100;attempt++){
   if((await inspect(normal))?.sequence===count)break;
   await normal.waitForTimeout(20);
  }
  assert.equal((await inspect(normal))?.sequence,count);
  if(count>=17) {
   const began=await inspect(normal);assert.equal(began.prints,17);assert.equal(began.fadingPhotos,1);
   await normal.clock.fastForward(750);await normal.waitForTimeout(30);
   const halfway=await inspect(normal);
   assert.equal(halfway.prints,17,'retiring print survives the middle of a normal 1.5-second fade');
   assert.ok(halfway.photoPoses[0].opacity>0&&halfway.photoPoses[0].opacity<.75);
   await normal.clock.fastForward(850);await normal.waitForTimeout(30);
    await normal.waitForFunction(()=>{const s=window.__site.inspect().scene;return s.fadingPhotos===0&&s.textures<26;});
   const end=await inspect(normal);
   assert.equal(end.prints,16);assert.equal(end.fadingPhotos,0);
   assert.ok(end.geometries<25);assert.ok(end.textures<26);
   for(const [rank,pose]of end.photoPoses.entries()) {
    if(pose.progress===1)assert.ok(pose.z>=.00005-1e-8&&pose.z<=.00005+rank*.0014+1e-8,`local photo support stays within physical stack bounds at rank ${rank}`);
   }
  }
 }
 await normal.screenshot({path:'test-results/photo-lifecycle/normal-motion.png'});
 console.log('Normal motion: 36 drops preserve the 1.5s fade, release retired GPU resources and keep stack heights bounded.');
 assert.deepEqual(errors,[]);
 await mkdir('test-results/photo-lifecycle',{recursive:true});
 await normal.screenshot({path:'test-results/photo-lifecycle/reset.png'});
} finally {await browser.close();}

