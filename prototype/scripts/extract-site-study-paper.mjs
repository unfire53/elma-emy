import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
const out = resolve('../scenes/site-lighting/inputs');
const base = process.env.SITE_URL || 'http://127.0.0.1:4321';
await mkdir(out,{recursive:true});
const browser = await chromium.launch({channel:'msedge',headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});
  for (const {route,entry,assets} of [
    {route:'letters',entry:'06-26',assets:[['site-letter','letter']]},
    {route:'elma',entry:'elma-d0910b',assets:[['site-diary-0','elma-left'],['site-diary-1','elma-right']]},
  ]) {
    await page.goto(`${base}/site/${route}/?render=dom&entry=${entry}`);
    await page.waitForFunction(entry=>window.__site?.inspect().ready==='true'&&window.__site.inspect().reader?.entry===entry&&!document.querySelector('#site-canvas').contains(document.querySelector('.site-dom .site-paper')),entry);
    for (const [id,name] of assets) {
      const pageHeight = name==='letter'?1120:1000;
      await page.evaluate(({id,pageHeight})=>{
        document.querySelector('#blender-print')?.remove();
        const paper=document.getElementById(id).cloneNode(true);
        paper.id='blender-print';
        paper.hidden=false;
        paper.removeAttribute('style');
        paper.removeAttribute('drawable');
        const styles={position:'fixed',left:'0',top:'0',height:`${pageHeight}px`,width:'800px',zIndex:'999',transform:'none',backgroundImage:'none',boxShadow:'none'};
        for (const [property,value] of Object.entries(styles)) paper.style[property]=value;
        document.body.appendChild(paper);
      },{id,pageHeight});
      await page.setViewportSize({width:1440,height:1250});
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('#blender-print').screenshot({path:resolve(out,name+'.png')});
      await page.setViewportSize({width:1440,height:960});
    }
  }
} finally {await browser.close();}

