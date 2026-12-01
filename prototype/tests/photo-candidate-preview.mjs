import {chromium} from 'playwright';
import sharp from 'sharp';
import {mkdir,writeFile} from 'node:fs/promises';
const out='test-results/photos-study/candidate-preview';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,channel:'msedge'});
try{
 const states=[];
 for(const version of ['candidate','3']) for(const [device,viewport] of [['desktop',{width:1280,height:850}],['mobile',{width:390,height:844}]]){
  const p=await browser.newPage({viewport});await p.clock.install();await p.goto('http://127.0.0.1:4321/photos-study/?motion='+version);await p.waitForFunction(()=>window.__photoStudy?.inspect().ready);
  await p.clock.pauseAt(await p.evaluate(()=>Date.now()+30));await p.clock.runFor(850);
  const tiles=[];const width=device==='desktop'?320:156,height=device==='desktop'?213:338;
  for(let i=0;i<14;i++){
   const buf=await p.screenshot({path:`${out}/${version}-${device}-${i}.png`});
   tiles.push({input:await sharp(buf).resize(width,height,{fit:'fill'}).png().toBuffer(),left:(i%4)*width,top:Math.floor(i/4)*height});
   states.push({version,device,time:i*.5,...await p.evaluate(()=>window.__photoStudy.inspect())});
   await p.clock.runFor(500);
  }
  await sharp({create:{width:width*4,height:height*4,channels:3,background:'#fff'}}).composite(tiles).jpeg().toFile(`${out}/${version}-${device}.jpg`);await p.close();
 }
 await writeFile(out+'/states.json',JSON.stringify(states,null,2));console.log(out);
}finally{await browser.close();}
