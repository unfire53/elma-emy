import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
const out='test-results/photo-shadow-stripes';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[];
try {
 for(const profile of [{name:'mobile',width:390,height:844,dpr:3},{name:'desktop',width:1280,height:850,dpr:1}]) {
  for(const mode of ['normal','unshadowed']) {
   const page=await browser.newPage({viewport:{width:profile.width,height:profile.height},deviceScaleFactor:profile.dpr,reducedMotion:'reduce'});
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
   await page.addInitScript(()=>Math.random=()=>.4);
   if(mode==='unshadowed')await page.route('**/src/scripts/site-scene.ts*',async route=>{
    const response=await route.fetch();let body=await response.text();
    assert.ok(body.includes('a.castShadow = a.receiveShadow = true'));
    body=body.replace('a.castShadow = a.receiveShadow = true','a.castShadow = true; a.receiveShadow = false').replace('b.receiveShadow = warmSun','b.receiveShadow = false');
    await route.fulfill({response,body});
   });
   await page.goto((process.env.SITE_URL||'http://127.0.0.1:4321')+'/site/');
   await page.waitForFunction(()=>{const s=window.__site?.inspect().scene;return s?.photoPoses[0]?.progress===1&&!s.cameraMoving;});
   await page.screenshot({path:`${out}/${profile.name}-${mode}.png`});await page.close();
  }
 }
 // Interior of the isolated mobile print: it should match the unshadowed
 // reference, while the normal material continues receiving other cards' shadows.
 const region={left:90,top:1350,width:300,height:150};
 const read=path=>sharp(path).extract(region).removeAlpha().raw().toBuffer();
 const a=await read(`${out}/mobile-normal.png`),b=await read(`${out}/mobile-unshadowed.png`);
 let difference=0;for(let i=0;i<a.length;i++)difference+=Math.abs(a[i]-b[i]);difference/=a.length;
 console.log(`Mobile isolated-print shadow error: ${difference.toFixed(3)} / 255`);
 assert.ok(difference<3,'self-shadow stripes must not darken the photo interior');
 assert.deepEqual(errors,[],'no browser or shader errors');
} finally {await browser.close();}
