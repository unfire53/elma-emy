import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve('dist-site'), prefix='/elma-emy', port=4415;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.avif':'image/avif','.json':'application/json','.png':'image/png'};
const server=createServer(async(req,res)=>{try{
  const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(!path.startsWith(prefix+'/'))return res.writeHead(404).end();
  const file=resolve(root,'.'+path.slice(prefix.length)+(path.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+sep))return res.writeHead(403).end();
  res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
  res.end(await readFile(file));
}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(port,'127.0.0.1',r));
const base='http://127.0.0.1:'+port+prefix;
await mkdir('test-results/startup-flash',{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
  for(const viewport of [{width:1440,height:960},{width:390,height:844}]){
    const page=await browser.newPage({viewport});
    let unlock;const gate=new Promise(r=>unlock=r);
    await page.route('**/photo-sun.exr',async r=>{await gate;await r.continue();});
    try {
      await page.goto(base+'/',{waitUntil:'domcontentloaded'});
      await page.evaluate(()=>window.__siteDesk.ready());
      await page.waitForFunction(()=>!!window.__site);
      const canvas=page.locator('#site-canvas');
      assert.equal(await canvas.evaluate(e=>getComputedStyle(e).opacity),'0');
      assert.equal(await canvas.getAttribute('data-frame-ready'),null);
      await page.screenshot({path:'test-results/startup-flash/home-before-'+viewport.width+'.png'});
      unlock();
      await page.waitForFunction(()=>document.querySelector('#site-canvas').hasAttribute('data-frame-ready'));
      assert.equal(await canvas.evaluate(e=>getComputedStyle(e).opacity),'1');
      await page.waitForFunction(()=>window.__site.inspect().scene?.prints>0);
      await page.screenshot({path:'test-results/startup-flash/home-after-'+viewport.width+'.png'});
      console.log('PASS CSS desk remains visible until complete WebGL frame: '+viewport.width);
    }finally{unlock();await page.close();}
  }
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  let unlock;const gate=new Promise(r=>unlock=r);
  await page.route('**/api/reading/catalog/*.json',async r=>{await gate;await r.continue();});
  try{
    await page.goto(base+'/site/elma/',{waitUntil:'domcontentloaded'});
    assert.equal(await page.locator('.site-diary-binding').isVisible(),false);
    await page.screenshot({path:'test-results/startup-flash/elma-before.png'});
    unlock();
    await page.waitForFunction(()=>window.__site?.inspect().ready==='true');
    assert.equal(await page.locator('.site-diary-binding').isVisible(),true);
    assert.notEqual(await page.locator('.site-diary-binding').evaluate(e=>getComputedStyle(e).transform),'none');
    await page.screenshot({path:'test-results/startup-flash/elma-after.png'});
    console.log('PASS Elma binding appears only after projection');
  }finally{unlock();await page.close();}
}finally{await browser.close();await new Promise(r=>server.close(r));}
