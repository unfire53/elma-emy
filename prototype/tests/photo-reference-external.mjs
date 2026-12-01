import {chromium} from 'playwright';import {mkdir,writeFile} from 'node:fs/promises';
const out='test-results/photos-study/reference-baseline/alex';await mkdir(out,{recursive:true});const b=await chromium.launch({headless:true,channel:'msedge'});
try{
 const p=await b.newPage({viewport:{width:1440,height:960}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('https://aco8ogren.github.io/#page-3',{waitUntil:'domcontentloaded',timeout:30000});await p.waitForLoadState('networkidle',{timeout:20000}).catch(()=>{});
 await p.waitForTimeout(2000);await p.screenshot({path:out+'/first.png'});await p.waitForTimeout(2000);await p.screenshot({path:out+'/second.png'});
 await writeFile(out+'/report.json',JSON.stringify({title:await p.title(),url:p.url(),canvases:await p.locator('canvas').count(),errors,body:(await p.locator('body').innerText()).slice(-1400)},null,2));
 console.log(JSON.stringify({title:await p.title(),canvases:await p.locator('canvas').count(),errors}));
}finally{await b.close();}
