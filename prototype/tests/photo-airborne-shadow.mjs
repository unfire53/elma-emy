import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir,writeFile } from 'node:fs/promises';

const phase=process.env.SHADOW_PHASE||'after';
const out=`test-results/photo-airborne-shadow/${phase}`;await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[],frames=[];
try {
  for(const width of [1280,390]) for(const mode of ['pcss','projected']) {
    const page=await browser.newPage({viewport:{width,height:850},deviceScaleFactor:1});
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.clock.install();await page.addInitScript(()=>{Math.random=()=>.4;});
    await page.goto(`${process.env.SITE_URL||'http://127.0.0.1:4321'}/site/?photoShadows=${mode}`);
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(()=>window.__site?.inspect().scene?.photoSession&&!document.body.hasAttribute('data-site-transitioning'));
    await page.clock.pauseAt(await page.evaluate(()=>Date.now()+100));
    await page.addStyleTag({content:'.site-photo-welcome{visibility:hidden!important}'});
    await page.locator('[data-photo-reset]').click();
    await page.clock.fastForward(10);await page.waitForFunction(()=>window.__site.inspect().scene.sequence===1);
    let elapsed=0;
    for(const time of [2800,3200,3600,4000,4300,4600]) {
      await page.clock.fastForward(time-elapsed);elapsed=time;await page.waitForTimeout(80);
      const scene=await page.evaluate(()=>window.__site.inspect().scene);
      assert.equal(scene.sequence,1);
      if(mode==='projected' && scene.photoPoses[0].progress<1)
        assert.equal(scene.photoShadowBlends[0],0,'Never switch before the complete fall and bounce finish');
      await page.screenshot({path:`${out}/${width}-${mode}-${time}.png`});
      frames.push({width,mode,time,updates:scene.photoShadowUpdates,pose:scene.photoPoses[0]});
    }
    const pairs=frames.filter(f=>f.width===width&&f.mode===mode);
    if(phase==='after'&&mode==='projected') {
      assert.ok(pairs.at(-1).updates>0,'Airborne sheet renders its directional soft shadow');
      await page.clock.runFor(500);await page.waitForTimeout(100);
      await page.clock.runFor(500);await page.waitForTimeout(100);
      const settled=await page.evaluate(()=>window.__site.inspect().scene);
      assert.equal(settled.photoPoses[0].progress,1);
      assert.equal(settled.photoShadowBlends[0],1,'Settled sheet completes its delayed transition');
      const updates=settled.photoShadowUpdates;
      for(let i=0;i<8;i++){await page.evaluate(()=>dispatchEvent(new Event('scroll')));await page.clock.runFor(34);await page.waitForTimeout(25);}
      assert.equal((await page.evaluate(()=>window.__site.inspect().scene)).photoShadowUpdates,updates,'Settled sheet reuses shadows');
    }
    await page.close();console.log(`${phase}: ${width}px ${mode}`);
  }
  for(const width of [1280,390])for(const time of [2800,3200,3600,4000,4300,4600]) {
    const pair=frames.filter(f=>f.width===width&&f.time===time);
    assert.deepEqual(pair[0].pose,pair[1].pose,'Compare the exact same airborne/settled pose');
  }
  assert.deepEqual(errors,[]);
} finally {await writeFile(`${out}/report.json`,JSON.stringify({errors,frames},null,2));await browser.close();}
