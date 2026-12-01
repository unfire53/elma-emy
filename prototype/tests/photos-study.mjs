import { chromium } from 'playwright';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const output = resolve('test-results/photos-study');
await mkdir(output,{recursive:true});
const browser = await chromium.launch({headless:true,channel:process.env.READING_BROWSER || 'msedge'});
const checks = [], errors = [];
const check = (name,passed,detail) => { checks.push({name,passed,detail}); if(!passed) throw new Error(name+': '+JSON.stringify(detail)); };
const state = page => page.evaluate(()=>window.__photoStudy.inspect());
const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
async function ready(page) {
  await page.clock.install();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/photos-study/?motion=3');
  await page.waitForFunction(()=>window.__photoStudy?.inspect().ready);
}
try {
  const metadata=JSON.parse(await readFile('public/assets/photos-study/fall-motion.json','utf8'));
  const binary=await readFile('public/assets/photos-study/fall-motion.bin');
  const values=new Float32Array(binary.buffer,binary.byteOffset,binary.length/4);
  for(const clip of metadata.clips) {
    let lowest=Infinity, turnChanges=0, lastSign=0;
    const speeds=[];
    for(let frame=0;frame<clip.frames;frame++) {
      const offset=clip.offset+frame*metadata.stride;
      const [x,y,z,w]=values.slice(offset+3,offset+7);
      const sign=Math.sign(y);
      if(sign && lastSign && sign!==lastSign) turnChanges++;
      if(sign) lastSign=sign;
      if(frame>5 && frame/metadata.fps<clip.contactTime-.15) {
        const previous=offset-metadata.stride;
        speeds.push((values[previous+2]-values[offset+2])*metadata.referenceWidth*metadata.fps);
      }
      for(let vertex=0;vertex<metadata.vertexCount;vertex++) {
        const i=offset+7+vertex*3;
        const worldZ=values[offset+2]+2*(x*z-y*w)*values[i]+2*(y*z+x*w)*values[i+1]*(1750/2480)+(1-2*(x*x+y*y))*values[i+2];
        lowest=Math.min(lowest,worldZ);
      }
    }
    check(`${clip.name}: multiple tilt reversals`,turnChanges>=3,turnChanges);
    check(`${clip.name}: no table penetration`,lowest>=-1e-6,lowest);
    check(`${clip.name}: descent speed varies with motion`,Math.max(...speeds)-Math.min(...speeds)>.2,{min:Math.min(...speeds),max:Math.max(...speeds)});
    check(`${clip.name}: releases above camera even at smallest photo size`,clip.initialHeight*.145>1.6,clip.initialHeight*.145);
    check(`${clip.name}: has computed contact and a quiet tail`,clip.contactTime>0 && clip.duration-clip.contactTime>.2);
    const end=clip.offset+(clip.frames-1)*metadata.stride;
    check(`${clip.name}: ends flat and stationary`,Array.from(values.slice(end,end+7)).every((v,i)=>Math.abs(v-(i===6?1:0))<1e-6));
  }
  const page = await browser.newPage({viewport:{width:1440,height:960}});
  await ready(page);
  await page.waitForTimeout(1100);
  check('Playing baked motion for several seconds',(await state(page)).active[0]?.duration>=4500,await state(page));
  check('Release starts above the camera',(await state(page)).active[0].releaseHeight>(await state(page)).cameraHeight,await state(page));
  const initial=await state(page);
  check('Restored v3 camera and interval',initial.cameraHeight===1.6 && initial.interval===7200,initial);
  check('Original three full-mesh clips',metadata.version===3 && metadata.clips.length===3 && metadata.stride===358);
  await page.clock.runFor(4500);
  await page.screenshot({path:resolve(output,'falling.jpg')});
  const active=(await state(page)).active[0];
  await page.clock.fastForward(Math.ceil(active.duration*(1-active.progress))+100);
  check('First photo settled', (await state(page)).count===1 && !(await state(page)).moving, await state(page));
  const renders = (await state(page)).renders;
  await page.waitForTimeout(350);
  check('No frames during quiet interval',(await state(page)).renders===renders);
  // Exercise ten minutes of scheduler time without waiting ten real minutes.
  for(let i=0;i<55;i++) {
    const interval=(await state(page)).interval;
    await page.clock.fastForward(interval);
    await page.clock.fastForward(interval-500);
    await page.waitForTimeout(20);
    const s = await state(page);
    check(`Bounded composition ${i}`,s.count<=16 && s.textures<=20 && s.geometries<=18,s);
  }
  await page.screenshot({path:resolve(output,'desktop.jpg')});
  const settled = await state(page);
  check('List looped repeatedly',settled.drops>=50,settled);

  check('Three.js path active',!settled.fallback);
  check('Timing slider and original navigation',await page.locator('#fall-seconds').count()===1 && await page.locator('nav a').count()===3);
  await page.reload();
  await page.waitForFunction(()=>window.__photoStudy?.inspect().ready);
  const restored=await state(page);
  check('Refresh restores composition',JSON.stringify(restored.poses)===JSON.stringify(settled.poses),{settled,restored});
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const paused=await state(page);
  await page.clock.fastForward(60000);
  check('Hidden handler stops scheduling',(await state(page)).drops===paused.drops);
  await page.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(paused.interval-100);
  check('Resume waits a complete interval',(await state(page)).drops===paused.drops);
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await ready(mobile);
  await mobile.waitForTimeout(2500);
  for(let i=0;i<18;i++) {await mobile.clock.fastForward((await state(mobile)).interval);await mobile.clock.fastForward(1500);await mobile.waitForTimeout(20);}
  await mobile.screenshot({path:resolve(output,'mobile.jpg')});
  check('Mobile cap and reduced motion',(await state(mobile)).count<=10 && (await state(mobile)).reduced,await state(mobile));
  check('Mobile no horizontal overflow',await mobile.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  for(const width of [320,430]) {
    await mobile.setViewportSize({width,height:844});await mobile.waitForTimeout(100);
    check(`Mobile ${width}px fits`,await mobile.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
    await mobile.screenshot({path:resolve(output,`mobile-${width}.jpg`)});
  }
  const lost=await browser.newPage({viewport:{width:390,height:844}});
  await ready(lost);await lost.waitForTimeout(2500);
  await lost.evaluate(()=>document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await lost.waitForTimeout(300);
  check('Context loss preserves photos in DOM',(await state(lost)).fallback && await lost.locator('.fallback-print').count()===1,await state(lost));
  await lost.screenshot({path:resolve(output,'fallback.jpg')});
  const noGL=await browser.newPage();
  await noGL.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:original.call(this,type,...args);};});
  await ready(noGL);await noGL.waitForTimeout(2500);
  check('No WebGL uses DOM automatically',(await state(noGL)).fallback && await noGL.locator('.fallback-print').count()===1);
  for(const viewport of [{width:320,height:1100},{width:430,height:932}]) {
    const narrow=await browser.newPage({viewport});await ready(narrow);await narrow.waitForTimeout(1300);
    const s=await state(narrow);
    check(`Release above camera at ${viewport.width}px`,s.active[0].releaseHeight>s.cameraHeight,s);
    await narrow.close();
  }
  const timing=await browser.newPage({viewport:{width:390,height:844}});
  await ready(timing);await timing.clock.runFor(1800);
  const before=(await state(timing)).active[0];
  await timing.locator('#fall-seconds').fill('10');
  const after=await state(timing);
  check('Timing changes speed without jumping',Math.abs(after.active[0].progress-before.progress)<.02 && Math.abs(after.active[0].duration/before.duration-10/5.4)<.001,after);
  check('Duration leaves interval unchanged',after.interval===7200,after);
  await timing.locator('#drop-interval').fill('2');
  check('Interval independent of duration',(await state(timing)).interval===2000 && (await state(timing)).fallSeconds===10);
  await timing.reload();await timing.waitForFunction(()=>window.__photoStudy?.inspect().ready);
  check('Timing persists after reload',(await state(timing)).interval===2000 && (await state(timing)).fallSeconds===10 && await timing.locator('#fall-seconds-value').textContent()==='约 10.0 秒');
  await timing.locator('#fall-seconds').fill('3');
  check('Fast setting applied',(await state(timing)).fallSeconds===3);
  await timing.screenshot({path:resolve(output,'timing-mobile.jpg')});
  check('No page exceptions',errors.length===0,errors);
  console.log(JSON.stringify({passed:checks.length,version:metadata.version,clips:metadata.clips.map(c=>c.duration),camera:initial.cameraHeight,interval:initial.interval},null,2));
} finally {
  await writeFile(resolve(output,'report.json'),JSON.stringify({checks,errors,limitations:['Edge only; mobile emulated.', 'Ten minute scheduler run uses a virtual clock; a real-time device soak remains pending.']},null,2));
  await browser.close();
}
