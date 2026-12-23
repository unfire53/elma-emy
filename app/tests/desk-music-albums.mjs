import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base='http://127.0.0.1:4402/elma-emy/site/';
const b=await chromium.launch({headless:true,channel:'msedge'});
try{
 const p=await b.newPage({viewport:{width:1600,height:920},reducedMotion:'reduce'});
 p.setDefaultTimeout(12000);
 const snd=[],errors=[];
 p.on('request',r=>{if(r.url().includes('/__desk_music/'))snd.push(r.url());});
 p.on('pageerror',e=>errors.push(e.message));
 const ready=section=>p.waitForFunction(s=>document.body.dataset.siteSection===s&&document.documentElement.dataset.siteReady==='true',section);
 const nav=async section=>{await p.locator('[data-site-nav="'+section+'"]').click();await ready(section);};
 const control=p.locator('[data-desk-play]');
 const audio=p.locator('audio');
 await p.goto(base+'elma/'); await ready('elma');
 assert.deepEqual(snd,[]);
 const pools=await p.locator('[data-desk-music]').evaluate(x=>JSON.parse(x.dataset.deskMusic));
 assert.equal(pools.elma.length,14); assert.equal(pools.letters.length,14);
 await control.click(); await p.waitForFunction(()=>document.querySelector('audio').currentTime>.05);
 const first=await audio.evaluate(x=>x.src);
 assert(first.includes('/__desk_music/elma/'));
 await p.evaluate(()=>window.audioObject=document.querySelector('audio'));
 await nav('letters');
 assert(await audio.evaluate(x=>x===window.audioObject && !x.paused));
 assert.equal(await audio.evaluate(x=>x.src),first);
 assert.equal(await p.locator('[data-desk-music] button').count(),1);
 await audio.evaluate(x=>{x.currentTime=x.duration-.02;});
 await p.waitForFunction(()=>{const a=document.querySelector('audio');return a.src.includes('/__desk_music/letters/')&&a.currentTime>.05&&!a.paused});
 const letterTrack=await audio.evaluate(x=>x.src);
 await nav('elma');
 assert.equal(await audio.evaluate(x=>x.src),letterTrack);
 await audio.evaluate(x=>{x.currentTime=x.duration-.02;});
 await p.waitForFunction(()=>{const a=document.querySelector('audio');return a.src.includes('/__desk_music/elma/')&&a.currentTime>.05&&!a.paused});
 for(const url of ['/__desk_music/01-natsukusa/01.mp3','/__desk_music/02-makeinu/01.mp3']){
  assert.equal((await p.request.get(new URL(url,base).href)).status(),404);
 }
 assert.deepEqual(errors,[]);
 console.log('Real Elma and Letters audio on the same player: automatic advance uses the active album; no archived EP exposure.');
 await p.close();

 const q=await b.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'}); q.setDefaultTimeout(10000);
 const testPool={letters:['/__fixture/l1.wav','/__fixture/l2.wav'],elma:['/__fixture/e1.wav','/__fixture/e2.wav']};
 await q.route('**/elma-emy/site/**',async route=>{
   if(route.request().resourceType()!=='document')return route.continue();
   const res=await route.fetch();
   const text=(await res.text()).replace(/data-desk-music="[^"]*"/,'data-desk-music="'+JSON.stringify(testPool).replaceAll('"','&quot;')+'"');
   await route.fulfill({response:res,body:text});
 });
 const size=16000*20*2;const wave=Buffer.alloc(44+size);
 wave.write('RIFF',0);wave.writeUInt32LE(36+size,4);wave.write('WAVEfmt ',8);wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);wave.writeUInt32LE(16000,24);wave.writeUInt32LE(32000,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(size,40);
 await q.route('**/__fixture/*.wav',r=>r.fulfill({status:200,contentType:'audio/wav',body:wave}));
 await q.goto(base+'letters/');
 await q.locator('[data-desk-play]').click();
 const source=()=>q.locator('audio').evaluate(a=>a.src);
 await q.waitForFunction(()=>{const a=document.querySelector('audio');return a.currentTime>.05&&!a.paused});
 const letter=await source();assert(letter.includes('/l'));
 await q.locator('[data-site-nav=elma]').click();
 await q.waitForFunction(()=>document.body.dataset.siteSection==='elma'&&document.documentElement.dataset.siteReady==='true');
 assert.equal(await source(),letter);
 await q.locator('audio').evaluate(a=>a.dispatchEvent(new Event('ended')));
 await q.waitForFunction(()=>{const a=document.querySelector('audio');return a.src.includes('/__fixture/e')&&a.currentTime>.05});
 await q.locator('[data-site-nav=photos]').click();
 await q.waitForFunction(()=>document.body.dataset.siteSection==='photos'&&document.documentElement.dataset.siteReady==='true');
 const mixed=[];
 for(let i=0;i<4;i++){
   const old=await source();
   await q.locator('audio').evaluate(a=>a.dispatchEvent(new Event('ended')));
   await q.waitForFunction(old=>{const a=document.querySelector('audio');return a.src!==old&&a.currentTime>.02},old);
   mixed.push(await source());
 }
 assert.equal(new Set(mixed).size,4);
 console.log('Fixture: Letters and Elma use their own songs, photo section uses both, switch keeps the already-playing track.');
}finally{await b.close();}

