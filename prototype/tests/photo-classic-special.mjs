import {chromium} from 'playwright';import {mkdir,writeFile} from 'node:fs/promises';import sharp from 'sharp';
const base=process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const out='test-results/photos-study/classic-special';await mkdir(out,{recursive:true});const checks=[],errors=[],states=[];function check(name,pass,detail){checks.push({name,pass,detail});if(!pass)throw Error(name+': '+JSON.stringify(detail));}
const b=await chromium.launch({headless:true,channel:'msedge'});
try{
 for(const [device,viewport] of [['desktop',{width:1280,height:850}],['phone',{width:390,height:844}]])for(const shape of ['front-sway-short','front-sway-partial','steep-glide']){
  const p=await b.newPage({viewport});p.on('pageerror',e=>errors.push(e.message));await p.clock.install();await p.goto(base+'/photos-study/?motion=classic&shape='+shape);await p.waitForFunction(()=>window.__photoStudy?.inspect().ready);await p.clock.pauseAt(await p.evaluate(()=>Date.now()+30));await p.clock.runFor(850);await p.locator('#drop-interval').fill('20');
  const tiles=[];let back=false,front=false,minNormal=1,maxPitch=0;const visibleRot=[];
  for(let i=0;i<70;i++){
   const s=await p.evaluate(()=>window.__photoStudy.inspect());const a=s.active[0];states.push({device,shape,time:i*.1,state:s});
   if(a&&Math.abs(a.screenCenter[0])<1&&Math.abs(a.screenCenter[1])<1){minNormal=Math.min(minNormal,a.normalZ);if(a.normalZ<-.4){back=true;await p.screenshot({path:`${out}/${shape}-${device}-back.png`});}if(a.normalZ>.5)front=true;if(a.phase==='air'){visibleRot.push(a.rotation[0]);maxPitch=Math.max(maxPitch,Math.acos(Math.min(1,Math.max(-1,a.normalZ)))*180/Math.PI);}}
   if(i%5===0){const w=device==='desktop'?320:156,h=device==='desktop'?213:338;tiles.push({input:await sharp(await p.screenshot()).resize(w,h,{fit:'fill'}).png().toBuffer(),left:(i/5%4)*w,top:Math.floor(i/5/4)*h});}
   await p.clock.runFor(100);
  }
  const s=await p.evaluate(()=>window.__photoStudy.inspect());check(`${shape} ${device} settled`,s.count===1&&!s.moving,s);
  if(shape==='turn-over')check(`${device} sees front then reverse`,front&&back,{front,back,minNormal});
  if(shape.startsWith('front-sway')){const crossings=visibleRot.slice(1).filter((v,i)=>v*visibleRot[i]<0).length;check(`${shape} ${device} less than one visible cycle`,crossings<=1,{crossings,maxPitch});}
  if(shape==='steep-glide')check(`${device} visible large tilt`,maxPitch>45,maxPitch);
  const w=device==='desktop'?320:156,h=device==='desktop'?213:338;await sharp({create:{width:w*4,height:h*4,channels:3,background:'#fff'}}).composite(tiles).jpeg().toFile(`${out}/${shape}-${device}.jpg`);await p.close();
 }
 check('No page exceptions',errors.length===0,errors);console.log(JSON.stringify({passed:checks.length}));
}finally{await writeFile(out+'/report.json',JSON.stringify({checks,errors},null,2));await writeFile(out+'/states.json',JSON.stringify(states));await b.close();}
