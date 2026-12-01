import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

const base = process.env.READING_BASE_URL || 'http://127.0.0.1:4321';
const out = resolve('test-results/mobile-washi-mid3');
await mkdir(out,{recursive:true});
const browser = await chromium.launch({channel:'msedge',headless:true});
const report = {checks:[],errors:[],limitations:['Installed Edge mobile-size emulation, not physical phone acceptance or native long-press testing.']};
function check(name,pass,detail) { report.checks.push({name,pass:Boolean(pass),detail}); if(!pass) throw Error(`${name}: ${JSON.stringify(detail)}`); }
const state = p => p.evaluate(()=>window.__mobileStudy.inspect());
try {
  const provenance = JSON.parse(await readFile(resolve('public/assets/study/mobile-washi-mid3/provenance.json'),'utf8'));
  check('chosen mid3 parameters retained',provenance.preset==='washi-mid3' && provenance.textureZoom===1.5 && provenance.normalStrength===.75);
  for(const width of [320,390,430]) {
    const context=await browser.newContext({viewport:{width,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
    const page=await context.newPage(), requests=[];
    page.on('pageerror',e=>report.errors.push(e.message));
    page.on('requestfailed',r=>report.errors.push(`${r.url()}: ${r.failure()?.errorText}`));
    page.on('request',r=>requests.push(r.url()));
    await page.goto(`${base}/mobile-washi-mid3/`);
    await page.waitForFunction(()=>document.documentElement.dataset.mobileReady==='true');
    await page.waitForLoadState('networkidle');
    for(const section of ['letters','elma']) {
      if((await state(page)).section!==section) {
        await page.locator('[data-menu-open]').click(); await page.locator(`[data-section="${section}"]`).click();
      }
      const s=await state(page);
      check(`${width}/${section}: full width without horizontal text overflow`,s.pages.every(p=>p.width===width && !p.overflow));
      check(`${width}/${section}: selected stock`,await page.locator('body').getAttribute('data-mobile-stock')==='washi-mid3');
      const css=await page.locator('.mobile-page').first().evaluate(e=>({grain:getComputedStyle(e).backgroundImage,size:getComputedStyle(e).backgroundSize.split(' ').map(parseFloat),light:getComputedStyle(e,'::before').backgroundImage,lightingSize:getComputedStyle(e,'::before').backgroundSize,font:getComputedStyle(e).fontSize}));
      check(`${width}/${section}: mid3 texture and separate illumination`,css.grain.includes('/mobile-washi-mid3/grain.webp') && css.light.includes('/mobile-washi-mid3/illumination.webp'));
      check(`${width}/${section}: fixed paper-grain scale`,Math.abs(css.size[0]-provenance.cssTilePixels.width)<.01 && Math.abs(css.size[1]-provenance.cssTilePixels.height)<.01 && css.lightingSize==='100% auto',css);
      check(`${width}/${section}: native 18px text and one article per original`,css.font==='18px' && await page.locator('canvas').count()===0 && await page.locator('.mobile-page').count()===s.pages.length);
      await page.screenshot({path:resolve(out,`${section}-${width}.png`)});
      const first=page.locator('.mobile-leaf').first();
      await first.evaluate(e=>{e.scrollTop=210;}); await page.waitForTimeout(80);
      const offset=(await state(page)).pages[0].scrollTop;
      check(`${width}/${section}: native vertical scroll keeps the original`,offset>0 && (await state(page)).current===0);
      check(`${width}/${section}: paper and controls retain scrolling phase`,await page.evaluate(value=>Math.abs(parseFloat(document.documentElement.style.getPropertyValue('--paper-offset'))-value)<1,offset));
      await first.evaluate(e=>{e.scrollTop=e.scrollHeight;}); await page.waitForTimeout(80);
      check(`${width}/${section}: long page does not stretch texture or turn page`,(await state(page)).current===0 && await first.locator('.mobile-page').evaluate(e=>Math.abs(parseFloat(getComputedStyle(e).backgroundSize)-385.7142857)<.01));
      if(width===390) await page.screenshot({path:resolve(out,`${section}-390-bottom.png`)});
      await page.locator('[data-next]').click(); await page.waitForTimeout(120);
      check(`${width}/${section}: next original still works`,(await state(page)).current===1);
      await page.locator('[data-prev]').click(); await page.waitForTimeout(120);
      check(`${width}/${section}: returning restores vertical position`,(await state(page)).current===0 && (await state(page)).pages[0].scrollTop>0);
    }
    check(`${width}: phone downloads no Three or 3D models`,!requests.some(r=>/three(?:\.module|\.core)|\/src\/scripts\/.*(?:reading-light|baked-paper-study)|\.(?:glb|gltf|exr)(?:\?|$)/i.test(r)),requests);
    await context.close();
  }
  const preview=await browser.newPage({viewport:{width:1200,height:1000}});
  await preview.goto(`${base}/mobile-washi-preview/`);
  for(const width of [320,390,430]) {
    await preview.locator('select').selectOption(String(width));
    const frame=preview.frames().find(f=>f.url().includes('/mobile-washi-mid3/'));
    await frame.waitForFunction(()=>document.documentElement.dataset.mobileReady==='true');
    check(`preview iframe ${width}: actual selected page`,await frame.evaluate(w=>innerWidth===w && document.body.dataset.mobileStock==='washi-mid3',width));
  }
  await preview.close();
  const original=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
  await original.goto(`${base}/mobile-study/`);
  await original.waitForFunction(()=>document.documentElement.dataset.mobileReady==='true');
  check('preserved mobile sample has no selected-stock attribute',await original.locator('body').getAttribute('data-mobile-stock')===null);
  const after=await original.screenshot({path:resolve(out,'original-after.png')});
  const before=await readFile(resolve(out,'original-before.png'));
  const a=await sharp(before).raw().toBuffer(), b=await sharp(after).raw().toBuffer();
  const difference=a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
  check('preserved sample pixels are unchanged',difference===0,difference);
  check('no browser errors',report.errors.length===0,report.errors);
  console.log(`${report.checks.length} mobile mid3 checks passed.`);
} finally {
  await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));
  await browser.close();
}
