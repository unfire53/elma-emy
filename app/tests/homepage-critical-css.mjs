import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { readFile } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
const root=resolve(process.env.STARTUP_ROOT||'dist-site');
await mkdir('test-results/startup',{recursive:true});
const prefix=process.env.STARTUP_PREFIX||'';
const base='http://127.0.0.1:4336'+prefix+'/';
const server=createServer(async(req,res)=>{try {
 const requestPath=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(prefix&&!requestPath.startsWith(prefix+'/')){res.writeHead(404).end();return;}
 const path=requestPath.slice(prefix.length);
 const file=resolve(root,'.'+path+(path.endsWith('/')?'index.html':''));
 if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
 res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp'})[extname(file)]||'application/octet-stream');res.end(await readFile(file));
}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(4336,'127.0.0.1',r));
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
for (const viewport of [{width:1440,height:960},{width:390,height:844}]) {
 const page=await browser.newPage({viewport});
 await page.route('**/*.js',r=>r.abort());
 let release;const gate=new Promise(r=>release=r);
 await page.route('**/*.css',async r=>{await gate;await r.continue();});
 await page.goto(base,{waitUntil:'domcontentloaded'});
 const measure=()=>page.evaluate(()=>[...document.querySelectorAll('.site-header,.site-header nav,.site-photo-tools,.site-photo-logo,.site-photo-entries')].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return [r.x,r.y,r.width,r.height,s.fontSize,s.opacity,s.display];}));
 const before=await measure();
 assert.equal(await page.locator('[data-photo-reset]').isDisabled(),true);
 assert.equal(await page.locator('.site-reader-tools').isVisible(),false);
 release();await page.waitForFunction(()=>document.querySelector('link[data-site-styles]').media==='all');
 assert.deepEqual(await measure(),before);
 await page.locator('[data-site-nav="letters"]').click();await page.waitForURL('**/site/letters/');
 console.log(`PASS delayed CSS, stable layout and native links: ${viewport.width}`);
 await page.close();
}
}finally{await browser.close();await new Promise(r=>server.close(r));}
