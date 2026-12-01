import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { Vector3, Ray } from 'three';
import { mkdir, writeFile } from 'node:fs/promises';

// Independent 3D segment/triangle test against the rendered float32 mesh.
// This intentionally does not import the contact solver or its XY clipping.
function faces(photo) {
 const output=[];
 for(const offset of [[0,0,0],photo.reverseOffset]) for(let i=0;i<photo.indices.length;i+=3) {
  const vertices=photo.indices.slice(i,i+3).map(id=>new Vector3(...photo.vertices[id]).add(new Vector3(...offset)));
  output.push({vertices,min:[0,1,2].map(axis=>Math.min(...vertices.map(p=>p.getComponent(axis)))),max:[0,1,2].map(axis=>Math.max(...vertices.map(p=>p.getComponent(axis))))});
 }
 return output;
}
function intersects(a,b) {
 if([0,1,2].some(i=>a.max[i]<b.min[i]-1e-7||b.max[i]<a.min[i]-1e-7))return false;
 for(const [from,to] of [[a,b],[b,a]])for(let i=0;i<3;i++) {
  const start=from.vertices[i],end=from.vertices[(i+1)%3],direction=end.clone().sub(start),length=direction.length();
  if(length<1e-9)continue;
  const hit=new Ray(start,direction.divideScalar(length)).intersectTriangle(...to.vertices,false,new Vector3());
  if(hit) {const distance=hit.distanceTo(start);if(distance>2e-7&&distance<length-2e-7)return true;}
 }
 return false;
}
const out='test-results/photo-contact';await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[],report=[];
try {
 const page=await browser.newPage({viewport:{width:1280,height:850}});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.clock.install();await page.addInitScript(()=>{Math.random=()=>.4;});
 // Deliberately force every arrival onto the same spot, retaining the different
 // authored fall clips and photo aspect ratios. Normal random spreads are easier.
 await page.route('**/src/scripts/site-photo-sequence.ts*',async route=>{
  const response=await route.fetch(),body=await response.text();
  assert.match(body,/slot:\s*slot\(\)/);
  assert.ok(body.includes('turn: (random() - .5) * .09'));
  await route.fulfill({response,body:body.replace(/slot:\s*slot\(\)/,'slot: 0').replace('turn: (random() - .5) * .09','turn: (photoCursor % 4) * .35')});
 });
 await page.goto((process.env.SITE_URL||'http://127.0.0.1:4321')+'/site/?photoContacts=1');
 await page.waitForLoadState('networkidle');
 await page.waitForFunction(()=>window.__site?.inspect().scene?.photoSession&&!document.body.hasAttribute('data-site-transitioning'));
 await page.clock.pauseAt(await page.evaluate(()=>Date.now()+100));
 await page.locator('[data-photo-reset]').click();
 const state=()=>page.evaluate(()=>window.__site.inspect().scene);
 let elapsed=0;
 for(let count=1;count<=8;count++) {
  const initial=await state();await page.clock.fastForward(Math.max(1,initial.nextDropDelay-elapsed+10));
  await page.waitForFunction(count=>window.__site.inspect().scene.sequence===count,count);
  elapsed=0;
  for(const time of [3300,3700,4100,4500,4900,5400,6200]) {
   await page.clock.fastForward(time-elapsed);elapsed=time;await page.waitForTimeout(100);
   const s=await state(),meshes=s.photoGeometry.map(faces);
   assert.equal(s.sequence,count,'one arrival per test cycle');
   for(const pose of s.photoPoses)assert.equal(pose.transparent,false,'normal prints must stay in the opaque render queue');
   for(let i=0;i<meshes.length;i++) {
    assert.ok(Math.min(...s.photoGeometry[i].vertices.map(v=>v[2]+Math.min(0,s.photoGeometry[i].reverseOffset[2])))>=-.000372,'no desk penetration');
    for(let j=0;j<i;j++) for(const a of meshes[i]) for(const b of meshes[j])
      assert.equal(intersects(a,b),false,`actual triangles intersect at drop ${count}, time ${time}, pair ${j}/${i}`);
   }
   report.push({count,time,poses:s.photoPoses});
  }
 }
 await page.screenshot({path:out+'/stack.png'});
 assert.equal(errors.length,0,errors.join('\n'));
 console.log(JSON.stringify({frames:report.length,falls:8,errors}));
}finally{await writeFile(out+'/report.json',JSON.stringify({errors,frames:report},null,2));await browser.close();}
