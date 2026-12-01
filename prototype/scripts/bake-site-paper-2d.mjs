import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const sharp=require('sharp');
const root=fileURLToPath(new URL('..',import.meta.url));
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:1800,height:1600},deviceScaleFactor:2});
 for(const section of ['letters','elma']){
  await page.goto(`${process.env.SITE_URL || 'http://127.0.0.1:4322'}/site/${section}/?renderer=3d&render=dom`);
  await page.waitForFunction(()=>window.__site?.inspect().ready==='true');
  await page.waitForTimeout(1500);
  const ids=section==='letters'?['site-letter']:['site-diary-0','site-diary-1'];
  const boxes=[];
  for(const id of ids) boxes.push(await page.locator('#'+id).boundingBox());
  await page.addStyleTag({content:'.site-dom,.site-header,.site-controls,.site-status{visibility:hidden!important}'});
  await mkdir(root+'/public/assets/site/paper-2d',{recursive:true});
  for(let i=0;i<ids.length;i++){
   const b=boxes[i]; if(!b||b.width<100)throw Error('Missing paper bounds');
   const png=await page.screenshot({clip:{x:b.x+1,y:b.y+1,width:b.width-2,height:b.height-2}});
   await sharp(png).resize(1600,section==='letters'?2240:2000).webp({quality:94}).toFile(root+'/public/assets/site/paper-2d/'+ids[i]+'.webp');
   console.log(ids[i],b);
  }
 }
}finally{await browser.close()}
