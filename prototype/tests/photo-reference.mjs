import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
const out='test-results/photos-study/reference-baseline';await mkdir(out,{recursive:true});
const checks=[],errors=[];const check=(name,passed,detail)=>{checks.push({name,passed,detail});if(!passed)throw Error(name+': '+JSON.stringify(detail));};
const browser=await chromium.launch({headless:true,channel:'msedge'});
const state=p=>p.evaluate(()=>window.__photoReference.inspect());
try{
 const data=JSON.parse(await readFile('public/assets/photos-reference/apw-reference.json','utf8'));
 check('Paper coefficients retained',data.coefficients.mu1===.2&&data.coefficients.mu2===.2&&data.coefficients.CT===1.2&&data.coefficients.CR===Math.PI);
 for(const c of data.clips){
  check(`${c.name}: first contact ends trajectory`,Math.abs(c.frames.at(-1)[2]-.105*Math.abs(Math.sin(c.frames.at(-1)[3])))<1e-8);
  check(`${c.name}: no earlier table contact`,c.frames.slice(0,-1).every(f=>f[2]-.105*Math.abs(Math.sin(f[3]))>0));
  check(`${c.name}: increasing source time`,c.frames.every((f,i)=>i===0||f[0]>c.frames[i-1][0]));
 }
 check('Tumble rotates beyond full turn',Math.max(...data.clips[1].frames.map(f=>f[3]))-Math.min(...data.clips[1].frames.map(f=>f[3]))>2*Math.PI);
 const page=await browser.newPage({viewport:{width:1440,height:1050}});page.on('pageerror',e=>errors.push(e.message));await page.clock.install();
 await page.goto('http://127.0.0.1:4321/photos-reference/');await page.waitForFunction(()=>window.__photoReference?.inspect().ready);await page.clock.pauseAt(await page.evaluate(()=>Date.now()+30));
 await page.locator('#reference-time').fill('1.5');let s=await state(page);
 check('Same time and same camera',s.elapsed===1.5&&JSON.stringify(s.views[0].camera)===JSON.stringify(s.views[1].camera)&&JSON.stringify(s.views[0].cameraPosition)===JSON.stringify(s.views[1].cameraPosition),s);
 check('Source durations exposed',Math.abs(s.referenceDuration-3.83240261928735)<1e-8&&s.originalDuration>4.7,s);
 await page.screenshot({path:out+'/flutter-desktop.png',fullPage:true});
 await page.locator('#reference-camera').selectOption('top');s=await state(page);check('Old top camera height preserved',s.views.every(v=>v.cameraPosition[2]===1.6));
 await page.locator('#reference-mode').selectOption('tumble');await page.locator('#reference-time').fill('3');s=await state(page);
 check('Tumble selection retains native source time',s.mode==='tumble'&&Math.abs(s.referenceDuration-4.155534780983326)<1e-8);
 await page.locator('#reference-camera').selectOption('overview');await page.screenshot({path:out+'/tumble-desktop.png',fullPage:true});
 await page.locator('#reference-replay').click();await page.clock.runFor(1000);s=await state(page);check('One second plays as one second',Math.abs(s.elapsed-1)<.05,s);
 await page.locator('#reference-play').click();const paused=(await state(page)).elapsed;await page.clock.runFor(1000);check('Pause freezes time',(await state(page)).elapsed===paused);
 await page.locator('#reference-replay').click();await page.clock.runFor(7000);check('Stops after first contact',(await state(page)).running===false);
 await page.setViewportSize({width:390,height:844});await page.locator('#reference-time').fill('2.3');await page.screenshot({path:out+'/mobile.png',fullPage:true});
 check('Mobile has no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 const reduced=await browser.newPage({reducedMotion:'reduce'});await reduced.goto('http://127.0.0.1:4321/photos-reference/');await reduced.waitForFunction(()=>window.__photoReference?.inspect().ready);check('Reduced motion requires explicit play',!(await state(reduced)).running);
 const fail=await browser.newPage();await fail.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});await fail.goto('http://127.0.0.1:4321/photos-reference/');await fail.waitForFunction(()=>document.querySelector('#reference-status').textContent.includes('未能载入'));check('No GL gives readable error',await fail.locator('#reference-play').isDisabled());
 check('No normal page exceptions',errors.length===0,errors);console.log(JSON.stringify({passed:checks.length,errors}));
}finally{await writeFile(out+'/browser-report.json',JSON.stringify({checks,errors},null,2));await browser.close();}
