import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
const out=resolve('test-results/sunlit');await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const errors=[];
try{
  for(const light of ['sunlit','warm']){
    const page=await browser.newPage({viewport:{width:1440,height:960}});
    page.on('pageerror',e=>errors.push(light+': '+e.message));page.on('console',m=>{if(m.type()==='error')errors.push(light+': '+m.text());});
    const ready=()=>page.waitForFunction(()=>window.__site?.inspect().ready==='true'&&document.documentElement.dataset.siteSceneReady==='true',null,{timeout:60000});
    await page.goto(`http://127.0.0.1:4321/site/letters/?entry=06-26&light=${light}`);await ready();await page.waitForTimeout(1500);
    await page.screenshot({path:resolve(out,`${light}-letters.png`)});
    if(light==='sunlit'){
      await page.locator('[data-view]').click();await page.waitForTimeout(900);await page.screenshot({path:resolve(out,'sunlit-letters-close.png')});
    }
    await page.goto(`http://127.0.0.1:4321/site/elma/?light=${light}`);await ready();await page.waitForTimeout(1500);
    await page.screenshot({path:resolve(out,`${light}-elma.png`)});
    await page.goto(`http://127.0.0.1:4321/site/?light=${light}`);await ready();await page.waitForTimeout(9000);
    await page.screenshot({path:resolve(out,`${light}-photos.png`)});
    console.log(light, JSON.stringify(await page.evaluate(()=>({native:window.__site.inspect().nativeText,light:document.body.dataset.siteLight,url:location.search}))));
    await page.close();
  }
}finally{await browser.close();}
console.log('ERRORS',JSON.stringify(errors));
