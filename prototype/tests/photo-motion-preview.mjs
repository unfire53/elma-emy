import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
const output = resolve('test-results/photos-study/motion-v3-restored');
await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true,channel:'msedge'});
const states=[];
try {
  for(const [label,viewport] of [['desktop',{width:1280,height:850}],['mobile',{width:390,height:844}]]) {
    const page=await browser.newPage({viewport});
    page.on('pageerror',error=>{throw error;});
    await page.clock.install({time:new Date('2026-11-29T00:00:00Z')});
    await page.goto('http://127.0.0.1:4321/photos-study/?motion=3');
    await page.waitForFunction(()=>window.__photoStudy?.inspect().ready);
    await page.clock.pauseAt(await page.evaluate(()=>Date.now()+30));
    // The first drop starts 800ms after ready. Keep browser time frozen between
    // deterministic samples so screenshots do not change the animation phase.
    await page.clock.runFor(850);
    const tiles=[];
    for(let i=0;i<61;i++) {
      const buffer=await page.screenshot({path:resolve(output,`${label}-${String(i).padStart(3,'0')}.png`)});
      states.push({label,i,state:await page.evaluate(()=>window.__photoStudy.inspect())});
      if(i%5===0) tiles.push({input:await sharp(buffer).resize(label==='desktop'?320:156).png().toBuffer(),left:(i/5)%4*(label==='desktop'?320:156),top:Math.floor(i/5/4)*(label==='desktop'?213:338)});
      await page.clock.runFor(100);
    }
    const width=label==='desktop'?1280:624, height=label==='desktop'?852:1352;
    await sharp({create:{width,height,channels:3,background:'#fff'}}).composite(tiles).jpeg().toFile(resolve(output,`${label}-sequence.jpg`));
    await page.close();
  }
  await writeFile(resolve(output,'states.json'),JSON.stringify(states,null,2));
} finally {await browser.close();}
console.log(output);
