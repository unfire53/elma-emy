import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve('test-results/photos-study/candidate-browser');await mkdir(output,{recursive:true});
const checks=[],errors=[];
function check(name,passed,detail){checks.push({name,passed,detail});if(!passed)throw Error(name+': '+JSON.stringify(detail));}
const browser=await chromium.launch({headless:true,channel:'msedge'});
const state=p=>p.evaluate(()=>window.__photoStudy.inspect());
async function ready(page,url='?motion=candidate'){
 page.on('pageerror',e=>errors.push(e.message));await page.clock.install();
 await page.goto('http://127.0.0.1:4321/photos-study/'+url);await page.waitForFunction(()=>window.__photoStudy?.inspect().ready);
 await page.clock.pauseAt(await page.evaluate(()=>Date.now()+30));
}
try{
 const meta=JSON.parse(await readFile('public/assets/photos-study/fall-candidate.json','utf8'));let clip=meta.clips[1];
 check('Four candidate shapes',meta.clips.length===4 && meta.stride===358);
 const page=await browser.newPage({viewport:{width:1280,height:850}});await ready(page);await page.clock.runFor(1000);
 let s=await state(page);check('Candidate selected and rendered',s.motion==='candidate' && !s.fallback && s.clips===4,s);
 check('Air duration is independent of contact duration',Math.abs(s.active[0].airDuration-5400)<.001 && s.active[0].contactDuration>100 && s.active[0].contactDuration<1000,s);
 await page.locator('#drop-interval').fill('20');const before=(await state(page)).active[0];
 await page.locator('#fall-seconds').fill('10');const after=(await state(page)).active[0];
 check('Airborne speed changes continuously',Math.abs(before.progress-after.progress)<.01 && Math.abs(after.airDuration-10000)<.001,{before,after});
 check('Contact speed stays fixed at slow setting',before.contactDuration===after.contactDuration);
 check('Interval remains independent',(await state(page)).interval===20000);
 const toContact=(1-after.progress*clip.duration/clip.contactTime)*10000;
 await page.clock.runFor(Math.ceil(toContact)+100);
 const contact=(await state(page)).active[0];check('Reached contact phase',contact?.phase==='contact',contact);
 await page.locator('#fall-seconds').fill('3');const changed=(await state(page)).active[0];
 check('Changing speed at contact preserves pose',Math.abs(contact.progress-changed.progress)<.01,{contact,changed});
 await page.clock.runFor(50);const advanced=(await state(page)).active[0];
 check('Contact playback retains natural rate',Math.abs((advanced.progress-changed.progress)*clip.duration*1000-50)<22,{changed,advanced});
 await page.clock.runFor(1000);check('Candidate settles',(await state(page)).active.length===0);
 await page.screenshot({path:resolve(output,'desktop.jpg')});
 await page.locator('#motion-version').selectOption('3');await page.waitForURL('**motion=3');await page.waitForFunction(()=>window.__photoStudy?.inspect().ready);
 check('Original can be selected',(await state(page)).motion==='3' && (await state(page)).clips===3);
 await page.locator('#motion-version').selectOption('candidate');await page.waitForURL('**motion=candidate');await page.waitForFunction(()=>window.__photoStudy?.inspect().ready);
 check('Controls survive version switch',(await state(page)).fallSeconds===3 && (await state(page)).interval===20000);
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});await ready(mobile);
 await mobile.locator('#fall-seconds').fill('10');await mobile.locator('#drop-interval').fill('1');
 let earlyRetirement=false;
 for(let i=0;i<96;i++) {await mobile.clock.runFor(250);if((await state(mobile)).retiringInAir)earlyRetirement=true;await mobile.waitForTimeout(5);}
 check('Airborne photos are never marked for retirement',!earlyRetirement);
 s=await state(mobile);check('Multiple airborne photos supported',s.active.length>=8 && s.count<=22,s);
 check('No active photo retired early',s.active.every(p=>p.progress<1 && p.remaining>0),s);
 check('Phone panel fits',await mobile.locator('.photo-timing').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;}));
 await mobile.screenshot({path:resolve(output,'mobile-overlap.jpg')});
 const reduced=await browser.newPage({viewport:{width:320,height:844},reducedMotion:'reduce'});await ready(reduced);await reduced.clock.runFor(2500);
 check('Reduced motion remains available',(await state(reduced)).reduced && !(await state(reduced)).moving);
 check('No browser exceptions',errors.length===0,errors);
 console.log(JSON.stringify({passed:checks.length,errors},null,2));
}finally{await writeFile(resolve(output,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
