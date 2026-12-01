import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import sharp from 'sharp';
import {EXRLoader} from 'three/addons/loaders/EXRLoader.js';
import {FloatType} from 'three';

const root=resolve('../renders/site-color-reference');
const chart=JSON.parse(await readFile(resolve(root,'chart.json'),'utf8'));
const bytes=await readFile('public/assets/site/paper-light.exr');
const field=new EXRLoader().setDataType(FloatType).parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const lut=await sharp('public/assets/site/display-lut.png').raw().toBuffer({resolveWithObject:true});
const reference=await sharp(resolve(root,'blender.png')).raw().toBuffer({resolveWithObject:true});
const eotf=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
const mix=(a,b,t)=>a*(1-t)+b*t;
function lightAt(x,y){
 const u=(x+.8)/1.6*field.width-.5,v=(y+.6)/1.2*field.height-.5;
 const a=Math.floor(u),b=Math.floor(v),fx=u-a,fy=v-b;
 return [0,1,2].map(c=>mix(mix(field.data[(b*field.width+a)*4+c],field.data[(b*field.width+a+1)*4+c],fx),mix(field.data[((b+1)*field.width+a)*4+c],field.data[((b+1)*field.width+a+1)*4+c],fx),fy));
}
function display(color){
 const q=color.map(v=>Math.max(0,Math.min(63,(Math.log2(Math.max(v,2**-14))+14)/22*63)));
 const low=q.map(Math.floor),f=q.map((v,i)=>v-low[i]);
 return [0,1,2].map(c=>{
  let result=0;
  for(let b=0;b<2;b++)for(let g=0;g<2;g++)for(let r=0;r<2;r++){
   const x=Math.min(63,low[0]+r),y=Math.min(63,low[1]+g),z=Math.min(63,low[2]+b);
   const weight=(r?f[0]:1-f[0])*(g?f[1]:1-f[1])*(b?f[2]:1-f[2]);
   result+=weight*lut.data[((63-y)*4096+z*64+x)*lut.info.channels+c];
  }
  return result;
 });
}
const results=chart.patches.map(p=>{
 const light=lightAt(...p.world),linear=p.rgb.map((v,i)=>eotf(v/255)*light[i]);
 const predicted=display(linear),actual=[0,1,2].map(c=>{
  let sum=0;for(let y=-6;y<=6;y++)for(let x=-6;x<=6;x++)sum+=reference.data[((p.pixel[1]+y)*1440+p.pixel[0]+x)*reference.info.channels+c];return sum/169;
 });
 return {color:p.hex,predicted,blender:actual,error:predicted.map((v,i)=>v-actual[i])};
});
const maxChannelError=Math.max(...results.flatMap(p=>p.error.map(Math.abs)));
await writeFile(resolve(root,'comparison.json'),JSON.stringify({look:chart.look,exposure:chart.exposure,maxChannelError,results},null,2));
assert.ok(maxChannelError<=5,`Diffuse color differs from Blender by ${maxChannelError}/255`);
console.log(JSON.stringify({patches:results.length,maxChannelError,tolerance:5}));
