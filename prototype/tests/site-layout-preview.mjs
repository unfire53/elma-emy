import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';

const base=process.env.SITE_URL||'http://127.0.0.1:4321';
const output=resolve(process.env.SITE_OUTPUT||'test-results/site-height-fit-layout');await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[],results=[],requests=[];
try{
 for(const [width,height]of [[1024,768],[1366,768],[1440,960],[1920,1080]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',r=>requests.push(r.url()));
  for(const mode of ['native','dom'])for(const section of ['photos','letters','elma']){
   if(mode==='dom'&&section==='photos')continue;
   await page.goto(base+`/site/${section==='photos'?'':section+'/'}${mode==='dom'?'?render=dom':''}`);
   await page.waitForFunction(section=>window.__site?.inspect().ready==='true'&&window.__site.inspect().scene?.section===section,section);
   await page.waitForTimeout(150);
   const state=await page.evaluate(()=>window.__site.inspect());
   assert.equal(state.scene.propsVisible,false);
   assert.equal(state.scene.deskExposureEV,0);
   assert.equal(state.scene.paperExposureEV,0);
   assert.equal(state.scene.photoExposureEV,0);
   if(section!=='photos'){
    assert.equal(state.scene.nativeText,mode==='native');
    const outerHeight=section==='letters'?.294:.276,outerWidth=section==='letters'?.21:.444;
    const projectedHeight=outerHeight/state.scene.contentHeight*height;
    const projectedWidth=outerWidth/state.scene.contentHeight*height;
    assert.ok(projectedHeight<=height-160+1&&projectedWidth<=width-112+1,'Complete paper fits around navigation');
    assert.ok(Math.abs(projectedHeight-(height-160))<1||Math.abs(projectedWidth-(width-112))<1,'Paper fills the available height or width');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight),height);
    const selector=section==='letters'?'#site-letter':'#site-diary-0';
    const rect=await page.locator(selector).boundingBox();
    assert.ok(rect.y>=79&&rect.y+rect.height<=height-79,'Paper stays clear of top and bottom navigation');
    assert.ok(Math.abs(rect.width/rect.height-(section==='letters'?800/1120:800/1000))<.01,'Paper proportions are preserved');
    await page.screenshot({path:resolve(output,`${section}-${mode}-${width}.png`)});
    await page.locator('[data-view]').click();await page.waitForTimeout(150);
    const close=await page.evaluate(()=>window.__site.inspect());
    assert.equal(close.reader.view,'reading');
    assert.ok(close.scene.contentHeight<state.scene.contentHeight,'Clicking enlarges the paper');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight),'Close view can scroll');
    results.push({width,height,section,mode,projectedHeight,projectedWidth,rect});
   }else{
    await page.screenshot({path:resolve(output,`photos-${width}.png`)});
    results.push({width,height,section,mode});
   }
  }
  await page.close();
 }
 assert.ok(!requests.some(url=>url.includes('/assets/site/props.webp')),'No section loads cup or flower');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({layouts:results.length,errors}));
}finally{await writeFile(resolve(output,'report.json'),JSON.stringify({base,results,errors},null,2));await browser.close();}
