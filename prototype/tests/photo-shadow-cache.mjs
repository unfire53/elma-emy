import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const out='test-results/photo-shadow-cache'; await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[],report=[];
const state=page=>page.evaluate(()=>window.__site.inspect().scene);
async function repaint(page) {
  for(let i=0;i<8;i++) {await page.evaluate(()=>dispatchEvent(new Event('scroll')));await page.clock.runFor(34);await page.waitForTimeout(25);}
}
try {
  for(const profile of [
    {name:'desktop',width:1280,height:850,dpr:1},
    {name:'retina',width:1280,height:850,dpr:2},
    {name:'mobile',width:390,height:844,dpr:3},
    {name:'dom',width:1280,height:850,dpr:1,dom:true},
  ]) {
    const page=await browser.newPage({viewport:{width:profile.width,height:profile.height},deviceScaleFactor:profile.dpr,reducedMotion:'reduce'});
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.clock.install();await page.addInitScript(()=>{Math.random=()=>.4;});
    await page.route('**/src/scripts/site-scene.ts*',async route=>{
      const response=await route.fetch();const source=await response.text();
      // Stress real overlapping sheets, independent of the normal spread layout.
      const body=source.replace(/points\[print\.pose\.slot\s*%\s*points\.length\]/g,'points[0]');
      assert.notEqual(body,source);await route.fulfill({response,body});
    });
    await page.goto(`${process.env.SITE_URL||'http://127.0.0.1:4321'}/site/${profile.dom?'?render=dom':''}`);
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(()=>window.__site?.inspect().scene?.photoSession&&!document.body.hasAttribute('data-site-transitioning'));
    await page.clock.pauseAt(await page.evaluate(()=>Date.now()+100));
    await page.locator('[data-photo-reset]').click();
    const initialUpdates=(await state(page)).photoShadowUpdates;
    for(let count=1;count<=13;count++) {
      await page.clock.fastForward((await state(page)).nextDropDelay+10);
      await page.waitForFunction(n=>window.__site.inspect().scene.sequence===n,count);
      await page.clock.fastForward(1800);await page.waitForTimeout(100);
      await page.waitForFunction(()=>window.__site.inspect().scene.photoPoses.every(p=>p.progress===1));
      const before=await state(page);
      assert.equal(before.photoShadows,'projected','Normal URL uses projected shadows');
      if(count===1) {
        assert.ok(before.photoShadowUpdates>=initialUpdates,'Airborne sheets may render a soft shadow before settling');
        assert.equal(before.photoShadowReceivers,0);
        await page.screenshot({path:`${out}/${profile.name}-single.png`});
      }
      if(count===2 || count===13) {
        assert.ok(before.photoShadowCasters>0&&before.photoShadowReceivers>0,'Overlapping sheets retain live occlusion');
        assert.ok(before.photoShadowUpdates>initialUpdates);
        await repaint(page);
        const after=await state(page);
        assert.ok(after.renders>before.renders,'Exercise actual scene redraws');
        assert.equal(after.photoShadowUpdates,before.photoShadowUpdates,'Static scene redraws reuse the shadow map');
        if(count===13) {
          assert.equal(after.fadingPhotos,0);assert.equal(after.prints,profile.width<=760?8:12);
          assert.ok(after.geometries<25&&after.textures<26,'Retired resources remain bounded');
          await page.screenshot({path:`${out}/${profile.name}-stack.png`});
          const updates=after.photoShadowUpdates;
          await page.setViewportSize({width:profile.width+20,height:profile.height});await repaint(page);
          assert.ok((await state(page)).photoShadowUpdates>updates,'Resizing invalidates overlapping shadows');
          report.push({profile:profile.name,isolatedUpdates:0,cachedRedraws:after.renders-before.renders,updates:after.photoShadowUpdates});
        }
      }
    }
    await page.close();console.log(`Shadow cache: ${profile.name}`);
  }
  assert.deepEqual(errors,[],'No browser/shader errors');
} finally {await writeFile(`${out}/report.json`,JSON.stringify({errors,report},null,2));await browser.close();}
