import { sitePath } from '../lib/site-path';
import { applyLanguage, getLanguage, setLanguage, t } from './site-i18n';
import { createSiteReader, type SiteReader, type SiteSection } from './site-reader';
import type { ReadingCatalog } from '../lib/reading';
import type { SiteScene } from './site-scene';
import { deskLayout, paperLayout, READING_OBJECT_SCALE, READING_ORIGIN_X } from './site-layout';
import { createPhotoSequence } from './site-photo-sequence';
import { siteTransitions } from './site-transitions';

const canvas = document.querySelector<HTMLCanvasElement>('#site-canvas')!;
const status = document.querySelector<HTMLElement>('.site-status')!;
const dom = document.querySelector<HTMLElement>('.site-dom')!;
const dialogs = [...document.querySelectorAll<HTMLDialogElement>('dialog')];
let section = document.body.dataset.siteSection as SiteSection | 'about';
let reader: SiteReader | undefined, scene: SiteScene | undefined;
let catalogPromise: Promise<ReadingCatalog> | undefined, scenePromise: Promise<SiteScene | undefined> | undefined;
let generation = 0, routeLoading = false, failure = false;
// Reading stays in 2D; only photos lazily load the live scene.
const paper2d = import.meta.env.PUBLIC_RELEASE === 'true' || new URL(location.href).searchParams.get('renderer') !== '3d';
if (paper2d) document.body.dataset.siteRenderer = 'paper-2d';
const phone = () => innerWidth <= 760;
const siteBase = document.body.dataset.siteBase || sitePath('/site');
const siteLight = 'sunlit';
document.body.dataset.siteLight = siteLight;
function sectionFrom(url: URL): SiteSection | 'about' {
  const path = url.pathname.startsWith(`${siteBase}/`) ? url.pathname.slice(siteBase.length) : '';
  return path === '/about/' || path === '/about' ? 'about' : path === '/letters/' || path === '/letters' ? 'letters' : path === '/elma/' || path === '/elma' ? 'elma' : 'photos';
}
function projectFallback() {
  if (section==='about' || !reader?.active() || scene && !failure && !paper2d) return;
  const state = reader.state(); canvas.hidden = true;
  if (state.mobile) return;
  const papers = state.section === 'letters' ? [reader.papers[0]] : reader.papers.slice(1);
  const width = innerWidth, height = innerHeight;
  const layout=paperLayout(state.section,state.view,width,height);
  const fh=layout.height,scale=layout.scale;
  const binding = dom.querySelector<HTMLElement>('.site-diary-binding')!;
  binding.hidden = state.section !== 'elma';
  papers.forEach((paper,index) => {
    dom.append(paper);
    const center = state.section === 'letters' ? width/2 : width/2 + (index===0?-1:1)*.107*READING_OBJECT_SCALE/fh*height;
    const pageX = READING_ORIGIN_X + (state.section === 'letters' ? 0 : (index === 0 ? -.107 : .107)*READING_OBJECT_SCALE);
    const cameraX = state.cameraX ?? (READING_ORIGIN_X + (state.section === 'letters' ? 0 : (state.side === 0 ? -.107 : .107)*READING_OBJECT_SCALE));
    const left = state.view === 'reading' ? width/2 + (pageX-cameraX)/fh*height - 400*scale : center-400*scale;
    const top = layout.top-scrollY;
    paper.style.transform = `translate(${left}px,${top}px) scale(${scale})`;
    if (state.section === 'elma' && index === 0) binding.style.transform = paper.style.transform;
  });
  document.querySelector<HTMLElement>('.site-scroll')!.style.height = `${layout.scrollHeight}px`;
  requestAnimationFrame(()=>window.dispatchEvent(new Event('site-scene-painted')));
}
function changed(writeAddress = true) {
  scene?.refresh(); projectFallback();
  if (!routeLoading && writeAddress && reader?.active()) {
    const url = new URL(location.href);
    url.pathname = section === 'photos' ? `${siteBase}/` : `${siteBase}/${section}/`;
    url.hash = ''; url.searchParams.delete('offset');
    reader.address(url);
    if (url.href !== location.href) history.pushState(null,'',url);
  }
}
function updateDeskFallback(){
  if(phone())return;
  const frame=deskLayout(innerWidth,innerHeight);
  document.body.style.setProperty('--site-desk-width',`${1.6/frame.width*innerWidth}px`);
  document.body.style.setProperty('--site-desk-height',`${1.2/frame.height*innerHeight}px`);
  document.body.style.setProperty('--site-desk-x',`${innerWidth/2-(.8+frame.x)/frame.width*innerWidth}px`);
}
updateDeskFallback();window.addEventListener('resize',updateDeskFallback);
async function getReader() {
  if (reader) return reader;
  if (!catalogPromise) catalogPromise = fetch(sitePath('/api/reading/catalog.json')).then(response => {
    if (!response.ok) throw new Error(t('正文暂未载入，请刷新重试'));
    return response.json();
  }).catch(error => { catalogPromise=undefined; throw error; });
  const catalog = await catalogPromise;
  if (!reader) reader = createSiteReader(catalog,changed);
  return reader;
}
async function getScene(target: SiteSection | 'about' = section) {
  if ((paper2d && target !== 'photos') || failure) return undefined;
  if (!scenePromise) scenePromise = import('./site-scene').then(module => module.createSiteScene(canvas as Parameters<typeof module.createSiteScene>[0],()=>reader,siteLight)).then(value => {
    scene=value; return value;
  }).catch(error => { failure=true; console.warn('采用纸面阅读显示。',error); canvas.hidden=true; document.body.dataset.siteRenderer='dom'; return undefined; });
  return scenePromise;
}
async function prepareDestination(target: SiteSection | 'about') {
  if (target !== 'letters' && target !== 'elma') return;
  // Fetch the reader and build its scene resources concurrently, before fading out.
  await Promise.all([getReader(), phone() ? undefined : getScene(target).then(stage => stage?.prepareReading())]);
}
function warmDestination(target: SiteSection | 'about') {
  void prepareDestination(target).catch(() => { /* Navigation retries and reports failures. */ });
}
async function navigate(url: URL, push = false) {
  if (import.meta.env.PUBLIC_RELEASE === 'true') url.searchParams.delete('renderer');
  else url.searchParams.set('renderer', paper2d ? '2d' : '3d');
  const ticket = ++generation;
  warmDestination(sectionFrom(url));
  stopPhotoFallback();
  document.documentElement.dataset.siteReady='false';
  document.body.setAttribute('data-site-routing','');
  reader?.persist(); routeLoading=true;
  let ready=false;
  dialogs.forEach(d => d.close());
  await siteTransitions.run('route', async () => {
    if(ticket!==generation)return;
    section = sectionFrom(url);
    document.body.dataset.siteRenderer = paper2d && section !== 'photos' ? 'paper-2d' : '3d';
    const requestedLanguage = url.searchParams.get('lang');
    if (requestedLanguage === 'zh-CN' || requestedLanguage === 'ja' || requestedLanguage === 'en') setLanguage(requestedLanguage);
    else applyLanguage(getLanguage());
    if (push) history.pushState(null,'',url);
    document.body.dataset.siteSection=section; document.body.dataset.siteView='overview';
    const about=document.querySelector<HTMLElement>('#about-content');
    if(about)about.hidden=section!=='about';
    document.querySelectorAll<HTMLAnchorElement>('[data-site-nav]').forEach(link => {
      if(link.dataset.siteNav===section)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    status.hidden=section!=='photos';status.textContent=section==='photos'?t('正在铺开桌面…'):'';
    window.scrollTo({top:0,behavior:'instant'});
    try {
      if(section==='about') {
        reader?.hide();scene?.suspend();canvas.hidden=true;
        document.querySelector<HTMLElement>('.site-scroll')!.style.height='0px';
        document.title=getLanguage()==='zh-CN'?'关于 · 音辞与 Elma':getLanguage()==='ja'?'このサイトについて · 音辞と Elma':'About · Letters and Elma';
      } else if(section==='photos') {
        reader?.hide(); document.title=`${t('照片')} · ${t('音辞')} & Elma`;
        const stage=await getScene();if(ticket!==generation)return;
        if(stage)await stage.activate('photos');else {document.body.dataset.siteRenderer='dom';await startPhotoFallback();}
      } else {
        if (paper2d) { scene?.suspend(); canvas.hidden=true; }
        const reading=await getReader();if(ticket!==generation)return;
        await document.fonts.ready;
        if(ticket!==generation)return;
        reading.open(section,url);
        if(!phone()) {const stage=await getScene();if(ticket!==generation)return;if(stage)await stage.activate(section);}
        else { canvas.hidden=true; if(!paper2d)scene?.activate(section); }
        projectFallback();
      }
      if(ticket!==generation)return;
      ready=true;
      if(section!=='about'&&reader?.active()){const address=new URL(location.href);reader.address(address);history.replaceState(null,'',address);}
    }catch(error){if(ticket!==generation)return;routeLoading=false;status.hidden=false;status.textContent=error instanceof Error?error.message:t('暂未能展开纸页，请刷新重试。');console.error(error);}
  });
  if(ticket===generation){document.body.removeAttribute('data-site-routing');routeLoading=false;document.documentElement.dataset.siteReady=String(ready);if(ready)status.hidden=true;}
}
document.querySelectorAll<HTMLAnchorElement>("[data-site-nav], [data-photo-entry], #about-content footer a").forEach(link => {
  link.addEventListener('pointerenter', () => warmDestination(sectionFrom(new URL(link.href))), { passive: true });
  link.addEventListener('focus', () => warmDestination(sectionFrom(new URL(link.href))));
  link.addEventListener('click', event => {
    if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    void navigate(new URL(link.href), true);
  });
});
window.addEventListener('popstate',()=>void navigate(new URL(location.href)));
for(const dialog of dialogs){
  dialog.querySelector('[data-dialog-close]')?.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();});
}
let priorPhone=phone();
window.addEventListener('resize',()=>{
  if(priorPhone!==phone()){priorPhone=phone();if(section!=='photos')void navigate(new URL(location.href));}
  projectFallback();
});
window.addEventListener('scroll',projectFallback,{passive:true});
window.addEventListener('site-render-failed',()=>{failure=true;scene=undefined;document.body.dataset.siteRenderer='dom';if(section==='photos')void startPhotoFallback();else projectFallback();});

let fallbackTimer=0, fallbackGeneration=0, fallbackPhotos:{src:string}[]=[];
let fallbackSequence: ReturnType<typeof createPhotoSequence> | undefined;
function stopPhotoFallback() { ++fallbackGeneration; clearTimeout(fallbackTimer); }
async function startPhotoFallback(reset = true){
  stopPhotoFallback();
  const ticket=fallbackGeneration;
  canvas.hidden=true;
  const host=document.querySelector<HTMLElement>('.site-photo-fallback')!;
  if(!fallbackPhotos.length)fallbackPhotos=await fetch(sitePath('/assets/photos-study/manifest.json')).then(r=>r.json());
  if(ticket!==fallbackGeneration||section!=='photos')return;
  if(reset||!fallbackSequence){host.replaceChildren();delete document.documentElement.dataset.photoOpening;fallbackSequence=createPhotoSequence(fallbackPhotos.length,phone()?10:16,[0,1,2,4,5,6,7,8]);}
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const drop=async()=>{
    if(ticket!==fallbackGeneration||section!=='photos'||document.hidden)return;
    const pose=fallbackSequence!.next();
    const image=new Image();image.src=fallbackPhotos[pose.photo].src;image.alt='';
    image.style.left=`${12+Math.random()*48}%`;image.style.top=`${15+Math.random()*45}%`;image.style.transform=`rotate(${pose.turn*180/Math.PI}deg)`;
    try { await image.decode(); } catch { /* Continue the sequence if an image fails. */ }
    if(ticket!==fallbackGeneration||section!=='photos'||document.hidden)return;
    host.append(image);
    document.documentElement.dataset.photoOpening=host.querySelectorAll('img:not([data-retiring])').length>=5?'crowded':'started';
    image.animate(reduced?[{opacity:0},{opacity:1}]:[{opacity:0,translate:'0 -45px'},{opacity:1,translate:'0 0'}],{duration:reduced?0:900,easing:'ease-out'});
    const active=[...host.querySelectorAll<HTMLImageElement>('img:not([data-retiring])')];
    for(const old of active.slice(0,Math.max(0,active.length-(phone()?10:16)))){
      old.dataset.retiring='true';
      void old.animate([{opacity:1},{opacity:0}],{duration:reduced?0:1500,fill:'forwards'}).finished.then(()=>old.remove(),()=>old.remove());
    }
    fallbackTimer=window.setTimeout(()=>void drop(),fallbackSequence!.delay());
  };
  fallbackTimer=window.setTimeout(()=>void drop(),fallbackSequence.delay(!host.children.length));
}

document.querySelector<HTMLButtonElement>('[data-photo-reset]')?.addEventListener('click',async event=>{
  const button=event.currentTarget as HTMLButtonElement;
  if(section!=='photos')return;
  button.disabled=true;
  try { if(scene&&!failure)await scene.resetPhotos();else await startPhotoFallback(); }
  catch(error){console.warn('照片重置未能完成。',error);}
  finally { button.disabled=false; }
});
document.addEventListener('visibilitychange',()=>{stopPhotoFallback();if(!document.hidden&&(failure||!scene)&&section==='photos')void startPhotoFallback(false);});
window.addEventListener('pagehide',stopPhotoFallback);
Object.assign(window,{__site:{inspect:()=>({section,ready:document.documentElement.dataset.siteReady,reader:reader?.inspect(),scene:scene?.inspect(),fallback:failure,renderer:section==='photos'&&!failure?'3d':paper2d?'2d':'3d'}),navigate:(path:string)=>navigate(new URL(path,location.href),true)}});
void navigate(new URL(location.href));

// Warm the likely next section after the first photograph is ready to animate.
window.addEventListener('site-photo-started', () => {
  const warm = () => { if (!document.hidden && !routeLoading) warmDestination('letters'); };
  if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 1200 });
  else setTimeout(warm, 100);
}, { once: true });
