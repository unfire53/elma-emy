import { getPhotoStartup, takePhotoStartup } from './site-photo-startup';
import { sitePath } from '../lib/site-path';
import { applyLanguage, getLanguage, setLanguage, t } from './site-i18n';
import { createSiteReader, type SiteReader, type SiteSection } from './site-reader';
import type { Language, ReadingCatalog } from '../lib/reading';
import type { SiteScene } from './site-scene';
import { paperLayout, READING_OBJECT_SCALE, READING_ORIGIN_X } from './site-layout';
import { createPhotoSequence } from './site-photo-sequence';
import { siteTransitions } from './site-transitions';
import { mountDeskMusic } from './site-desk-music';

// Reading waits for its styles; the homepage can start preparing 3D immediately.
const stylesReady = Promise.all([...document.querySelectorAll<HTMLLinkElement>('link[data-site-styles]')].map(link =>
  link.sheet ? Promise.resolve() : new Promise<void>(resolve => {
    link.addEventListener('load', () => resolve(), { once: true });
    link.addEventListener('error', () => resolve(), { once: true });
  })
));

const canvas = document.querySelector<HTMLCanvasElement>('#site-canvas')!;
const status = document.querySelector<HTMLElement>('.site-status')!;
const dom = document.querySelector<HTMLElement>('.site-dom')!;
const dialogs = [...document.querySelectorAll<HTMLDialogElement>('dialog')];
mountDeskMusic();
const photoUiToggle = document.querySelector<HTMLButtonElement>('[data-photo-ui-toggle]');
const photoWelcome = document.getElementById('site-photo-welcome');
if (photoUiToggle && photoWelcome) {
  photoUiToggle.addEventListener('click', () => {
    photoWelcome.inert = !photoWelcome.inert;
    photoUiToggle.setAttribute('aria-expanded', String(!photoWelcome.inert));
  });
  photoUiToggle.hidden = false;
}
let section = document.body.dataset.siteSection as SiteSection | 'about';
let reader: SiteReader | undefined, scene: SiteScene | undefined;
let scenePromise: Promise<SiteScene | undefined> | undefined;
let generation = 0, routeLoading = false, failure = false;
// Reading stays in 2D; only photos lazily load the live scene.
const paper2d = import.meta.env.PUBLIC_RELEASE === 'true' || new URL(location.href).searchParams.get('renderer') !== '3d';
if (paper2d) document.body.dataset.siteRenderer = 'paper-2d';
const phone = () => innerWidth <= 760;
const siteBase = document.body.dataset.siteBase || sitePath('/site');
const siteLight = 'sunlit';
document.body.dataset.siteLight = siteLight;

const letterPropMedia = matchMedia('(min-width: 1000px) and (min-height: 560px) and (hover: hover) and (pointer: fine)');
let updateLetterProps: typeof import('./site-letter-props').placeLetterProps | undefined;
let loadingLetterProps = false;
function syncLetterProps() {
  const paper = !routeLoading && document.documentElement.dataset.siteReady === 'true' &&
    section === 'letters' && paper2d && letterPropMedia.matches &&
    document.body.dataset.siteView === 'overview' && reader?.active()
    ? dom.querySelector<HTMLElement>('.site-letter:not([hidden])') ?? undefined : undefined;
  if (updateLetterProps) { updateLetterProps(paper); return; }
  if (!paper || loadingLetterProps) return;
  loadingLetterProps = true;
  void import('./site-letter-props').then(module => {
    updateLetterProps = module.placeLetterProps;
    syncLetterProps();
  }).catch(() => { loadingLetterProps = false; });
}
window.addEventListener('site-scene-painted', syncLetterProps);
letterPropMedia.addEventListener('change', syncLetterProps);
new MutationObserver(syncLetterProps).observe(document.body, {attributes:true,attributeFilter:['data-site-section','data-site-view','data-site-routing']});
new MutationObserver(syncLetterProps).observe(document.documentElement, {attributes:true,attributeFilter:['data-site-ready']});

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
const catalogs = new Map<Language, Promise<ReadingCatalog>>();
let readerCatalog: ReadingCatalog | undefined;
function routeLanguage(url = new URL(location.href)): Language {
  const lang = url.searchParams.get('lang');
  return lang === 'en' || lang === 'ja' || lang === 'zh-CN' ? lang : getLanguage();
}
async function loadLanguage(language: Language) {
  let pending = catalogs.get(language);
  if (!pending) {
    pending = fetch(sitePath(`/api/reading/catalog/${language}.json`)).then(response => {
      if (!response.ok) throw new Error(t('正文暂未载入，请刷新重试'));
      return response.json() as Promise<ReadingCatalog>;
    }).then(data => {
      if (!readerCatalog) readerCatalog = data;
      else {
        const byId = new Map(data.entries.map(entry => [entry.id, entry]));
        for (const entry of readerCatalog.entries) Object.assign(entry.documents, byId.get(entry.id)!.documents);
        const originals = new Map(data.originals.map(original => [original.id, original]));
        for (const original of readerCatalog.originals) Object.assign(original.ranges, originals.get(original.id)!.ranges);
      }
      return readerCatalog;
    }).catch(error => { catalogs.delete(language); throw error; });
    catalogs.set(language, pending);
  }
  return pending;
}
async function getReader(language = routeLanguage()) {
  await stylesReady;
  const catalog = await loadLanguage(language);
  return reader ??= createSiteReader(catalog, changed, loadLanguage, url => { void navigate(url, true); });
}
async function prepareOpeningPhoto() {
  const startup=getPhotoStartup();
  if (!startup || section!=='photos') return;
  const image=new Image();image.crossOrigin='anonymous';image.src=startup.source;
  return { photos:startup.photos, sequence:startup.sequence, image, pose:startup.pose };
}
async function getScene(target: SiteSection | 'about' = section) {
  if ((paper2d && target !== 'photos') || failure) return undefined;
  const opening = !scenePromise && target === 'photos' ? prepareOpeningPhoto() : undefined;
  if (!scenePromise) scenePromise = import('./site-scene').then(module => module.createSiteScene(canvas as Parameters<typeof module.createSiteScene>[0],()=>reader,siteLight,opening)).then(value => {
    scene=value; return value;
  }).catch(error => { failure=true; console.warn('采用纸面阅读显示。',error); if (section === 'photos' || !paper2d) { canvas.hidden=true; document.body.dataset.siteRenderer='dom'; } return undefined; });
  return scenePromise;
}
async function prepareDestination(target: SiteSection | 'about', language = routeLanguage()) {
  if (target !== 'letters' && target !== 'elma') return;
  // Share the current-language request with clicks and direct reading routes.
  await Promise.all([getReader(language), phone() ? undefined : getScene(target).then(stage => stage?.prepareReading())]);
}
function warmDestination(target: SiteSection | 'about', language = routeLanguage()) {
  void prepareDestination(target, language).catch(() => { /* Navigation retries and reports failures. */ });
}
async function startPhotoScene(ticket: number) {
  const stage = await getScene('photos');
  if (ticket !== generation) {
    if (section !== 'photos' && paper2d) stage?.suspend();
    return;
  }
  if (stage) await stage.activate('photos');
  else {
    document.body.dataset.siteRenderer = 'dom';
    await startPhotoFallback();
  }
  if(ticket===generation)document.querySelector<HTMLButtonElement>('[data-photo-reset]')!.disabled=false;
}

async function navigate(url: URL, push = false) {
  if(sectionFrom(url)!=='photos')await stylesReady;
  if (import.meta.env.PUBLIC_RELEASE === 'true') url.searchParams.delete('renderer');
  else url.searchParams.set('renderer', paper2d ? '2d' : '3d');
  const ticket = ++generation;
  warmDestination(sectionFrom(url), routeLanguage(url));
  stopPhotoFallback();
  document.documentElement.dataset.siteReady='false';
  document.body.setAttribute('data-site-routing','');
  reader?.persist(); routeLoading=true;
  let ready=false;
  dialogs.forEach(d => d.close());
  siteTransitions.cancel();
  const enter = async () => {
    if(ticket!==generation)return;
    section = sectionFrom(url);
    document.body.dataset.siteRenderer = paper2d && section !== 'photos' ? 'paper-2d' : '3d';
    const requestedLanguage = url.searchParams.get('lang');
    if (requestedLanguage === 'zh-CN' || requestedLanguage === 'ja' || requestedLanguage === 'en') setLanguage(requestedLanguage);
    else applyLanguage(getLanguage());
    if (push) history.pushState(null,'',url);
    dom.querySelector<HTMLElement>('.site-diary-binding')!.hidden = true;
    document.body.dataset.siteSection=section; document.body.dataset.siteView='overview';
    const about=document.querySelector<HTMLElement>('#about-content');
    if(about)about.hidden=section!=='about';
    document.querySelectorAll<HTMLAnchorElement>('[data-site-nav]').forEach(link => {
      if(link.dataset.siteNav===section)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    status.hidden=true;
    window.scrollTo({top:0,behavior:'instant'});
    try {
      if(section==='about') {
        reader?.hide();scene?.suspend();canvas.hidden=true;
        document.querySelector<HTMLElement>('.site-scroll')!.style.height='0px';
        document.title=getLanguage()==='zh-CN'?'关于 · 音辞与 Elma':getLanguage()==='ja'?'このサイトについて · 音辞と Elma':'About · Letters and Elma';
      } else if(section==='photos') {
        reader?.hide(); document.title=`${t('照片')} · ${t('音辞')} & Elma`;
        void startPhotoScene(ticket).catch(error => {
          if (ticket !== generation) return;
          status.hidden=false;
          status.textContent=String(error);
        });
      } else {
        reader?.hide();
        if (paper2d) { scene?.suspend(); canvas.hidden=true; }
        const reading=await getReader(routeLanguage(url));if(ticket!==generation)return;
        reading.open(section,url);
        if(!phone()) {const stage=await getScene();if(ticket!==generation)return;if(stage)await stage.activate(section);}
        else { canvas.hidden=true; if(!paper2d)scene?.activate(section); }
        projectFallback();
      }
      if(ticket!==generation)return;
      ready=true;
      if(section!=='about'&&reader?.active()){const address=new URL(location.href);reader.address(address);history.replaceState(null,'',address);}
    }catch(error){if(ticket!==generation)return;routeLoading=false;status.hidden=false;status.textContent=error instanceof Error?error.message:t('暂未能展开纸页，请刷新重试。');console.error(error);}
  };
  await enter();
  if(ticket===generation){document.body.removeAttribute('data-site-routing');routeLoading=false;document.documentElement.dataset.siteReady=String(ready);if(ready)status.hidden=true;}
}
document.querySelectorAll<HTMLAnchorElement>("[data-site-nav], [data-photo-entry], #about-content footer a").forEach(link => {
  link.addEventListener('pointerenter', () => warmDestination(sectionFrom(new URL(link.href))), { passive: true });
  link.addEventListener('focus', () => warmDestination(sectionFrom(new URL(link.href))));
  link.addEventListener('click', event => {
    if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    if(document.querySelector<HTMLLinkElement>('link[data-site-styles]')?.media!=='all')return;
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
window.addEventListener('site-render-failed',()=>{failure=true;scene?.suspend();scene=undefined;if(section==='photos'){document.body.dataset.siteRenderer='dom';void startPhotoFallback();}else{if(!paper2d)document.body.dataset.siteRenderer='dom';projectFallback();}});

let fallbackTimer=0, fallbackGeneration=0, fallbackPhotos:{src:string}[]=[];
let fallbackSequence: ReturnType<typeof createPhotoSequence> | undefined;
function stopPhotoFallback() { ++fallbackGeneration; clearTimeout(fallbackTimer); }
async function startPhotoFallback(reset = true){
  stopPhotoFallback();
  const ticket=fallbackGeneration;
  canvas.hidden=true;
  const host=document.querySelector<HTMLElement>('.site-photo-fallback')!;
  if(!fallbackPhotos.length)fallbackPhotos=getPhotoStartup()?.photos ?? await fetch(sitePath('/assets/photos-study/manifest.json')).then(r=>r.json());
  if(ticket!==fallbackGeneration||section!=='photos')return;
  const startup=reset||!fallbackSequence ? takePhotoStartup() : undefined;
  let firstPose=startup?.pose;
  if(reset||!fallbackSequence){host.replaceChildren();delete document.documentElement.dataset.photoOpening;fallbackSequence=startup?.sequence ?? createPhotoSequence(fallbackPhotos.length,phone()?10:16,[0,1,2,4,5,6,7,8]);}
  const drop=async()=>{
    if(ticket!==fallbackGeneration||section!=='photos'||document.hidden)return;
    const pose=firstPose ?? fallbackSequence!.next();firstPose=undefined;
    const image=new Image();image.crossOrigin='anonymous';image.src=startup?.pose===pose ? startup.source : fallbackPhotos[pose.photo].src;image.alt='';
    image.style.left=`${12+Math.random()*48}%`;image.style.top=`${15+Math.random()*45}%`;image.style.transform=`rotate(${pose.turn*180/Math.PI}deg)`;
    try { await image.decode(); } catch { /* Continue the sequence if an image fails. */ }
    if(ticket!==fallbackGeneration||section!=='photos'||document.hidden)return;
    host.append(image);
    document.documentElement.dataset.photoOpening=host.querySelectorAll('img:not([data-retiring])').length>=5?'crowded':'started';
    const turn=pose.turn*180/Math.PI;
    image.animate([{opacity:0,transform:`translateY(-90px) rotate(${turn}deg)`},{opacity:1,transform:`translateY(0) rotate(${turn}deg)`}],{duration:900,easing:'ease-out'});
    const active=[...host.querySelectorAll<HTMLImageElement>('img:not([data-retiring])')];
    for(const old of active.slice(0,Math.max(0,active.length-(phone()?10:16)))){
      old.dataset.retiring='true';
      void old.animate([{opacity:1},{opacity:0}],{duration:1500,fill:'forwards'}).finished.then(()=>old.remove(),()=>old.remove());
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

// Keep background reading preparation off the first-photo startup path.
// Immediate clicks still share getReader/loadLanguage requests.
if (section === 'photos') window.addEventListener('site-photo-started', () => warmDestination('letters'), { once: true });
