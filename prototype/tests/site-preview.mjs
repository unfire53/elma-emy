import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const out=resolve('test-results/site');await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const snapshots=[];
try{
  await page.goto('http://127.0.0.1:4321/site/');
  await page.waitForFunction(()=>window.__site?.inspect().ready==='true'&&document.documentElement.dataset.siteSceneReady==='true');
  await page.waitForTimeout(8500);await page.screenshot({path:resolve(out,'photos.png')});snapshots.push(await page.evaluate(()=>window.__site.inspect()));
  for(const section of ['letters','elma','photos']){
    await page.locator(`[data-site-nav="${section}"]`).click();
    await page.waitForFunction(section=>window.__site?.inspect().section===section&&window.__site.inspect().scene?.section===section&&document.querySelector('.site-status').hidden,section);
    await page.waitForTimeout(500);await page.screenshot({path:resolve(out,section+'-switched.png')});snapshots.push(await page.evaluate(()=>window.__site.inspect()));
  }
  await page.goto('http://127.0.0.1:4321/site/letters/?entry=06-26');
  await page.waitForFunction(()=>window.__site?.inspect().reader?.entry==='06-26'&&document.querySelector('.site-status').hidden);
  await page.locator('[data-view]').click();await page.waitForTimeout(600);await page.screenshot({path:resolve(out,'letter-close.png')});
  snapshots.push(await page.evaluate(()=>window.__site.inspect()));
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(1000);await page.screenshot({path:resolve(out,'phone.png')});snapshots.push(await page.evaluate(()=>window.__site.inspect()));
  assert.deepEqual(errors,[],'preview must not contain runtime errors');
  console.log(JSON.stringify({errors,snapshots},null,2));
}finally{await writeFile(resolve(out,'preview.json'),JSON.stringify({errors,snapshots},null,2));await browser.close();}
