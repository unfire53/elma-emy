import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
const root=new URL('../public/assets/photos-study/',import.meta.url);
const meta=JSON.parse(await readFile(new URL('fall-classic.json',root),'utf8'));
assert.equal(meta.binaryFrameXor,true);
const encoded=gunzipSync(await readFile(new URL('fall-classic.bin.gz',root)));
for(const [index,clip] of meta.clips.entries()) {
 const start=clip.offset*4,end=start+clip.frames*meta.stride*4;
 assert(Number.isInteger(start)&&start>=0&&end<=encoded.length);
 const bytes=encoded.subarray(start,end),packed=gzipSync(bytes,{level:9});
 assert.deepEqual(gunzipSync(packed),bytes);
 await writeFile(new URL(`../dist/assets/photos-study/fall-classic-${index}.bin.gz`,import.meta.url),packed);
}

// Publish the clip index for visits that start on a reading page without inline startup data.
const base=(process.env.PAGES_BASE||'/').replace(/\/$/,'');
meta.clipFiles=meta.clips.map((_,i)=>`${base}/assets/photos-study/fall-classic-${i}.bin.gz`);
await writeFile(new URL('../dist/assets/photos-study/fall-classic.json',import.meta.url),JSON.stringify(meta));
