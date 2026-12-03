import assert from 'node:assert/strict';
import test from 'node:test';
import { createPhotoSequence, photoFadeOpacity } from '../src/scripts/site-photo-sequence.ts';
function random(seed) {
 return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
}
const clips = [0,1,2,4,5,6,7,8];
test('shuffle cycles cover all photos and avoid immediate boundary repeats', () => {
 for (let seed=1;seed<=50;seed++) {
  const sequence=createPhotoSequence(21,16,clips,random(seed));let previous;
  for(let cycle=0;cycle<10;cycle++) {
   const poses=Array.from({length:21},()=>sequence.next());
   assert.equal(new Set(poses.map(p=>p.photo)).size,21);
   if(previous!==undefined)assert.notEqual(poses[0].photo,previous);
   previous=poses.at(-1).photo;
   assert.ok(poses.every(p=>p.slot>=0&&p.slot<16&&clips.includes(p.clip)&&Math.abs(p.turn)<=.045));
  }
 }
});
test('landing positions and fall clips have independent shuffled cycles', () => {
 const sequence=createPhotoSequence(21,16,clips,random(420));
 const poses=Array.from({length:32},()=>sequence.next());
 for(let start=0;start<32;start+=16)assert.equal(new Set(poses.slice(start,start+16).map(p=>p.slot)).size,16);
 for(let start=0;start<32;start+=8)assert.deepEqual(poses.slice(start,start+8).map(p=>p.clip).sort((a,b)=>a-b),clips);
 assert.notDeepEqual(poses.slice(0,8).map(p=>p.clip),poses.slice(8,16).map(p=>p.clip));
});
test('sessions start immediately with different orders and bounded later timing', () => {
 const sequences=Array.from({length:10},(_,seed)=>createPhotoSequence(21,10,clips,random(seed+1)));
 assert.equal(new Set(sequences.map(s=>JSON.stringify(s.order))).size,10);
 for(const sequence of sequences) {
  const first=sequence.delay(true);assert.equal(first,0);
  const delays=Array.from({length:20},()=>sequence.delay());
  assert.ok(delays.every(delay=>delay>=5800&&delay<=8800));assert.ok(new Set(delays).size>1);
 }
});
test('retirement stays visible while opacity smoothly decreases to zero', () => {
 assert.equal(photoFadeOpacity(500,1000),1);assert.equal(photoFadeOpacity(1000,1000),1);
 assert.equal(photoFadeOpacity(1750,1000),.5);assert.equal(photoFadeOpacity(2500,1000),0);assert.equal(photoFadeOpacity(3000,1000),0);
 let previous=1;
 for(let elapsed=1;elapsed<1500;elapsed++) {
  const opacity=photoFadeOpacity(1000+elapsed,1000);assert.ok(opacity>0&&opacity<previous);previous=opacity;
 }
 assert.equal(photoFadeOpacity(1200,1000,200),0);
});
