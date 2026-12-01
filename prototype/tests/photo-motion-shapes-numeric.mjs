import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {Quaternion} from 'three';
const meta=JSON.parse(await readFile('public/assets/photos-study/fall-candidate.json','utf8'));
const buffer=await readFile('public/assets/photos-study/fall-candidate.bin');const values=new Float32Array(buffer.buffer,buffer.byteOffset,buffer.length/4);
if(!values.every(Number.isFinite))throw Error('Non-finite animation data');
const report=[];
for(const clip of meta.clips){
 let minZ=Infinity,minNormal=1,maxTurn=0,backFrames=0,maxX=0,maxY=0;
 for(let f=0;f<clip.frames-1;f++){
  const a=clip.offset+f*meta.stride,b=a+meta.stride;
  const qa=new Quaternion(...values.slice(a+3,a+7)),qb=new Quaternion(...values.slice(b+3,b+7));
  maxTurn=Math.max(maxTurn,qa.angleTo(qb));
  if(f/meta.fps<clip.contactTime){const normal=1-2*(qa.x*qa.x+qa.y*qa.y);minNormal=Math.min(minNormal,normal);if(normal<-.5)backFrames++;maxX=Math.max(maxX,Math.abs(qa.x));maxY=Math.max(maxY,Math.abs(qa.y));}
  for(const t of [0,.25,.5,.75,1]){
   const q=qa.clone().slerp(qb,t);const z=values[a+2]*(1-t)+values[b+2]*t;
   for(let v=0;v<meta.vertexCount;v++){
    const i=7+v*3;const x=values[a+i]*(1-t)+values[b+i]*t,y=(values[a+i+1]*(1-t)+values[b+i+1]*t)*(1750/2480),vz=values[a+i+2]*(1-t)+values[b+i+2]*t;
    minZ=Math.min(minZ,(z+2*(q.x*q.z-q.y*q.w)*x+2*(q.y*q.z+q.x*q.w)*y+(1-2*(q.x*q.x+q.y*q.y))*vz)*.21);
   }
  }
 }
 const end=clip.offset+(clip.frames-1)*meta.stride;
 const resting=Array.from(values.slice(end,end+7));
 if(!resting.every(Number.isFinite)||Math.hypot(...resting.slice(0,3))>1e-6)throw Error('Landing moved');
 if(minZ<-.00065)throw Error('Table penetration: '+clip.name+' '+minZ);
 report.push({name:clip.name,duration:clip.duration,contactTime:clip.contactTime,interpolatedMinZ:minZ,minNormal,backFrames,maxTurnDegrees:maxTurn*180/Math.PI,maxX,maxY,resting});
}
if(report[1].maxX<report[1].maxY*3)throw Error('Front/back axis missing');
if(report[3].backFrames<5)throw Error('Flip never exposes reverse');
await mkdir('test-results/photos-study/shapes',{recursive:true});await writeFile('test-results/photos-study/shapes/numeric-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
