import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.mjs';
import {fakeR2} from './fixtures.mjs';
import {deskMusicWorkerTracks} from '../src/scripts/site-desk-music-config.ts';
const site='https://unfire53.github.io';
const endpoint='https://audio.example.test';
const route='/__desk_music/letters/01.mp3';
const valid={Origin:site, Referer:site+'/', 'CF-Connecting-IP':'192.0.2.1'};
function setup() {
  const data=fakeR2();
  const env={
    AUDIO_BUCKET:data.bucket, AUDIO_ALLOWED_ORIGINS:site, AUDIO_PUBLIC_ENABLED:'true',
    AUDIO_RATE_LIMITER:{limit:async()=>({success:true})}
  };
  function fetch(path=route, headers=valid, method='GET', extra={}) {
    return worker.fetch(new Request(endpoint+path,{headers,method}),{...env,...extra});
  }
  return {...data,fetch,env};
}
test('frontend groups exactly 14 tracks each; invalid worker URLs fail closed',()=>{
  const pools=deskMusicWorkerTracks(endpoint);
  assert.equal(pools.letters.length,14);
  assert.equal(pools.elma.length,14);
  assert.equal(new Set([...pools.letters,...pools.elma]).size,28);
  assert.equal(pools.letters[0],endpoint+route);
  assert.equal(pools.elma[13],endpoint+'/__desk_music/elma/14.mp3');
  for(const value of [null,'','http://host','https://user:secret@host','https://host/file','https://host/?token=secret','https://host/#anchor'])
    assert.equal(deskMusicWorkerTracks(value),null,value);
});
test('disabled or misconfigured Worker never reads R2',async()=>{
  const {fetch,calls}=setup();
  for(const extra of [
    {AUDIO_PUBLIC_ENABLED:'false'}, {AUDIO_ALLOWED_ORIGINS:''}, {AUDIO_ALLOWED_ORIGINS:'*'},
    {AUDIO_ALLOWED_ORIGINS:site+',https://evil.test/path'}, {AUDIO_RATE_LIMITER:undefined},
    {AUDIO_BUCKET:undefined}
  ]) assert.equal((await fetch(route,valid,'GET',extra)).status,503);
  assert.deepEqual(calls,[]);
});
test('direct requests, spoof-like domain suffixes, missing/mismatched/invalid headers denied',async()=>{
  const {fetch,calls}=setup();
  const cases=[{}, {Origin:site}, {Referer:site+'/'},
    {Origin:site+'.evil.test',Referer:site+'.evil.test/'},
    {Origin:'https://evil.test',Referer:site+'/'},
    {Origin:site,Referer:'https://evil.test/?'+site},
    {Origin:site,Referer:'not-a-url'},
    {Origin:site,Referer:site+'@evil.test/'}];
  for(const headers of cases) {
    const res=await fetch(route,headers);
    assert.equal(res.status,403,JSON.stringify(headers));
    assert.equal(res.headers.get('Access-Control-Allow-Origin'),null);
  }
  assert.deepEqual(calls,[]);
});
test('only 28 exact numbered route keys; no archives, listing, query or encoded path',async()=>{
  const {fetch,calls}=setup();
  for(const path of ['/', '/__desk_music/', '/__desk_music/letters/00.mp3',
    '/__desk_music/letters/15.mp3','/__desk_music/elma/01.flac',
    '/__desk_music/01-natsukusa/01.mp3','/__desk_music/letters/%30%31.mp3',
    '/__desk_music/letters%2F01.mp3','/__desk_music/letters/01.mp3?key=other'])
    assert.equal((await fetch(path)).status,404,path);
  assert.deepEqual(calls,[]);
  const pools=deskMusicWorkerTracks(endpoint);
  for(const url of [...pools.letters,...pools.elma]) {
    const res=await fetch(new URL(url).pathname,valid,'HEAD');
    assert.equal(res.status,200);
  }
  assert.equal(calls.length,28);
  assert.equal(new Set(calls.map(x=>x.key)).size,28);
});
test('normal GET streams all content and exact CORS/no-store headers',async()=>{
  const {fetch,calls,content}=setup();
  const res=await fetch();
  assert.equal(res.status,200);
  assert.equal(res.headers.get('Content-Type'),'audio/mpeg');
  assert.equal(res.headers.get('Content-Length'),String(content.length));
  assert.equal(res.headers.get('Accept-Ranges'),'bytes');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'),site);
  assert.equal(res.headers.get('Access-Control-Allow-Credentials'),null);
  assert.equal(res.headers.get('Cache-Control'),'private, no-store');
  assert.equal(res.headers.get('Vary'),'Origin, Referer');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),content);
  assert.deepEqual(calls,[{method:'get',key:'letters/01.mp3',options:{}}]);
});
test('HEAD returns metadata and no body even with Range',async()=>{
  const {fetch,calls,content}=setup();
  const res=await fetch(route,{...valid,Range:'bytes=0-1'},'HEAD');
  assert.equal(res.status,200);
  assert.equal(res.headers.get('Content-Length'),String(content.length));
  assert.equal(res.headers.get('ETag'),'"fixture"');
  assert.equal((await res.arrayBuffer()).byteLength,0);
  assert.deepEqual(calls,[{method:'head',key:'letters/01.mp3'}]);
});
test('byte ranges include browser open-end, suffix, explicit and clamped end',async()=>{
  const {fetch,content}=setup(),n=content.length;
  const checks=[['bytes=0-',0,n-1], ['bytes=3-11',3,11],['bytes=-17',n-17,n-1],
    ['bytes='+String(n-3)+'-'+String(n+5),n-3,n-1],['bytes=-'+String(n+30),0,n-1]];
  for(const [range,start,end] of checks) {
    const res=await fetch(route,{...valid,Range:range});
    assert.equal(res.status,206,range);
    assert.equal(res.headers.get('Content-Range'),'bytes '+start+'-'+end+'/'+n);
    assert.equal(res.headers.get('Content-Length'),String(end-start+1));
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), content.subarray(start,end+1));
  }
});
test('invalid or unsatisfiable byte ranges return 416 and never read object content',async()=>{
  const {fetch,calls,content}=setup();
  for(const range of ['bytes='+content.length+'-', 'bytes=10-2', 'bytes=0-1,5-7',
       'bytes=-0','bytes=-','bytes=999999999999999999999999-', 'invalid']) {
    const res=await fetch(route,{...valid,Range:range});
    assert.equal(res.status,416,range);
    assert.equal(res.headers.get('Content-Range'),'bytes */'+content.length);
  }
  assert(calls.every(x=>x.method==='head'));
});
test('If-Range mismatch sends full object; matching validator sends 206',async()=>{
  const {fetch,content}=setup();
  const changed=await fetch(route,{...valid,Range:'bytes=0-7','If-Range':'"old"'});
  assert.equal(changed.status,200);
  assert.deepEqual(Buffer.from(await changed.arrayBuffer()),content);
  const validRes=await fetch(route,{...valid,Range:'bytes=0-7','If-Range':'"fixture"'});
  assert.equal(validRes.status,206);
});
test('OPTIONS preflight allows only approved origin and GET/HEAD range headers',async()=>{
  const {fetch,calls}=setup();
  const query={Origin:site,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'Range, If-Range'};
  const res=await fetch(route,query,'OPTIONS');
  assert.equal(res.status,204);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'),site);
  assert(res.headers.get('Access-Control-Allow-Headers').includes('Range'));
  assert.equal((await fetch(route,{...query,Origin:'https://evil.test'},'OPTIONS')).status,403);
  assert.equal((await fetch(route,{...query,'Access-Control-Request-Method':'DELETE'},'OPTIONS')).status,403);
  assert.equal((await fetch(route,{...query,'Access-Control-Request-Headers':'Authorization'},'OPTIONS')).status,403);
  assert.equal((await fetch(route,valid,'PUT')).status,405);
  assert.equal((await fetch(route,valid,'POST')).status,405);
  assert.deepEqual(calls,[]);
});
test('rate limited and R2 errors fail closed without leaking internals',async()=>{
  const {fetch,calls,env}=setup();
  const limited=await fetch(route,valid,'GET',{AUDIO_RATE_LIMITER:{limit:async()=>({success:false})}});
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('Retry-After'),'60');
  assert.deepEqual(calls,[]);
  const missing=await fetch(route,valid,'GET',{AUDIO_BUCKET:{...env.AUDIO_BUCKET,get:async()=>null}});
  assert.equal(missing.status,404);
  const failed=await fetch(route,valid,'GET',{AUDIO_BUCKET:{...env.AUDIO_BUCKET,get:async()=>{throw Error('bucket private detail')}}});
  assert.equal(failed.status,503);
  assert(!((await failed.text()).includes('bucket private detail')));
});
