import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { decodeMotionFrames } from '../src/lib/photo-motion-codec.ts';
import { Quaternion, Vector3 } from 'three';
let source=await readFile('src/scripts/photo-fall-motion.ts','utf8');
source=source.replace("import { sitePath } from '../lib/site-path';",'const sitePath = (path: string) => path;');
source=source.replace("from '../lib/photo-motion-codec'", `from '${pathToFileURL(resolve('src/lib/photo-motion-codec.ts')).href}'`);
source=source.replace("from 'three'",`from '${pathToFileURL(resolve('node_modules/three/build/three.module.js')).href}'`);
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const { PhotoFallMotion }=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const meta=JSON.parse(await readFile('dist-site/assets/photos-study/fall-classic.json','utf8'));
meta.clipFiles=meta.clips.map((_,i)=>`/assets/photos-study/fall-classic-${i}.bin.gz`);
let full=gunzipSync(await readFile('dist-site/assets/photos-study/fall-classic.bin.gz'));
full=Buffer.from(decodeMotionFrames(full.buffer.slice(full.byteOffset,full.byteOffset+full.byteLength),meta.clips,meta.stride));
const legacy=new PhotoFallMotion(meta,new Float32Array(full.buffer,full.byteOffset,full.byteLength/4));
const originalFetch=globalThis.fetch;
let requests=0, decoded=false, fail=false;
globalThis.fetch=async url=>{
 requests++;if(fail){fail=false;return new Response('',{status:503});}
 const name=new URL(String(url),'http://localhost').pathname.split('/').at(-1);
 const bytes=await readFile('dist-site/assets/photos-study/'+name);
 return new Response(decoded?gunzipSync(bytes):bytes);
};
try {
 const chunked=await PhotoFallMotion.load('fall-classic',meta);
 assert.equal(requests,0,'Metadata initialization must not download motion data');
 const sizes=[];
 for(let i=0;i<meta.clips.length;i++){
  const packed=await readFile('dist-site/assets/photos-study/'+meta.clipFiles[i].split('/').at(-1));sizes.push(packed.length);
  let bytes=gunzipSync(packed);const clip=meta.clips[i];
  bytes=Buffer.from(decodeMotionFrames(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),[{offset:0,frames:clip.frames}],meta.stride));
  assert.deepEqual(bytes,full.subarray(clip.offset*4,(clip.offset+clip.frames*meta.stride)*4));
  await Promise.all([chunked.ensureClip(i),chunked.ensureClip(i)]);
  const a=new Float32Array(meta.vertexCount*3),b=new Float32Array(a.length);
  const la=new Vector3(),lb=new Vector3(),qa=new Quaternion(),qb=new Quaternion();
  for(let frame=0;frame<=2*(clip.frames-1);frame++){
   const progress=frame/(2*(clip.frames-1));
   legacy.sample(i,progress,a,la,qa);chunked.sample(i,progress,b,lb,qb);
   assert.deepEqual(b,a);assert.deepEqual(lb.toArray(),la.toArray());assert.deepEqual(qb.toArray(),qa.toArray());
   assert.equal(chunked.progressAt(i,progress*clip.duration*1000,1,false),legacy.progressAt(i,progress*clip.duration*1000,1,false));
  }
 }
 assert.equal(requests,meta.clips.length,'Concurrent and repeated loads reuse the cache');
 await chunked.ensureClip(0);assert.equal(requests,meta.clips.length);
 const retry=await PhotoFallMotion.load('fall-classic',meta);fail=true;
 await assert.rejects(retry.ensureClip(0));decoded=true;await retry.ensureClip(0);
 const ready=await PhotoFallMotion.load('fall-classic',meta);const before=requests;
 const bytes=await readFile('dist-site/assets/photos-study/'+meta.clipFiles[0].split('/').at(-1));
 await ready.ensureClip(0,Promise.resolve(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)));
 assert.equal(requests,before,'Bootstrap payload must be reused');
 console.log(JSON.stringify({passed:'All clips: exact bytes, every frame and half-frame, position, rotation, vertices, timing, cache, retry, decoded gzip and bootstrap reuse',clips:meta.clips.length,wholeGzip: (await readFile('dist-site/assets/photos-study/fall-classic.bin.gz')).length,clipGzip:sizes}));
} finally { globalThis.fetch=originalFetch; }
