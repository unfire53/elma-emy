import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import ts from 'typescript';
import worker from './index.mjs';
import {fakeR2,silentMp3} from './fixtures.mjs';
import {deskMusicWorkerTracks} from '../src/scripts/site-desk-music-config.ts';

// This entire browser test is offline: every network request is intercepted.
// The MP3 is generated silence, not a local or remote album track.
const site='https://unfire53.github.io', music='https://audio.fixture.test';
const pools=deskMusicWorkerTracks(music);
const js=ts.transpileModule((await readFile(new URL('../src/scripts/site-desk-music.ts',import.meta.url),'utf8')).replace(
  "import { t } from './site-i18n';", 'const t = value => value;'
),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText+'\nmountDeskMusic();';
const data=fakeR2(silentMp3(360));
const env={AUDIO_BUCKET:data.bucket,AUDIO_PUBLIC_ENABLED:'true',AUDIO_ALLOWED_ORIGINS:site,AUDIO_RATE_LIMITER:{limit:async()=>({success:true})}};
const html='<!doctype html><meta name="referrer" content="strict-origin-when-cross-origin"><body data-site-section="letters"><div data-desk-music="'+JSON.stringify(pools).replaceAll('"','&quot;')+'" data-desk-music-cors="anonymous" hidden><audio preload="none"></audio><button data-desk-play><span></span></button><span data-desk-music-note></span></div><script type="module" src="/player.js"></script>';
const b=await chromium.launch({headless:true,channel:'msedge'});
try {
  const page=await b.newPage();
  const media=[], errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{
    const req=r.request(), url=new URL(req.url());
    if(url.origin===site&&url.pathname==='/start')return r.fulfill({status:200,contentType:'text/html',body:html});
    if(url.origin===site&&url.pathname==='/player.js')return r.fulfill({status:200,contentType:'text/javascript',body:js});
    if(url.origin===music) {
      const headers=await req.allHeaders();
      const result=await worker.fetch(new Request(req.url(),{method:req.method(),headers}),env);
      media.push({url:req.url(),method:req.method(),origin:headers.origin,referer:headers.referer,range:headers.range,status:result.status});
      return r.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
    }
    return r.fulfill({status:404,body:'Offline fixture'});
  });
  await page.goto(site+'/start');
  await page.locator('[data-desk-play]').waitFor({state:'visible'});
  assert.equal(media.length,0);
  assert.equal(await page.locator('audio').evaluate(a=>a.crossOrigin),'anonymous');
  await page.locator('[data-desk-play]').click();
  const playing=()=>page.waitForFunction(()=>{const a=document.querySelector('audio');return a.currentTime>.05&&!a.paused;});
  await playing();
  const first=await page.locator('audio').evaluate(a=>a.src);
  assert(first.includes('/letters/'));
  await page.evaluate(()=>{window.initialAudio=document.querySelector('audio');document.body.dataset.siteSection='elma';});
  assert(await page.locator('audio').evaluate(a=>a===window.initialAudio&&!a.paused));
  assert.equal(await page.locator('audio').evaluate(a=>a.src),first);
  await page.locator('audio').evaluate(a=>{a.currentTime=a.duration-.05;});
  await page.waitForFunction(()=>{const a=document.querySelector('audio');return a.src.includes('/elma/')&&a.currentTime>.05&&!a.paused;});
  assert(media.some(r=>r.range&&r.status===206),JSON.stringify(media));
  assert(media.filter(x=>x.method==='GET').every(x=>x.origin===site&&new URL(x.referer).origin===site),JSON.stringify(media));
  assert.deepEqual(errors,[]);
  console.log('Offline Edge: CORS request headers verified, Range/206 decoded, no startup fetch, same player across sections, next track from active album.');
} finally { await b.close(); }
