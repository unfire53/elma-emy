import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const base=process.env.READING_BASE_URL||'http://127.0.0.1:4321', out=resolve('test-results/mobile-paper-tuning');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const report={checks:[],errors:[],contrast:{}};
function check(name,pass,detail){report.checks.push({name,pass:Boolean(pass),detail});if(!pass)throw Error(`${name}: ${JSON.stringify(detail)}`);}
try {
  for(const width of [320,390,430]) {
    const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
    const p=await context.newPage(), requests=[];
    p.on('pageerror',e=>report.errors.push(e.message));
    p.on('requestfailed',r=>report.errors.push(`${r.url()}: ${r.failure()?.errorText}`));
    p.on('request',r=>requests.push(r.url()));
    const ready=()=>p.waitForFunction(()=>document.documentElement.dataset.mobileReady==='true'&&document.body.dataset.paperTuningReady==='true');
    const state=()=>p.evaluate(()=>window.__mobilePaperTuning.inspect());
    const signature=()=>p.locator('.mobile-page').first().evaluate(e=>({width:e.offsetWidth,height:e.offsetHeight,text:e.textContent,font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight,paragraphs:[...e.querySelectorAll('.page-copy p')].map(p=>({text:p.textContent,top:p.offsetTop,height:p.offsetHeight}))}));
    await p.goto(`${base}/mobile-paper-tuning/`);await ready();
    check(`${width}: sliders visible`,await p.locator('input[type=range]').count()===2&&await p.locator('#mobile-paper-tuning').isVisible());
    check(`${width}: clear default and native text`,(await state()).depth===1.6&&(await state()).size===1.6&&await p.locator('canvas').count()===0);
    check(`${width}: no horizontal overflow`,await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
    const layout=JSON.stringify(await signature());
    await p.screenshot({path:resolve(out,`controls-${width}.png`)});
    await p.locator('[data-paper-preset=reference]').click();await ready();
    check(`${width}: original third-grade preset`,(await state()).size===1&&(await state()).renderedDepth===1);
    await p.locator('[data-paper-tuning-close]').click();
    check(`${width}: panel closes without reflow`,!await p.locator('#mobile-paper-tuning').isVisible()&&JSON.stringify(await signature())===layout);
    async function energy(){
      const image=await p.screenshot();
      const patch=sharp(image).extract({left:6,top:75,width:14,height:400}).greyscale();
      const a=await patch.clone().raw().toBuffer(),b=await patch.clone().blur(2).raw().toBuffer();
      return Math.sqrt(a.reduce((sum,v,i)=>sum+(v-b[i])**2,0)/a.length);
    }
    const low=await energy();
    await p.locator('[data-paper-tuning-open]').click();
    await p.locator('[data-paper-depth]').fill('5');await ready();
    await p.locator('[data-paper-tuning-close]').click();
    const high=await energy();report.contrast[width]={reference:low,depth5:high};
    check(`${width}: slider visibly increases grain`,high>low*2,{low,high});
    await p.locator('[data-paper-tuning-open]').click();
    await p.locator('[data-paper-size]').fill('2.4');
    const size=await p.locator('.mobile-page').first().evaluate(e=>getComputedStyle(e).backgroundSize.split(' ').map(parseFloat));
    check(`${width}: size slider preserves grain ratio`,Math.abs(size[0]-385.714285714*2.4)<.01&&Math.abs(size[1]-497.445124145*2.4)<.01,size);
    check(`${width}: controls never filter native text`,JSON.stringify(await signature())===layout&&await p.locator('.page-copy').first().evaluate(e=>getComputedStyle(e).filter==='none'));
    await p.locator('[data-paper-depth]').fill('7');
    await p.locator('[data-paper-depth]').fill('2');await ready();
    check(`${width}: fast changes show final value`,(await state()).renderedDepth===2);
    await p.waitForTimeout(220);await p.reload();await ready();
    check(`${width}: URL and local state restore`,(await state()).size===2.4&&(await state()).depth===2&&new URL(p.url()).searchParams.get('grainDepth')==='2.0');
    await p.goto(`${base}/mobile-paper-tuning/`);await ready();
    check(`${width}: remembered on fresh visit`,(await state()).size===2.4&&(await state()).depth===2);
    await p.locator('[data-paper-preset=strong]').click();await ready();
    await p.locator('[data-paper-tuning-close]').click();
    if(width===390)await p.screenshot({path:resolve(out,'strong-390.png')});
    const leaf=p.locator('.mobile-leaf').first();await leaf.evaluate(e=>{e.scrollTop=230;});await p.waitForTimeout(100);
    check(`${width}: native scrolling survives tuning`,(await p.evaluate(()=>window.__mobileStudy.inspect())).pages[0].scrollTop>0);
    await p.locator('[data-menu-open]').click();await p.locator('[data-section=elma]').click();
    check(`${width}: section changes retain chosen paper`,(await state()).size===2.2&&(await state()).renderedDepth===5&&await p.locator('.mobile-page').first().evaluate(e=>getComputedStyle(e).backgroundImage.startsWith('url("blob:')));
    check(`${width}: no runtime Three`,!requests.some(url=>/three(?:\.module|\.core)|\.(?:exr|glb)(?:\?|$)/i.test(url)),requests);
    if(width===390){
      const preserved=await context.newPage();
      await preserved.goto(`${base}/mobile-washi-mid3/`);await preserved.waitForFunction(()=>document.documentElement.dataset.mobileReady==='true');await preserved.waitForLoadState('networkidle');
      check('fixed third-grade page has no tuning controls',await preserved.locator('#mobile-paper-tuning').count()===0&&await preserved.locator('body').getAttribute('data-mobile-paper-tuning')===null);
      const after=await sharp(await preserved.screenshot({path:resolve(out,'preserved-mid3.png')})).raw().toBuffer(), before=await sharp(await readFile(resolve('test-results/mobile-washi-mid3/phone-preview.png'))).raw().toBuffer();
      check('fixed third-grade sample pixels preserved',after.equals(before));
      await preserved.close();
    }
    await context.close();
  }
  const preview=await browser.newPage({viewport:{width:1200,height:1000}});
  await preview.goto(`${base}/mobile-paper-tuning-preview/`);
  const frame=preview.frames().find(f=>f.url().includes('/mobile-paper-tuning/'));
  await frame.waitForFunction(()=>document.body.dataset.paperTuningReady==='true');
  check('desktop preview opens adjustable phone page',await frame.evaluate(()=>innerWidth===390&&Boolean(document.querySelector('[data-paper-depth]'))));
  check('no browser errors',report.errors.length===0,report.errors);
  console.log(`${report.checks.length} mobile paper tuning checks passed.`);
} finally {await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));await browser.close();}
