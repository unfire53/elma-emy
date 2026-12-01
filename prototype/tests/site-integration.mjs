import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import sharp from 'sharp';

const base=process.env.SITE_URL || 'http://127.0.0.1:4321';
const output=resolve(process.env.SITE_OUTPUT || 'test-results/site-integration');await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const checks=[],errors=[],snapshots=[];
function check(name,pass,detail){checks.push({name,pass:Boolean(pass),detail});assert.ok(pass,`${name}: ${JSON.stringify(detail)}`);}
function sameWood(a,b){
 // Alpha blending can round an unchanged 8-bit background channel by one
 // level. Displaced wood grain exceeds this bound.
 return a.length===b.length&&a.every((value,i)=>Math.abs(value-b[i])<=1);
}
function watch(page){page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(`${m.text()} (${m.location().url})`);});}
const inspect=page=>page.evaluate(()=>window.__site.inspect());
async function settled(page,desktop=true){
 await page.waitForFunction(desktop=>window.__site?.inspect().ready==='true'&&document.querySelector('.site-status').hidden
  &&(!desktop||window.__site.inspect().scene?.section===window.__site.inspect().section),desktop);
 await page.waitForTimeout(100);
}
async function open(page,path,desktop=true){await page.evaluate(path=>window.__site.navigate(path),path);await settled(page,desktop);}
async function screenshot(page,name){const buffer=await page.screenshot({path:resolve(output,name+'.png')});return buffer;}
async function checkPaperPixels(page,name){
 const buffer=await screenshot(page,name);
 const {data,info}=await sharp(buffer).extract({left:220,top:240,width:900,height:550}).removeAlpha().raw().toBuffer({resolveWithObject:true});
 let dark=0;for(let i=0;i<data.length;i+=info.channels)if(data[i]<15&&data[i+1]<15&&data[i+2]<15)dark++;
 check(`${name}: enlarged paper is fully drawn`,dark/(info.width*info.height)<.002,{blackFraction:dark/(info.width*info.height)});
}
async function selectText(page,selector){
 const points=await page.locator(selector).evaluateAll(paragraphs=>{
  // Looking closer preserves the user's view centre; select a visible line.
  for(const p of paragraphs){
   const n=p.firstChild;if(!n)continue;
   for(let offset=0;offset+10<n.length;offset++){
    const r=document.createRange();r.setStart(n,offset);r.setEnd(n,offset+1);const a=r.getBoundingClientRect();
    r.setStart(n,offset+9);r.setEnd(n,offset+10);const b=r.getBoundingClientRect();
    if(a.left>30&&b.right<innerWidth-30&&a.top>100&&b.bottom<innerHeight-100&&Math.abs(a.top-b.top)<3)
     return {a:{x:a.left+1,y:a.top+a.height/2},b:{x:b.right-1,y:b.top+b.height/2}};
   }
  }
  throw Error('No visible text range found for native selection');
 });
 await page.mouse.move(points.a.x,points.a.y);await page.mouse.down();await page.mouse.move(points.b.x,points.b.y,{steps:12});await page.mouse.up();
 return page.evaluate(()=>getSelection()?.toString());
}
let active;
try{
 const context=await browser.newContext({viewport:{width:1440,height:960},reducedMotion:'reduce'});
 const page=active=await context.newPage();watch(page);
 await page.goto(base+'/site/');await settled(page);
 await page.waitForFunction(()=>window.__site.inspect().scene.prints>=1);
 const first=await inspect(page);snapshots.push(first);
 const photosSession=first.scene.photoSession;
 check('eight selected fall clips',JSON.stringify(first.scene.clips)==='[0,1,2,4,5,6,7,8]');
 check('photo physical width is 21 cm',first.scene.photoWidths.every(v=>v===.21));
 check('photos show no cup or flower',!first.scene.propsVisible);
 check('desktop desk restores the Blender 82 cm reference field',Math.abs(first.scene.sharedWidth-.82)<.000001);
 const deskCrops=[];
 for(const section of ['letters','elma','photos']){
  await page.locator(`[data-site-nav="${section}"]`).click();await settled(page);
  const s=await inspect(page);snapshots.push(s);
  check(`${section}: renderer survives navigation`,s.scene.sceneId===first.scene.sceneId);
  check(`${section}: desktop reference dimensions are retained`,s.scene.sharedHeight===first.scene.sharedHeight&&s.scene.sharedWidth===first.scene.sharedWidth
   &&JSON.stringify(s.scene.deskCamera)===JSON.stringify(first.scene.deskCamera)&&JSON.stringify(s.scene.deskOffset)==='[0,0]');
  if(section!=='photos'){
   const height=(section==='letters'?.294:.276)/s.scene.contentHeight*960;
   check(`${section}: complete paper fits shared physical overview`,height>0&&height<=800,height);
   check(`${section}: no cup or flower`,!s.scene.propsVisible);
   check(`${section}: overview needs no vertical scroll`,await page.evaluate(()=>document.documentElement.scrollHeight===innerHeight));
  }else check('returning to photos hides loaded props',!s.scene.propsVisible);
  const buffer=await screenshot(page,section);
  deskCrops.push(await sharp(buffer).extract({left:5,top:220,width:70,height:500}).raw().toBuffer());
 }
 check('photo-page wood crop stays fixed across sections',deskCrops.every(v=>sameWood(v,deskCrops[0])));
 check('all paper widths match photo width',(await inspect(page)).scene.paperWidths.every(v=>v===.21));
 await open(page,'/site/letters/?entry=06-26');
 const wood=await sharp(await page.screenshot()).extract({left:5,top:220,width:70,height:500}).raw().toBuffer();
 await page.mouse.wheel(0,530);await page.waitForTimeout(250);
 check('complete default letter stays inside the viewport',await page.evaluate(()=>scrollY===0));
 await page.locator('[data-view]').click();await page.waitForTimeout(200);
 const closeWood=await sharp(await page.screenshot()).extract({left:5,top:220,width:70,height:500}).raw().toBuffer();
 check('wood magnifies with the camera',!sameWood(wood,closeWood));
 check('near read uses native text',Boolean((await inspect(page)).scene.nativeText));
 check('native paper has no stale DOM projection',await page.locator('#site-letter').evaluate(e=>!e.style.transform));
 await checkPaperPixels(page,'letter-close');
 check('native mouse drag selects rendered words',Boolean(await selectText(page,'#site-letter [data-block]')));
 check('drag selection stays in reading view',(await inspect(page)).reader.view==='reading');
 await page.evaluate(()=>getSelection()?.removeAllRanges());
 await page.mouse.wheel(0,530);await page.waitForTimeout(300);
 const scrolledWood=await sharp(await page.screenshot()).extract({left:5,top:220,width:70,height:500}).raw().toBuffer();
 check('wood follows vertical camera movement',!sameWood(closeWood,scrolledWood));
 const anchor=(await inspect(page)).reader.anchor;
 check('reading scroll follows a semantic source anchor',Boolean(anchor.blockId)&&anchor.offset>0,anchor);
 await page.reload();await settled(page);await page.waitForFunction(()=>!window.__site.inspect().reader.restoring);await page.waitForTimeout(100);
 const restored=await inspect(page);
 check('refresh resumes the same paragraph',(restored.reader.anchor.blockId===anchor.blockId),{before:anchor,after:restored.reader.anchor});
 check('refresh resumes near the saved character',Math.abs(restored.reader.anchor.offset-anchor.offset)<45,{before:anchor,after:restored.reader.anchor});
 await page.keyboard.press('Escape');await page.waitForTimeout(100);
 check('Escape returns to fixed overview',(await inspect(page)).reader.view==='overview');
 await page.locator('[data-scan-open]').click();
 await page.locator('.site-scan img').evaluate(img=>img.decode());
 check('verified pages open complete scans',await page.locator('.site-scan').evaluate(d=>d.open));
 await page.locator('.site-scan [data-dialog-close]').click();
 const catalog=await (await page.request.get(base+'/api/reading/catalog.json')).json();
 check('catalog includes all 78 entries and 234 documents',catalog.entries.length===78&&catalog.entries.every(e=>Object.keys(e.documents).length===3));
 // Reconstruct representative desktop documents from their displayed spans,
 // including every verified mapping and both pending formats, in all languages.
 const samples=[...catalog.entries.filter(e=>e.originalMapping==='verified'),
  ...['letters','elma'].map(section=>catalog.entries.find(e=>e.section===section&&e.originalMapping==='pending')).filter(Boolean)];
 for(const entry of samples)for(const language of ['zh-CN','ja','en']){
  await open(page,`/site/${entry.section}/?entry=${entry.id}&lang=${language}`);
  // Explicitly start at the first frame even if a previous test left a bookmark.
  while((await inspect(page)).reader.frame>0){await page.locator('[data-prev]').click();}
  const frames=(await inspect(page)).reader.frames,fragments=[];
  for(let i=0;i<frames;i++){
   const spans=await page.locator('#site-canvas article:not([hidden]) [data-block]').evaluateAll(nodes=>nodes.map(p=>({id:p.dataset.block,start:+p.dataset.start,end:+p.dataset.end,text:p.textContent})));
   fragments.push(...spans);
   const overflow=await page.locator('#site-canvas article:not([hidden])').evaluateAll(nodes=>nodes.some(p=>p.scrollHeight>p.clientHeight+1));
   check(`${entry.id}/${language}/${i}: fixed paper fits text`,!overflow);
   if(i<frames-1)await page.locator('[data-next]').click();
  }
  const source=entry.documents[language].blocks;
  for(const block of source){const parts=fragments.filter(p=>p.id===block.id).sort((a,b)=>a.start-b.start);
   assert.equal(parts.map(p=>p.text).join(''),block.text,`desktop ${entry.id}/${language}/${block.id}`);
   let end=block.start;for(const part of parts){assert.equal(part.start,end);assert.equal(part.end-part.start,part.text.length);end=part.end;}assert.equal(end,block.end);
  }
  check(`${entry.id}/${language}: all text appears exactly once`,fragments.every(f=>source.some(b=>b.id===f.id)));
 }
 await open(page,'/site/elma/?entry=elma-m01');
 await page.locator('[data-view]').click();await page.waitForTimeout(150);await checkPaperPixels(page,'diary-close');
 // This saved continuation may contain only two lines; scroll to its text
 // before checking selection after the centre-preserving close-up.
 await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(100);
 check('diary native drag selects words',Boolean(await selectText(page,'#site-diary-0 [data-block]')));
 await page.evaluate(()=>getSelection()?.removeAllRanges());
 await page.keyboard.press('Escape');
 // A physical click on the right leaf must focus that leaf.
 await page.locator('#site-diary-1').click({position:{x:350,y:450}});await page.waitForTimeout(100);
 check('right leaf click focuses the right page',(await inspect(page)).reader.side===1&&(await inspect(page)).reader.view==='reading');
 await page.keyboard.press('Escape');
 await page.goto(base+'/site/about/');
 await page.locator('[data-language]').selectOption('en');
 check('about page switches interface language',await page.locator('#about-content h1').textContent()==='About this little archive');
 await page.locator('nav a[href="/site/elma/"]').click();await settled(page);
 check('language selection persists and changes the canonical document',(await inspect(page)).reader.language==='en');
 check('reading controls use selected language',await page.locator('[data-menu-open]').textContent()==='Contents');
 await page.locator('[data-menu-open]').click();await page.locator('[data-font-size]').selectOption('32');
 check('larger type is applied',await page.locator('#site-diary-0').evaluate(e=>getComputedStyle(e).fontSize==='32px'));
 await page.locator('[data-menu-open]').click();await page.locator('[data-search]').fill('god');
 await page.locator('.site-search-results a').first().click();await page.waitForTimeout(200);
 check('search navigates to a source block in reading view',(await inspect(page)).reader.view==='reading');
 await screenshot(page,'search');
 await page.locator('[data-site-nav="photos"]').click();await settled(page);
 const photoReturn=await inspect(page);
 check('returning to photos starts a fresh shuffled session',photoReturn.scene.photoSession!==photosSession&&photoReturn.scene.photoOrder.length===photoReturn.scene.photos.length,{photosSession,photoReturn});
 await page.locator('[data-site-nav="letters"]').click();await settled(page);
 const pause=(await inspect(page)).scene.sequence;await page.waitForTimeout(7500);
 check('fall timer is paused while reading',(await inspect(page)).scene.sequence===pause);
 await page.setViewportSize({width:390,height:844});await settled(page,false);
 check('desktop to mobile keeps finite scene dimensions',Number.isFinite((await inspect(page)).scene.sharedWidth));
 await page.setViewportSize({width:1440,height:960});await settled(page);
 check('mobile to desktop restores native paper host',await page.locator('#site-letter').evaluate(e=>e.parentElement.tagName==='CANVAS'&&!e.style.transform));
 await context.close();
 // This exhaustive pass verifies text/layout; motion has its own focused suite.
 const mobileContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const mobile=active=await mobileContext.newPage();watch(mobile);
 const requests=[];mobile.on('request',r=>requests.push(r.url()));
 await mobile.goto(base+'/site/letters/?entry=06-26');await settled(mobile,false);
 check('fresh phone reading does not load Three or scene textures',!requests.some(u=>u.includes('site-scene')||u.includes('three')||u.includes('/assets/site/')));
 for(const entry of catalog.entries)for(const language of ['zh-CN','ja','en']){
  await open(mobile,`/site/${entry.section}/?entry=${entry.id}&lang=${language}`,false);
  while((await inspect(mobile)).reader.unit>0)await mobile.locator('[data-prev]').click();
  const units=(await inspect(mobile)).reader.units,spans=[];
  for(let i=0;i<units.length;i++){
   spans.push(...await mobile.locator('.site-dom [data-block]').evaluateAll(nodes=>nodes.map(p=>({id:p.dataset.block,text:p.textContent,start:+p.dataset.start,end:+p.dataset.end}))));
   if(i<units.length-1)await mobile.locator('[data-next]').click();
  }
  const blocks=entry.documents[language].blocks;
  for(const block of blocks)assert.equal(spans.filter(s=>s.id===block.id).map(s=>s.text).join(''),block.text,`phone ${entry.id}/${language}/${block.id}`);
  check(`${entry.id}/${language}: phone preserves complete source text`,spans.every(s=>blocks.some(b=>b.id===s.id)));
  if(entry.originalMapping==='pending')check(`${entry.id}/${language}: unverified originals are not invented`,units.length===1&&!(await inspect(mobile)).reader.verified);
 }
 await open(mobile,'/site/letters/?entry=06-26&lang=zh-CN',false);
 await mobile.locator('.site-dom').evaluate(e=>e.scrollTop=700);await mobile.waitForTimeout(250);
 const phoneAnchor=(await inspect(mobile)).reader.anchor;
 await mobile.reload();await settled(mobile,false);await mobile.waitForTimeout(150);
 check('phone refresh resumes paragraph',(await inspect(mobile)).reader.anchor.blockId===phoneAnchor.blockId);
 await screenshot(mobile,'phone');
 await mobile.locator('[data-menu-open]').click();await mobile.locator('[data-mobile-scan-open]').click();
 await mobile.locator('.site-scan img').evaluate(img=>img.decode());
 check('phone opens original scans from the reading menu',await mobile.locator('.site-scan').evaluate(d=>d.open));
 await mobile.locator('.site-scan [data-dialog-close]').click();
 check('closing a phone scan keeps the source position',(await inspect(mobile)).reader.anchor.blockId===phoneAnchor.blockId);
 await open(mobile,'/site/elma/?entry=elma-m07&lang=zh-CN&leaf=elma-p050',false);
 await mobile.evaluate(()=>{
  window.__siteGesture=[];
  for(const type of ['touchstart','touchmove','touchend','touchcancel'])document.addEventListener(type,e=>window.__siteGesture.push({type,target:e.target.tagName,scale:visualViewport.scale,selection:getSelection()?.toString(),x:e.changedTouches[0]?.clientX,y:e.changedTouches[0]?.clientY}),{capture:true});
 });
 const cdp=await mobileContext.newCDPSession(mobile);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:310,y:380}]});
 for(const x of [260,210,160,110,60]){await mobile.waitForTimeout(40);await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:380}]});}
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await mobile.waitForTimeout(100);
 check('horizontal swipe changes one verified original',(await inspect(mobile)).reader.original==='elma-p051',{reader:(await inspect(mobile)).reader,events:await mobile.evaluate(()=>window.__siteGesture)});
 await open(mobile,'/site/elma/?entry=elma-d0827b&lang=zh-CN&leaf=elma-p085',false);
 check('verified blank original stays blank',await mobile.locator('.site-dom [data-block]').count()===0&&(await inspect(mobile)).reader.original==='elma-p085');
 await screenshot(mobile,'phone-blank');
 for(const width of [320,430]){await mobile.setViewportSize({width,height:844});await mobile.waitForTimeout(100);
  check(`phone ${width}px has no horizontal overflow`,await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.site-dom').scrollWidth<=innerWidth));}
 await mobileContext.close();
 const fallback=active=await browser.newPage({viewport:{width:1440,height:960}});watch(fallback);
 await fallback.goto(base+'/site/letters/?entry=06-26&render=dom');await settled(fallback);
 check('DOM fallback keeps readable selectable text',!(await inspect(fallback)).scene.nativeText&&await fallback.locator('#site-letter').evaluate(e=>e.parentElement.classList.contains('site-dom')));
 await fallback.locator('[data-view]').click();await fallback.waitForTimeout(100);await screenshot(fallback,'fallback');
 check('no runtime or resource errors',errors.length===0,errors);
 console.log(JSON.stringify({passed:checks.length,output}));
}catch(error){if(active&&!active.isClosed())await active.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});throw error;}
finally{await writeFile(resolve(output,'report.json'),JSON.stringify({checks,errors,snapshots},null,2));await browser.close();}
