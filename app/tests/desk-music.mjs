import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base=(process.env.SITE_URL || 'http://127.0.0.1:4397/elma-emy').replace(/\/$/,'');
const fake=['a','b','c'].map(x=>'/elma-emy/test-sound-'+x+'.wav');

function tone(freq){
 const rate=16000, samples=rate*12, b=Buffer.alloc(44+samples*2);
 b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
 b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
 b.write('data',36);b.writeUInt32LE(samples*2,40);
 for(let i=0;i<samples;i++) b.writeInt16LE(Math.round(230*Math.sin(i*freq*2*Math.PI/rate)),44+i*2);
 return b;
}
async function fixture(page){
 const urls=JSON.stringify(fake).replaceAll('"','&quot;');
 await page.route('**/site/**',async route=>{
   if(route.request().resourceType()!=='document') return route.continue();
   const response=await route.fetch();
   const html=(await response.text()).replace('data-desk-music="[]"','data-desk-music="'+urls+'"');
   await route.fulfill({response,body:html});
 });
 await page.route('**/test-sound-*.wav',async route=>{
   const i=fake.findIndex(x=>route.request().url().endsWith(x));
   await route.fulfill({status:200,contentType:'audio/wav',body:tone(233+i*37)});
 });
}
const browser=await chromium.launch({headless:true,channel:'msedge'});
try{
 const c=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 const p=await c.newPage(); p.setDefaultTimeout(15000);
 const requests=[],errors=[];
 p.on('request',r=>{if(r.url().includes('test-sound-'))requests.push(r.url());});
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'/site/letters/');
 assert.equal(await p.locator('[data-desk-music]').isVisible(),false);
 assert.deepEqual(requests,[]);
 await fixture(p);
 await p.reload();
 await p.locator('[data-desk-play]').waitFor({state:'visible'});
 assert.deepEqual(requests,[]);
 const playing=()=>p.waitForFunction(()=> {
   const a=document.querySelector('[data-desk-music] audio');
   return a && !a.paused && a.currentTime>0.04;
 });
 await p.locator('[data-desk-play]').click(); await playing();
 const first=await p.locator('audio').evaluate(a=>a.src);
 await p.evaluate(()=> window.testAudio=document.querySelector('audio'));
 assert.equal(await p.locator('[data-desk-music] button').count(),1);
 assert(!await p.locator('audio').evaluate(a=>a.muted));
 for(const section of ['elma','photos','letters']){
   const time=await p.locator('audio').evaluate(a=>a.currentTime);
   await p.locator('[data-site-nav="'+section+'"]').click();
   await p.waitForFunction(s=>document.body.dataset.siteSection===s,section);
   const state=await p.locator('audio').evaluate(a=>({same:a===window.testAudio,src:a.src,t:a.currentTime,paused:a.paused}));
   assert.equal(state.same,true);assert.equal(state.src,first);
   assert(!state.paused && state.t>=time);
 }
 await p.locator('[data-desk-play]').click();
 assert(await p.locator('audio').evaluate(a=>a.paused));
 await p.locator('[data-desk-play]').click();await playing();
 assert.equal(await p.locator('audio').evaluate(a=>a.src),first);
 const seq=[first];
 for(let i=0;i<3;i++){
   const old=seq.at(-1);
   await p.locator('audio').evaluate(a=> { a.currentTime=a.duration-.02; });
   await p.waitForFunction(old=>document.querySelector('audio').src!==old,old);
   await playing();
   seq.push(await p.locator('audio').evaluate(a=>a.src));
 }
 assert.equal(new Set(seq.slice(0,3)).size,3);
 assert.notEqual(seq[3],seq[2]);
 const num=requests.length; await p.reload();
 assert.equal(requests.length,num);
 assert(await p.locator('audio').evaluate(a=>a.paused && !a.muted));
 assert.deepEqual(errors,[]);
 await c.close();
 const m=await browser.newContext({viewport:{width:320,height:730},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const phone=await m.newPage();
 await fixture(phone);
 await phone.goto(base+'/site/letters/');
 await phone.locator('[data-desk-play]').waitFor({state:'visible'});
 const rect=await phone.locator('[data-desk-play]').boundingBox();
 assert(rect.x+rect.width<=320 && rect.x>=0);
 assert.equal(await phone.locator('[data-desk-music] button').count(),1);
 assert(await phone.locator('audio').evaluate(a=>!a.muted && a.paused));
 assert.equal(await phone.locator('audio').getAttribute('src'), null);
 const boxes=await phone.locator('.site-header nav, .site-header-right').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return [r.left,r.right]}));
 assert(boxes[0][1]<=boxes[1][0] && boxes[1][1]<=320, JSON.stringify(boxes));
 await m.close();
 console.log('No audio at startup; pause/resume; persistent audio and clock across letter / Elma / photos; randomized nonrepeating cycles; 320px controls fit.');
} finally {await browser.close();}

