import {chromium} from 'playwright';import sharp from 'sharp';import {mkdir,writeFile} from 'node:fs/promises';
const out='test-results/photos-study/shapes';await mkdir(out,{recursive:true});const b=await chromium.launch({headless:true,channel:'msedge'});const checks=[],states=[],errors=[];
function check(name,passed,detail){checks.push({name,passed,detail});if(!passed)throw Error(name+': '+JSON.stringify(detail));}
try{
 for(const [device,viewport] of [['desktop',{width:1280,height:850}],['mobile',{width:390,height:844}]]) for(const shape of ['sideways','front-back','diagonal','flip']){
  const p=await b.newPage({viewport});p.on('pageerror',e=>errors.push(e.message));await p.clock.install();
  await p.goto('http://127.0.0.1:4321/photos-study/?motion=candidate&shape='+shape);await p.waitForFunction(()=>window.__photoStudy?.inspect().ready);
  await p.clock.pauseAt(await p.evaluate(()=>Date.now()+30));await p.clock.runFor(850);
  let visibleBack=false,visibleFrontAfter=false;const tiles=[];
  for(let i=0;i<66;i++){
   const s=await p.evaluate(()=>window.__photoStudy.inspect());states.push({device,shape,time:i*.1,...s});const a=s.active[0];
   if(a){if(a.normalZ<-.5 && Math.abs(a.screenCenter[0])<1 && Math.abs(a.screenCenter[1])<1){visibleBack=true;await p.screenshot({path:`${out}/${shape}-${device}-back.png`});}if(visibleBack && a.normalZ>.5)visibleFrontAfter=true;}
   if(i%5===0){const buf=await p.screenshot();const w=device==='desktop'?320:156,h=device==='desktop'?213:338;tiles.push({input:await sharp(buf).resize(w,h,{fit:'fill'}).png().toBuffer(),left:(i/5%4)*w,top:Math.floor(i/5/4)*h});}
   await p.clock.runFor(100);
  }
  const s=await p.evaluate(()=>window.__photoStudy.inspect());check(`${shape} ${device}: selected`,s.selectedShape===shape && s.clips===4,s);
  check(`${shape} ${device}: settled`,s.active.length===0 && s.count===1,s);
  if(shape==='flip'){check(`${device}: reverse is visible in camera`,visibleBack);check(`${device}: returns to front after flipping`,visibleFrontAfter);}
  const w=device==='desktop'?320:156,h=device==='desktop'?213:338;await sharp({create:{width:w*4,height:h*4,channels:3,background:'#fff'}}).composite(tiles).jpeg().toFile(`${out}/${shape}-${device}.jpg`);
  await p.locator('#motion-shape').selectOption('front-back');await p.clock.runFor(200);await p.waitForFunction(()=>window.__photoStudy.inspect().active.length>0);
  check(`${shape} ${device}: live shape selection works`,(await p.evaluate(()=>window.__photoStudy.inspect())).active.at(-1).name==='front-back');
  await p.close();
 }
 check('No page errors',errors.length===0,errors);console.log(JSON.stringify({passed:checks.length}));
}finally{await writeFile(out+'/browser-report.json',JSON.stringify({checks,errors},null,2));await writeFile(out+'/states.json',JSON.stringify(states,null,2));await b.close();}
