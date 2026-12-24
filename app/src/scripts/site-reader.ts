import { sitePath } from '../lib/site-path';
import { creditText, entryLabel, getLanguage, setLanguage, t } from './site-i18n';
import { composeFrames, getOriginalBlocks, paginateBlocks, searchCatalog, languageFrom,
  type Language, type ReadingCatalog, type ReadingEntry, type SourceAnchor, type TextSpan } from '../lib/reading';
import { focusPaper, paperLayout } from './site-layout';
import { siteTransitions } from './site-transitions';
import { restoreSourceAnchor, browserStorage } from './reading-position-adapter';

export type SiteSection = 'photos' | 'letters' | 'elma';
export interface SiteUnit {
  id: string; entryId: string; spread: string; side: 'left' | 'right'; pageNumber: string;
  verified: boolean; quiet: boolean; blank: boolean; faded: boolean; scan: string | null; blocks: TextSpan[];
}
export interface SitePiece { unit: SiteUnit; blocks: TextSpan[]; part: number; parts: number }
export interface SiteFrame { pieces: (SitePiece | null)[] }
export interface SiteReadingState {
  section: 'letters' | 'elma'; entry: ReadingEntry; language: Language; frame: number; frames: SiteFrame[];
  units: SiteUnit[]; unit: number; side: number; view: 'overview' | 'reading'; mobile: boolean; cameraX?: number;
}
interface Saved { entry: string; language: Language; anchor: SourceAnchor; frame: number; unit: number; side: number; view: 'overview' | 'reading'; scroll: number; font: number }
const letters = document.querySelector<HTMLElement>('#site-letter')!;
const diary = [0, 1].map(i => document.querySelector<HTMLElement>(`#site-diary-${i}`)!);
const allPapers = [letters, ...diary];
const container = document.querySelector<HTMLElement>('.site-dom')!;
const menu = document.querySelector<HTMLDialogElement>('.site-menu')!;
const scan = document.querySelector<HTMLDialogElement>('.site-scan');
const fontSelect = document.querySelector<HTMLSelectElement>('[data-font-size]')!;
const languageSelect = document.querySelector<HTMLSelectElement>('[data-reader-language]');
const directory = document.querySelector<HTMLElement>('.site-directory')!;
const search = document.querySelector<HTMLInputElement>('[data-search]')!;
const results = document.querySelector<HTMLElement>('.site-search-results')!;
const source = document.querySelector<HTMLElement>('[data-source]')!;
const counter = document.querySelector<HTMLOutputElement>('[data-counter]')!;
const prev = document.querySelector<HTMLButtonElement>('[data-prev]')!;
const next = document.querySelector<HTMLButtonElement>('[data-next]')!;
const viewButton = document.querySelector<HTMLButtonElement>('[data-view]')!;
const rightViewButton = document.querySelector<HTMLButtonElement>('[data-view-right]')!;
const scanButton = document.querySelector<HTMLButtonElement>('[data-scan-open]')!;
const mobileScanButton = document.querySelector<HTMLButtonElement>('[data-mobile-scan-open]')!;
const isMobile = () => matchMedia('(max-width:760px)').matches;
const siteBase = document.body.dataset.siteBase || sitePath('/site');
const uiStudy = document.body.hasAttribute('data-ui-study');
const savedKey = (section: string) => `elma-emy:${uiStudy ? 'ui-study' : 'site'}:${section}:v1`;
function readSaved(section: string, entry?: string, language?: Language): Saved | null {
  try {
    const value=JSON.parse(browserStorage.getItem(entry && language ? `${savedKey(section)}:${entry}:${language}` : savedKey(section)) || 'null');
    return value && typeof value.entry==='string' && value.anchor && typeof value.anchor.offset==='number' ? value : null;
  } catch { return null; }
}
function fillCopy(article: HTMLElement, blocks: readonly TextSpan[], faded = false) {
  const copy = article.querySelector<HTMLElement>('[data-sample-copy]')!;
  copy.replaceChildren(...blocks.map((block, index) => {
    const p = document.createElement('p'); p.textContent = block.text;
    p.dataset.block = block.id; p.dataset.start = String(block.start); p.dataset.end = String(block.end); p.dataset.blockStart = String(block.sourceStart);
    p.dataset.continuation = String(block.start > block.sourceStart);
    if (faded && index === blocks.length - 1) p.classList.add('site-faded');
    return p;
  }));
}
export function createSiteReader(catalog: ReadingCatalog, changed: (writeAddress?: boolean) => void, loadLanguage: (language: Language) => Promise<ReadingCatalog>, navigateStory?: (url: URL) => void) {
  let state: SiteReadingState;
  let active = false, painting = false, font = 24;
  let renderGeneration = 0, languageGeneration = 0;
  let pendingAnchor: SourceAnchor | undefined;
  let pendingViewPersist = false;
  const cache = new Map<string, SiteFrame[]>();

  const storyFrame = !uiStudy && navigateStory ? document.createElement('iframe') : null;
  let storyReady = false, storyFocusSearch = false, storyClosing = false;
  let storyWarmTimer: ReturnType<typeof setTimeout> | undefined;
  let storyMotion = 0, storyCloseTimer: ReturnType<typeof setTimeout> | undefined;
  if (storyFrame) {
    storyFrame.className = 'site-story-frame'; storyFrame.title = 'Emy / Elma — reading directory'; storyFrame.hidden = true;
    menu.append(storyFrame);
  }
  function warmStory() {
    if (!active || !storyFrame || storyFrame.getAttribute('src') || document.hidden) return;
    storyFrame.src=sitePath('/assets/site/story-directory/index.html');
  }
  function scheduleStoryWarm() {
    if (!storyFrame || storyFrame.getAttribute('src') || storyWarmTimer) return;
    storyWarmTimer=setTimeout(()=>{
      storyWarmTimer=undefined;
      if ('requestIdleCallback' in window) window.requestIdleCallback(warmStory,{timeout:1200});
      else warmStory();
    },650);
  }
  function storySend(kind: string, payload: Record<string, unknown> = {}) {
    if (storyFrame?.contentWindow && menu.open && menu.hasAttribute('data-story-mode'))
      storyFrame.contentWindow.postMessage({scope:'elma-story-directory',kind,...payload},location.origin);
  }
  function storySync() {
    if (!active || !storyReady) return;
    storySend('init',{font,language:state.language,entry:state.entry.id,focusSearch:storyFocusSearch});
    storyFocusSearch=false;
  }
  const reducedStoryMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function revealStory() {
    const ticket = ++storyMotion;
    const reveal = () => {
      if(ticket === storyMotion && menu.open && menu.hasAttribute('data-story-mode') && !storyClosing)
        menu.setAttribute('data-story-visible','');
    };
    if(reducedStoryMotion()) reveal();
    else requestAnimationFrame(()=>requestAnimationFrame(reveal));
  }
  function resetStoryMotion() {
    ++storyMotion;
    clearTimeout(storyCloseTimer);
    storyCloseTimer=undefined;
    storyClosing=false;
    menu.removeAttribute('data-story-visible');
    menu.removeAttribute('data-story-mode');
    menu.removeAttribute('data-story-dim');
    if(storyFrame) {
      storyFrame.contentWindow?.postMessage({scope:'elma-story-directory',kind:'suspend'},location.origin);
      storyFrame.hidden=true;
    }
  }
  function closeStory(after?:()=>void) {
    if(!menu.open||storyClosing)return;
    ++storyMotion;
    storyClosing=true;
    const visible=menu.hasAttribute('data-story-visible');
    storySend('suspend');
    menu.removeAttribute('data-story-visible');
    menu.removeAttribute('data-story-dim');
    const finish=()=>{
      if(!storyClosing)return;
      menu.close();
      resetStoryMotion();
      after?.();
    };
    if(!visible||reducedStoryMotion())finish();
    else storyCloseTimer=setTimeout(finish,290);
  }
  function showLegacyMenu() {
    resetStoryMotion();
    requestAnimationFrame(()=>menu.querySelector<HTMLElement>('[data-dialog-close]')?.focus());
  }
  menu.addEventListener('close',()=>{if(!menu.open)resetStoryMotion();});
  menu.addEventListener('cancel',event=>{
    if(menu.hasAttribute('data-story-mode')){event.preventDefault();closeStory();}
  });
  window.addEventListener('message',event=>{
    if(!storyFrame||event.source!==storyFrame.contentWindow||event.origin!==location.origin)return;
    const data=event.data;
    if(!data||data.scope!=='elma-story-directory')return;
    if(data.kind==='ready'){
      storyReady=true;
      if(active&&menu.open&&menu.hasAttribute('data-story-mode')&&!storyClosing){storySync();revealStory();}
      return;
    }
    if(!active||!menu.open||!menu.hasAttribute('data-story-mode'))return;
    if(data.kind==='close'){closeStory();return}
    if(storyClosing)return;
    if(data.kind==='legacy'){showLegacyMenu();return}
    if(data.kind==='font'&&[24,28,32].includes(data.font)){applyFont(data.font,false);return}
    if(data.kind==='language'&&languageSelect&&['zh-CN','ja','en'].includes(data.language)){
      if(data.language!==state.language){languageSelect.value=data.language;languageSelect.dispatchEvent(new Event('change'))}return
    }
    if(data.kind==='search'&&typeof data.query==='string'&&data.query.length<=150&&Number.isInteger(data.id)&&['zh-CN','ja','en'].includes(data.language)){
      const language=data.language as Language,query=data.query,id=data.id;
      void loadLanguage(language).then(()=>{
        if(!active||!menu.open)return;
        const hits=searchCatalog(catalog,query,{language,limit:40}).map(hit=>{
          const entry=catalog.entries.find(e=>e.id===hit.entryId)!;
          const href=new URL(siteBase+'/'+entry.section+'/',location.origin);href.searchParams.set('entry',entry.id);href.searchParams.set('lang',language);href.searchParams.set('offset',String(hit.offset));href.hash=encodeURIComponent(hit.blockId);
          return {entryId:hit.entryId,label:entryLabel(hit.label,language),href:href.href,excerpt:hit.excerpt};
        });
        storySend('results',{id,language,hits});
      }).catch(()=>storySend('results',{id,language,hits:[]}));
      return;
    }
    if(data.kind==='entry'&&typeof data.entry==='string'&&['zh-CN','ja','en'].includes(data.language)){
      const entry=catalog.entries.find(e=>e.id===data.entry);if(!entry)return;
      const target=new URL(siteBase+'/'+entry.section+'/',location.origin);target.searchParams.set('entry',entry.id);target.searchParams.set('lang',data.language);
      if(typeof data.block==='string'&&data.block.length<=150){target.hash=encodeURIComponent(data.block);target.searchParams.set('offset',String(Math.max(0,Number.isFinite(data.offset)?Math.floor(data.offset):0)));}
      closeStory(()=>navigateStory?.(target));
    }
  });

  const originalParent = new Map(allPapers.map(p => [p, p.parentElement!]));
  const onLayout = () => { if (active) { const anchor = capture(); render(anchor); changed(false); } };
  function unitsFor(entry: ReadingEntry, language: Language): SiteUnit[] {
    if (entry.originalMapping === 'verified') return entry.originalIds.map(id => {
      const original = catalog.originals.find(p => p.id === id)!;
      return { ...original, pageNumber: original.pageNumber, verified: true, scan: sitePath(`/assets/reading-samples/${original.scanId}.webp`), blocks: [...getOriginalBlocks(catalog, id, language)] };
    });
    return [{ id: `entry:${entry.id}`, entryId: entry.id, spread: `entry:${entry.id}`, side: 'left', pageNumber: '',
      verified: false, quiet: false, blank: false, faded: false, scan: null, blocks: [...entry.documents[language].blocks] }];
  }
  function measure(unit: SiteUnit): TextSpan[][] {
    const template = state.section === 'letters' ? letters : diary[0];
    const probe = template.cloneNode(true) as HTMLElement;
    probe.removeAttribute('id'); probe.removeAttribute('drawable'); probe.hidden = false;
    probe.classList.add('site-measure'); probe.lang = state.language;
    probe.dataset.quiet = 'false';
    document.body.append(probe);
    const copy = probe.querySelector<HTMLElement>('[data-sample-copy]')!;
    probe.querySelector<HTMLElement>('[data-paper-title]')!.textContent = entryLabel(state.entry.label,state.language);
    probe.querySelector<HTMLElement>('.site-paper-footer')!.textContent = '阅读排版';
    const style = getComputedStyle(probe), heading = probe.querySelector<HTMLElement>('.site-paper-heading')!;
    const capacity = probe.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      - heading.offsetHeight - parseFloat(getComputedStyle(heading).marginBottom) - 45;
    try { return paginateBlocks(unit.blocks, state.language, blocks => { fillCopy(probe, blocks); return copy.offsetHeight <= capacity; }); }
    finally { probe.remove(); }
  }
  function framesFor(): SiteFrame[] {
    const key = `${state.entry.id}|${state.language}|${font}`;
    const existing = cache.get(key); if (existing) return existing;
    let frames: SiteFrame[];
    if (state.entry.originalMapping === 'verified') {
      frames = composeFrames(state.units, measure, state.section === 'letters' ? 1 : 2)
        .map(frame => ({ pieces: frame.pieces.map(piece => piece ? { unit: piece.original, blocks: piece.blocks, part: piece.part, parts: piece.parts } : null) }));
    } else {
      const unit = state.units[0], pages = measure(unit);
      const pieces = pages.map((blocks, part) => ({ unit, blocks, part, parts: pages.length }));
      frames = [];
      for (let i = 0; i < pieces.length; i += state.section === 'letters' ? 1 : 2) frames.push({ pieces: state.section === 'letters' ? [pieces[i]] : [pieces[i], pieces[i + 1] || null] });
    }
    cache.set(key, frames); return frames;
  }
  function currentPiece(): SitePiece | null {
    if (!state) return null;
    if (state.mobile) return { unit: state.units[state.unit], blocks: state.units[state.unit].blocks, part: 0, parts: 1 };
    return state.frames[state.frame]?.pieces[state.side] || state.frames[state.frame]?.pieces.find(p => p && p.part >= 0 && p.part < p.parts) || null;
  }
  function currentArticle() { return state.mobile || state.section === 'letters' ? letters : diary[state.side]; }
  function capture(): SourceAnchor | undefined {
    if (!active || !state) return;
    const piece = currentPiece(); if (!piece) return;
    const paper = currentArticle();
    const paragraphs = [...paper.querySelectorAll<HTMLElement>('[data-block]')];
    const top = state.mobile ? container.getBoundingClientRect().top + 15 : 80;
    let paragraph: HTMLElement | undefined = paragraphs[0], char = 0;
    if (state.mobile || state.view === 'reading' || scrollY > 0) {
      paragraph = paragraphs.find(p => { const range = document.createRange(); range.selectNodeContents(p); return [...range.getClientRects()].some(r => r.bottom > top); }) || paragraphs.at(-1);
      if (paragraph?.firstChild) {
        const range = document.createRange(); let lo = 0, hi = paragraph.textContent!.length;
        while (lo < hi) { const middle = Math.floor((lo + hi) / 2); range.setStart(paragraph.firstChild, middle); range.setEnd(paragraph.firstChild, Math.min(middle + 1, paragraph.textContent!.length)); if (range.getBoundingClientRect().bottom > top) hi = middle; else lo = middle + 1; }
        char = lo;
      }
    }
    return { entryId: piece.unit.entryId, language: state.language, originalId: piece.unit.verified ? piece.unit.id : null,
      blockId: paragraph?.dataset.block || null, offset: paragraph ? Number(paragraph.dataset.start) - Number(paragraph.dataset.blockStart) + char : 0 };
  }
  function persist() {
    if (!active || painting || !state) return;
    const anchor = capture(); if (!anchor) return;
    const saved: Saved = { entry: state.entry.id, language: state.language, anchor, frame: state.frame, unit: state.unit, side: state.side, view: state.view, scroll: state.mobile ? container.scrollTop : scrollY, font };
    browserStorage.setItem(savedKey(state.section), JSON.stringify(saved));
    browserStorage.setItem(`${savedKey(state.section)}:${state.entry.id}:${state.language}`, JSON.stringify(saved));
    browserStorage.setItem(`${savedKey(state.section)}:unit:${currentPiece()!.unit.id}:${state.language}`, JSON.stringify(saved));
  }
  function setPaper(article: HTMLElement, piece: SitePiece | null) {
    article.lang = state.language; article.hidden = false;
    article.dataset.entry = piece?.unit.entryId || state.entry.id;
    article.dataset.original = piece?.unit.verified ? piece.unit.id : '';
    article.dataset.quiet = String(piece?.unit.quiet || piece?.unit.blank || false);
    article.querySelector<HTMLElement>('[data-paper-title]')!.textContent = entryLabel(state.entry.label,state.language);
    const sectionLabel=article.querySelector<HTMLElement>('[data-paper-section]');
    if(sectionLabel)sectionLabel.textContent=state.section==='letters'?t('音辞',state.language):'Elma';
    const number = article.querySelector<HTMLElement>('[data-paper-number]'); if (number) number.textContent = piece?.unit.pageNumber || '';
    const valid = piece && piece.part >= 0 && piece.part < piece.parts;
    fillCopy(article, valid ? piece.blocks : [], Boolean(piece?.unit.faded));
    article.querySelector<HTMLElement>('.site-paper-footer')!.textContent = !piece ? '' : piece.unit.verified
      ? `${t('原件',state.language)} ${piece.unit.pageNumber}${piece.parts > 1 ? ` · ${t('阅读',state.language)} ${Math.max(0, piece.part) + 1} / ${piece.parts}` : ''}${piece.unit.blank ? ` · ${t('留白',state.language)}` : ''}${!valid ? ` · ${t('本侧正文见相邻阅读页',state.language)}` : ''}`
      : `${t('阅读排版',state.language)} ${piece.part + 1} / ${piece.parts}`;
  }
  function syncMenu() {
    directory.replaceChildren(...catalog.entries.filter(e => e.section === state.section).map(entry => {
      const a = document.createElement('a'); a.href = `${siteBase}/${state.section}/?entry=${encodeURIComponent(entry.id)}&lang=${state.language}`;
      a.textContent = entryLabel(entry.label,state.language); a.dataset.entry = entry.id;
      const label = entryLabel(entry.label, state.language);
      const date = label.match(/^\d{1,2}\/\d{1,2}/)?.[0] || '';
      const remainder = date ? label.slice(date.length).replace(/^\s*[·・]\s*/, '').trim() : label;
      const dateLabel = document.createElement('span');
      dateLabel.className = uiStudy ? 'study-entry-date' : 'site-entry-date';
      dateLabel.textContent = remainder ? date : '';
      const title = document.createElement('span');
      title.className = uiStudy ? 'study-entry-title' : 'site-entry-title';
      title.textContent = remainder || date;
      a.replaceChildren(dateLabel, title);
      if (entry.id === state.entry.id) a.setAttribute('aria-current', 'page');
      a.addEventListener('click', event => { event.preventDefault(); menu.close(); open(state.section, new URL(a.href)); changed(); });
      return a;
    }));
    document.querySelector('.site-directory-caption')!.textContent = t(state.section === 'letters' ? '音辞 · 11封书信 · 按原序' : 'Elma · 19篇回忆与48篇日记 · 按原序',state.language);
    fontSelect.value = String(font);
    if (languageSelect) languageSelect.value = state.language;
    const doc = state.entry.documents[state.language];
    source.replaceChildren();
    for (const text of [t('原作：n-buna／ヨルシカ',state.language), creditText(doc.credit,state.language), ...doc.notes,
      ...(state.entry.originalMapping === 'pending' ? [t('本篇正文完整。原件逐页对应尚待核对，当前页号仅表示阅读排版。',state.language)] : [])]) {
      if (!text) continue; const p = document.createElement('p'); p.textContent = text; source.append(p);
    }
    for (const item of state.entry.sources) { const p = document.createElement('p'), a = document.createElement('a'); a.textContent = state.language === 'zh-CN' ? item.label : `${item.label.split(' ')[0]} ${state.language === 'ja' ? 'テキストの出典' : 'text source'}`; a.href = item.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.append(a); source.append(p); }
    const exportLink = document.createElement('a'); exportLink.textContent = t('打开本篇纯文本',state.language); exportLink.href = sitePath(`/api/reading/text/${state.entry.id}/${state.language}.txt`); exportLink.target = '_blank'; exportLink.rel = 'noopener'; source.append(exportLink);
    storySync();
  }
  function locate(anchor?: SourceAnchor) {
    if (!anchor) return;
    if (state.mobile) {
      // One canonical paragraph may cross several physical originals. Honor
      // original identity first, then use the character range as a fallback.
      const originalIndex=state.units.findIndex(u=>u.id===anchor.originalId);
      const index=originalIndex>=0?originalIndex:state.units.findIndex(u=>u.blocks.some(b=>b.id===anchor.blockId
        && b.sourceStart+anchor.offset>=b.start && b.sourceStart+anchor.offset<b.end));
      if (index >= 0) state.unit = index;
    } else {
      let found = false;
      for (let i = 0; i < state.frames.length && !found; i++) for (let j = 0; j < state.frames[i].pieces.length; j++) {
        const p = state.frames[i].pieces[j];
        if (p && p.part >= 0 && p.part < p.parts && (anchor.blockId ? p.blocks.some(b => b.id === anchor.blockId && b.sourceStart + anchor.offset >= b.start && b.sourceStart + anchor.offset < b.end) : p.unit.id === anchor.originalId)) { state.frame = i; state.side = j; found = true; break; }
      }
    }
  }
  function render(anchor?: SourceAnchor) {
    painting = true; const generation = ++renderGeneration;
    pendingAnchor = anchor; pendingViewPersist = false;
    state.mobile = isMobile();
    document.documentElement.style.setProperty('--site-font-size', font === 24 ? 'var(--site-standard-font-size, 24px)' : `${font}px`);
    allPapers.forEach(p => { p.hidden = true; });
    if (state.mobile) {
      container.append(letters); letters.classList.toggle('site-letter', state.section === 'letters'); letters.classList.toggle('site-diary', state.section === 'elma');
      state.frames = []; locate(anchor);
      setPaper(letters, currentPiece());
      container.scrollTop = 0;
    } else {
      letters.classList.add('site-letter'); letters.classList.remove('site-diary');
      allPapers.forEach(p => originalParent.get(p)!.append(p));
      state.frames = framesFor(); state.frame = Math.min(state.frame, state.frames.length - 1); locate(anchor);
      const papers = state.section === 'letters' ? [letters] : diary;
      papers.forEach((paper, index) => setPaper(paper, state.frames[state.frame].pieces[index] || null));
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    state.side = Math.min(state.side, state.section === 'letters' ? 0 : 1);
    document.body.dataset.siteView = state.view;
    const count = state.mobile ? state.units.length : state.frames.length, at = state.mobile ? state.unit : state.frame;
    const piece = currentPiece();
    counter.textContent = `${entryLabel(state.entry.label,state.language)} · ${state.mobile && piece?.unit.verified ? `${t('原件',state.language)} ${piece.unit.pageNumber} · ` : ''}${at + 1} / ${count}`;
    if (uiStudy) {
      const label = document.createElement('span'); label.className = 'study-current-entry'; label.textContent = entryLabel(state.entry.label,state.language);
      const page = document.createElement('span'); page.className = 'study-page-position';
      const pageName = state.section === 'elma' ? state.language === 'ja' ? '見開き' : state.language === 'en' ? 'Spread' : '跨页' : state.language === 'ja' ? 'ページ' : state.language === 'en' ? 'Reading page' : '阅读页';
      page.textContent = state.mobile && piece?.unit.verified ? `${t('原件',state.language)} ${piece.unit.pageNumber} · ${at + 1} / ${count}` : `${pageName} ${at + 1} / ${count}`;
      counter.replaceChildren(label, page);
    }
    const entries = catalog.entries.filter(e => e.section === state.section), index = entries.indexOf(state.entry);
    prev.disabled = at === 0 && index === 0; next.disabled = at === count - 1 && index === entries.length - 1;
    const prevName = t(at === 0 ? '上一篇' : '上一页', state.language);
    const nextName = t(at === count - 1 ? '下一篇' : '下一页', state.language);
    prev.setAttribute('aria-label', prevName); prev.title = prevName;
    next.setAttribute('aria-label', nextName); next.title = nextName;
    syncViewButtons();
    if (scanButton) { scanButton.disabled = !piece?.unit.scan; scanButton.title = t(piece?.unit.scan ? '查看当前原件' : '本篇原件逐页对应尚待核对',state.language); }
    if (mobileScanButton && scanButton) { mobileScanButton.disabled=scanButton.disabled;mobileScanButton.title=scanButton.title; }
    syncMenu(); painting = false;
    changed(false);
    if (anchor && state.mobile) requestAnimationFrame(() => requestAnimationFrame(() => {
      if (generation !== renderGeneration || !active) return;
      restoreSourceAnchor(currentArticle(), anchor, state.mobile ? container.getBoundingClientRect().top + 15 : 85, state.mobile ? container : undefined);
      changed(false);
    }));
  }
  function open(section: 'letters' | 'elma', url: URL, resume = true) {
    persist(); active = true;
    const last = readSaved(section);
    const explicit = url.searchParams.get('entry');
    const entry = catalog.entries.find(e => e.section === section && e.id === (explicit || last?.entry)) || catalog.entries.find(e => e.section === section)!;
    const language = languageFrom(url.searchParams.get('lang') || getLanguage());
    const saved = resume ? readSaved(section,entry.id,language) : null;
    font = last && [24, 28, 32].includes(last.font) ? last.font : font;
    if(!uiStudy){const preference=Number(browserStorage.getItem('elma-emy:site:font'));if([24,28,32].includes(preference))font=preference;}
    state = { section, entry, language, frame: Math.max(0, saved?.frame || 0), frames: [], unit: Math.max(0, saved?.unit || 0),
      units: unitsFor(entry, language), side: saved?.side === 1 ? 1 : 0, view: url.searchParams.get('view') === 'reading' ? 'reading' : 'overview', mobile: isMobile() };
    state.unit = Math.min(state.unit, state.units.length - 1);
    let anchor = saved?.anchor.language === language ? saved.anchor : undefined;
    let block=''; try { block=decodeURIComponent(url.hash.slice(1)); } catch { /* Ignore malformed external fragments. */ }
    if (block) {
      const target = state.entry.documents[language].blocks.find(b => b.id === block);
      if (target) { anchor = { entryId: entry.id, language, originalId: null, blockId: block, offset: Number(url.searchParams.get('offset')) || 0 }; state.view = 'reading'; }
    }
    const leaf = url.searchParams.get('leaf');
    if (!block && leaf && state.units.some(u => u.id === leaf) && anchor?.originalId !== leaf) anchor = { entryId: entry.id, language, originalId: leaf, blockId: null, offset: 0 };
    render(anchor); search.value = ''; results.replaceChildren(); directory.hidden = false;
    scheduleStoryWarm();
    document.title = `${entryLabel(entry.label,language)} · ${section === 'letters' ? t('音辞',language) : 'Elma'}`;
  }
  function turnNow(direction: number) {
    if (!active) return; persist();
    const previousSide = state.side, previousCameraX = state.cameraX;
    const count = state.mobile ? state.units.length : state.frames.length, at = state.mobile ? state.unit : state.frame;
    if (at + direction < 0 || at + direction >= count) {
      const entries = catalog.entries.filter(e => e.section === state.section), entry = entries[entries.indexOf(state.entry) + direction];
      if (!entry) return;
      const url = new URL(location.href); url.search = `?entry=${encodeURIComponent(entry.id)}&lang=${state.language}`; url.hash = '';
      const oldView = state.view; open(state.section, url, false); state.view = oldView;
      if (direction < 0) { if (state.mobile) state.unit = state.units.length - 1; else state.frame = state.frames.length - 1; }
    } else if (state.mobile) state.unit += direction; else state.frame += direction;
    state.side = state.section === 'elma' ? previousSide : 0;
    state.cameraX = state.section === 'elma' ? previousCameraX : undefined;
    // Explicit turns follow reading direction; opening the reader still resumes its anchor.
    render();
    if (state.mobile && direction < 0) container.scrollTop = container.scrollHeight;
    persist(); changed();
  }
  function turn(direction: number) {
    if (!active || document.body.hasAttribute('data-site-routing') || document.body.hasAttribute('data-site-transitioning')) return;
    const entries = catalog.entries.filter(e => e.section === state.section), index = entries.indexOf(state.entry);
    const at = state.mobile ? state.unit : state.frame, count = state.mobile ? state.units.length : state.frames.length;
    if ((direction < 0 && at === 0 && index === 0) || (direction > 0 && at === count - 1 && index === entries.length - 1)) return;
    if (state.mobile) turnNow(direction);
    else void siteTransitions.run(state.section === 'elma' ? 'text' : 'page', () => turnNow(direction), direction);
  }
  function setView(view: 'overview' | 'reading', side = 0, pointer?: { x: number; y: number }) {
    if (!active || state.mobile || document.body.hasAttribute('data-site-routing')) return;
    const article = state.section === 'letters' ? letters : diary[side];
    const rect = article.getBoundingClientRect();
    // Buttons and keyboard use the visible page's centre, rather than their
    // own location in the toolbar. Pointer clicks use the exact paper point.
    const point = pointer ?? {
      x: Math.max(0, Math.min(innerWidth, rect.left + rect.width / 2)),
      y: (Math.max(82, rect.top) + Math.min(innerHeight - 70, rect.bottom)) / 2,
    };
    const focus = view === 'reading' && rect.width > 0 ? focusPaper(state.section, side, innerWidth, innerHeight, {
      u: Math.max(0, Math.min(1, (point.x - rect.left) / rect.width)),
      v: Math.max(0, Math.min(1, (point.y - rect.top) / rect.height)), x: point.x, y: point.y,
    }) : undefined;
    state.side = state.section === 'letters' ? 0 : side; state.view = view;
    state.cameraX = focus?.x;
    pendingAnchor = undefined; pendingViewPersist = true;
    document.body.dataset.siteView = view;
    // Establish the new scroll range before setting its position. Otherwise
    // browsers clamp this to the old overview's zero-height scroll range.
    const layout = paperLayout(state.section, view, innerWidth, innerHeight);
    document.querySelector<HTMLElement>('.site-scroll')!.style.height = `${layout.scrollHeight}px`;
    window.scrollTo({ top: focus?.scroll ?? 0, behavior: 'instant' });
    syncViewButtons();
    changed();
  }
  prev.addEventListener('click', () => turn(-1)); next.addEventListener('click', () => turn(1));
  function syncViewButtons() {
    viewButton.textContent = t(state.view === 'reading' ? '返回全貌 ↙' : state.section === 'letters' ? '近看信纸 ↗' : '近看左页 ↗', state.language);
    rightViewButton.textContent = t('近看右页 ↗', state.language);
    rightViewButton.hidden = state.mobile || state.section !== 'elma' || state.view !== 'overview';
  }
  viewButton.addEventListener('click', () => setView(state.view === 'overview' ? 'reading' : 'overview'));
  rightViewButton.addEventListener('click', () => setView('reading', 1));
  function openMenu(focusSearch = false) {
    persist();
    if(storyFrame){
      storyFocusSearch=focusSearch;menu.setAttribute('data-story-mode','');storyFrame.hidden=false;
      if(!menu.open)menu.showModal();
      // Respond visually immediately even on a cold load.
      requestAnimationFrame(()=>{if(menu.open&&!storyClosing&&menu.hasAttribute('data-story-mode'))menu.setAttribute('data-story-dim','')});
      if(!storyReady){
        menu.focus();
        warmStory();
        setTimeout(()=>{if(!storyReady&&menu.open&&menu.hasAttribute('data-story-mode')){showLegacyMenu();storyFrame.removeAttribute('src');}},6000);
      }else {storySync();revealStory();}
      return;
    }
    if (!menu.open) menu.showModal();
    requestAnimationFrame(() => {
      if (focusSearch) { search.focus(); search.select(); }
      else directory.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
    });
  }
  const menuTrigger = document.querySelector('[data-menu-open]')!;
  menuTrigger.addEventListener('pointerenter', warmStory);
  menuTrigger.addEventListener('focus', warmStory);
  menuTrigger.addEventListener('click', () => openMenu(false));
  function showScan() {
    const unit = currentPiece()?.unit; if (!scan || !unit?.scan) return;
    menu.close();
    scan.querySelector('img')!.src = unit.scan;
    scan.querySelector('[data-scan-caption]')!.textContent = `${entryLabel(state.entry.label,state.language)} · ${t('原件',state.language)} ${unit.pageNumber} · ${t('完整扫描。',state.language)}`;
    scan.showModal();
  }
  scanButton?.addEventListener('click',showScan);mobileScanButton?.addEventListener('click',showScan);
  function applyFont(value: number, close = true) {
    if(![24,28,32].includes(value))return;
    const anchor=capture();font=value;if(!uiStudy)browserStorage.setItem('elma-emy:site:font',String(value));
    if(close)menu.close();render(anchor);persist();changed();
  }
  fontSelect.addEventListener('change',()=>applyFont(Number(fontSelect.value)));
  languageSelect?.addEventListener('change', async () => {
    const nextLang = languageSelect.value as Language;
    const ticket = ++languageGeneration;
    const previous = state;
    try { await loadLanguage(nextLang); }
    catch {
      if (active && ticket === languageGeneration && previous === state && languageSelect.value === nextLang) {
        languageSelect.value = state.language;
        results.textContent = t('正文暂未载入，请刷新重试');
      }
      return;
    }
    if (!active || ticket !== languageGeneration || previous !== state || languageSelect.value !== nextLang) return;
    const anchor = capture();
    const prevView = state.view;
    setLanguage(nextLang);
    const url = new URL(location.href);
    url.searchParams.set('entry', state.entry.id);
    url.searchParams.set('lang', nextLang);
    if (prevView === 'reading') url.searchParams.set('view', 'reading');
    else url.searchParams.delete('view');
    open(state.section, url, false);
    if (anchor) render({ ...anchor, language: nextLang, offset: 0 });
    persist();
    changed();
  });
  search.addEventListener('input', () => {
    const query = search.value.trim(); results.replaceChildren(); directory.hidden = Boolean(query);
    if (!query) return;
    const hits = searchCatalog(catalog, query, { section: state.section, language: state.language, limit: 40 });
    if (!hits.length) { results.textContent = t('没有找到相同文字。',state.language); return; }
    for (const hit of hits) {
      const a = document.createElement('a'); a.href = `${siteBase}/${state.section}/?entry=${encodeURIComponent(hit.entryId)}&lang=${hit.language}&offset=${hit.offset}#${encodeURIComponent(hit.blockId)}`;
      a.textContent = entryLabel(hit.label,state.language); const excerpt = document.createElement('small'); excerpt.textContent = hit.excerpt; a.append(excerpt);
      a.addEventListener('click', event => { event.preventDefault(); menu.close(); open(state.section, new URL(a.href), false); changed(); }); results.append(a);
    }
  });
  let drag: { x: number; y: number; moved: boolean; article: HTMLElement } | undefined;
  allPapers.forEach(article => {
    article.addEventListener('pointerdown', event => { if (event.button === 0 && event.isPrimary) drag = { x: event.clientX, y: event.clientY, moved: false, article }; });
    article.addEventListener('click', event => {
      const moved = drag?.moved; drag = undefined;
      if (active && !state.mobile && event.detail === 1 && !moved && !getSelection()?.toString()) {
        const clickedSide = article === diary[1] ? 1 : 0;
        if (state.view === 'overview' || (state.section === 'elma' && state.view === 'reading' && state.side !== clickedSide)) setView('reading', clickedSide, { x: event.clientX, y: event.clientY });
      }
    });
  });
  window.addEventListener('pointermove', event => { if (drag && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4) drag.moved = true; });
  let touch: { x: number; y: number } | undefined;
  container.addEventListener('touchstart', event => { touch = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : undefined; }, { passive: true });
  container.addEventListener('touchend', event => {
    if (!touch || (visualViewport?.scale || 1) > 1.02 || getSelection()?.toString()) { touch = undefined; return; }
    const end = event.changedTouches[0], dx = end.clientX - touch.x, dy = end.clientY - touch.y; touch = undefined;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.8) turn(dx < 0 ? 1 : -1);
  }, { passive: true });
  container.addEventListener('touchcancel',()=>{touch=undefined;},{passive:true});
  let scrollSave: ReturnType<typeof setTimeout>;
  for (const target of [window, container]) target.addEventListener('scroll', () => { clearTimeout(scrollSave); scrollSave = setTimeout(persist, 160); }, { passive: true });
  window.addEventListener('keydown', event => {
    if (!active) return;
    const target = event.target as HTMLElement | null;
    const editing = Boolean(target?.closest('input, textarea, select, [contenteditable]'));
    if ((event.key === '/' && !editing && !event.ctrlKey && !event.metaKey && !event.altKey) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
      event.preventDefault();
      if (scan?.open) scan.close();
      openMenu(true);
      return;
    }
    if (menu.open || scan?.open || editing) return;
    if (event.key === 'Escape' && state.view === 'reading') setView('overview');
    else if (event.key === 'ArrowLeft' && !event.altKey && !event.ctrlKey && !event.metaKey && !prev.disabled) { event.preventDefault(); turn(-1); }
    else if (event.key === 'ArrowRight' && !event.altKey && !event.ctrlKey && !event.metaKey && !next.disabled) { event.preventDefault(); turn(1); }
  });
  document.fonts.addEventListener('loadingdone', () => { cache.clear(); onLayout(); });
  window.addEventListener('reading-layout-change', () => { cache.clear(); onLayout(); });
  let mobileBefore = isMobile();
  window.addEventListener('resize', () => { if (mobileBefore !== isMobile()) { mobileBefore = isMobile(); onLayout(); } });
  window.addEventListener('pagehide', persist);
  window.addEventListener('site-scene-painted', () => {
    if(pendingViewPersist && active && !state.mobile) { pendingViewPersist = false; persist(); }
    if(!pendingAnchor || !active || state.mobile)return;
    const anchor=pendingAnchor;pendingAnchor=undefined;
    // Keep the title visible on a fresh full-page view. A later paragraph or
    // character still restores semantically when the enlarged sheet scrolls.
    const first=currentArticle().querySelector<HTMLElement>('[data-block]');
    if(state.view==='overview'&&anchor.blockId===first?.dataset.block&&anchor.offset===Number(first?.dataset.start)-Number(first?.dataset.blockStart))return;
    restoreSourceAnchor(currentArticle(),anchor,85);changed(false);
  });
  return {
    open, turn, setView, persist, capture, papers: allPapers,
    state: () => state, active: () => active,
    hide() { ++languageGeneration; persist(); active = false; allPapers.forEach(p => { p.hidden = true; }); menu.close(); scan?.close(); },
    address(url: URL) {
      if (!active) return;
      url.searchParams.set('entry', state.entry.id); url.searchParams.set('lang', state.language);
      const unit = currentPiece()?.unit;
      if (unit?.verified) url.searchParams.set('leaf', unit.id); else url.searchParams.delete('leaf');
      if (state.view === 'reading') url.searchParams.set('view', 'reading'); else url.searchParams.delete('view');
    },
    inspect() { return { active, section: state?.section, entry: state?.entry.id, language: state?.language, frame: state?.frame, frames: state?.frames.length, unit: state?.unit,
      units:state?.units.map(u=>u.id), restoring:Boolean(pendingAnchor && !state?.mobile),
      original: currentPiece()?.unit.id, verified: currentPiece()?.unit.verified, view: state?.view, side: state?.side, mobile: state?.mobile, cameraX: state?.cameraX,
      anchor: capture(), font, entries: catalog.entries.length, documents: catalog.entries.reduce((count, entry) => count + Object.keys(entry.documents).length, 0) }; },
  };
}
export type SiteReader = ReturnType<typeof createSiteReader>;
