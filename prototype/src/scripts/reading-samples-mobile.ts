import { collection, connectMenu, fillCopy, languageFrom, readSaved, saveValue,
  type SamplePosition, type SampleSection } from './reading-samples-shared';
import { createProgressStore } from '../lib/reading/index';
import { browserStorage, captureSourceAnchor, layoutSignature, restoreSourceAnchor, watchReadingLayout } from './reading-position-adapter';

const params = new URL(location.href).searchParams;
const section: SampleSection = params.get('section') === 'elma' ? 'elma' : 'letters';
const key = `elma-emy:formal-samples:mobile:${section}:v1`;
const saved = readSaved<SamplePosition>(key);
const progress = createProgressStore(browserStorage, `${key}:semantic:v2`);
let language = languageFrom(params.get('lang') || saved?.language);
const originals = collection.originals.filter(original => original.section === section);
const rail = document.querySelector<HTMLElement>('.mobile-pages')!;
const previous = document.querySelector<HTMLButtonElement>('[data-sample-prev]')!;
const next = document.querySelector<HTMLButtonElement>('[data-sample-next]')!;
const counter = document.querySelector<HTMLOutputElement>('[data-sample-counter]')!;
const initialLeaf = params.get('leaf') || saved?.leaf;
let current = Math.max(0, originals.findIndex(original => original.id === initialLeaf));
let leaves: HTMLElement[] = [], lastWidth = innerWidth, rendering = false;
let signature = '';
let railTimer: ReturnType<typeof setTimeout>, saveTimer: ReturnType<typeof setTimeout>;
const offsets = readSaved<Record<string, number>>(`${key}:offsets`) || {};
const offsetLayouts = readSaved<Record<string, string>>(`${key}:offset-layouts`) || {};
if (saved?.leaf && saved.language && Number.isFinite(saved.scroll)) offsets[`${saved.language}:${saved.leaf}`] = saved.scroll;
const offsetKey = (index = current) => `${language}:${originals[index].id}`;
function persist() {
  if (!leaves.length || rendering) return;
  offsets[offsetKey()] = leaves[current].scrollTop; offsetLayouts[offsetKey()] = signature;
  saveValue(key, { leaf: originals[current].id, language, part: 0, view: 'reading', side: 0, scroll: leaves[current].scrollTop } satisfies SamplePosition);
  saveValue(`${key}:offsets`, offsets);
  saveValue(`${key}:offset-layouts`, offsetLayouts);
  const original = originals[current], article = leaves[current].querySelector<HTMLElement>('article')!;
  progress.save({ schemaVersion: 2, anchor: captureSourceAnchor(article, original, language, rail.getBoundingClientRect().top),
    documentRevision: collection.entries.find(entry => entry.id === original.entryId)!.revisions[language] });
}
function syncPaper() { document.documentElement.style.setProperty('--paper-offset', `${leaves[current]?.scrollTop || 0}px`); }
function address() {
  const url = new URL(location.href); url.searchParams.set('section', section);
  url.searchParams.set('lang', language); url.searchParams.set('leaf', originals[current].id);
  history.replaceState(null, '', url);
}
function sync() {
  counter.textContent = `原件 ${originals[current].pageNumber} · ${current + 1} / ${leaves.length}`;
  previous.disabled = current === 0; next.disabled = current === leaves.length - 1;
  leaves.forEach((leaf, index) => { leaf.inert = index !== current; });
  syncPaper(); syncMenu(); address();
}
function show(index: number) {
  current = Math.max(0, Math.min(index, originals.length - 1));
  rail.scrollTo({ left: current * rail.clientWidth, top: 0, behavior: 'instant' });
  sync(); persist();
}
function gestureLock() {
  const selection = getSelection();
  rail.style.overflowX = (visualViewport?.scale || 1) > 1.02 || Boolean(selection && !selection.isCollapsed) ? 'hidden' : '';
}
function render() {
  rendering = true; clearTimeout(railTimer); getSelection()?.removeAllRanges();
  rail.replaceChildren(); leaves = []; rail.dataset.section = section;
  for (const [index, original] of originals.entries()) {
    const leaf = document.createElement('section'); leaf.className = 'mobile-leaf'; leaf.tabIndex = 0;
    leaf.setAttribute('aria-label', `${original.label} · 原件 ${original.pageNumber}`);
    const page = document.createElement('article'); page.className = 'mobile-page';
    page.dataset.kind = section; page.dataset.original = original.id; page.dataset.entry = original.entryId;
    page.dataset.quiet = String(original.quiet); page.dataset.blank = String(original.blank); page.lang = language;
    const heading = document.createElement('header'); heading.className = 'page-heading';
    const title = document.createElement('span'); title.textContent = original.label;
    const number = document.createElement('span'); number.textContent = section === 'elma' ? `原件 ${original.pageNumber}` : '音辞';
    heading.append(title, number);
    const copy = document.createElement('div'); copy.className = 'page-copy'; copy.dataset.sampleCopy = '';
    fillCopy(copy, original.languages[language], original.faded);
    const footer = document.createElement('footer'); footer.className = 'page-bottom'; footer.textContent = original.pageNumber;
    page.append(heading, copy, footer); leaf.append(page); rail.append(leaf); leaves.push(leaf);
    leaf.addEventListener('scroll', () => {
      if (index === current) syncPaper();
      clearTimeout(saveTimer); saveTimer = setTimeout(persist, 160);
    }, { passive: true });
  }
  document.querySelector('[data-section-title]')!.textContent = section === 'letters' ? '音辞' : 'Elma';
  document.documentElement.lang = language;
  signature = layoutSignature(leaves[0].querySelector<HTMLElement>('article')!);
  for (const [index, leaf] of leaves.entries()) {
    const original = originals[index], bookmark = progress.get(original.entryId, language, original.id);
    if (!offsetLayouts[offsetKey(index)] || offsetLayouts[offsetKey(index)] === signature) leaf.scrollTop = Math.max(0, Number(offsets[offsetKey(index)]) || 0);
    else if (bookmark) restoreSourceAnchor(leaf.querySelector<HTMLElement>('article')!, bookmark.anchor, rail.getBoundingClientRect().top, leaf);
  }
  rail.scrollLeft = current * rail.clientWidth;
  sync(); gestureLock();
  document.documentElement.dataset.sampleReady = 'true';
  document.documentElement.dataset.mobileReady = 'true';
  requestAnimationFrame(() => { rendering = false; persist(); });
}
const syncMenu = connectMenu({
  section, current: () => originals[current], language: () => language,
  navigate: entry => show(originals.findIndex(original => original.id === entry.originalIds[0])),
  changeLanguage: nextLanguage => { persist(); language = nextLanguage; render(); },
});
previous.addEventListener('click', () => show(current - 1));
next.addEventListener('click', () => show(current + 1));
rail.addEventListener('scroll', () => {
  clearTimeout(railTimer); if (rendering) return;
  railTimer = setTimeout(() => {
    current = Math.max(0, Math.min(Math.round(rail.scrollLeft / Math.max(1, rail.clientWidth)), originals.length - 1));
    sync(); persist();
  }, 100);
}, { passive: true });
document.addEventListener('selectionchange', gestureLock);
visualViewport?.addEventListener('resize', gestureLock);
window.addEventListener('resize', () => {
  if ((visualViewport?.scale || 1) > 1.02 || lastWidth === innerWidth) return;
  lastWidth = innerWidth;
  const bookmark = progress.get(originals[current].entryId, language, originals[current].id);
  show(current);
  if (bookmark) restoreSourceAnchor(leaves[current].querySelector<HTMLElement>('article')!, bookmark.anchor, rail.getBoundingClientRect().top, leaves[current]);
  signature = layoutSignature(leaves[0].querySelector<HTMLElement>('article')!); syncPaper(); persist();
});
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
Object.assign(window, { __readingSamples: { inspect: () => ({ section, language, current, original: originals[current].id,
  layoutSignature: signature, bookmark: progress.last(),
  pages: leaves.map(leaf => ({ original: leaf.querySelector<HTMLElement>('article')!.dataset.original,
    scrollTop: leaf.scrollTop, height: leaf.querySelector<HTMLElement>('article')!.offsetHeight,
    overflow: leaf.scrollWidth > leaf.clientWidth,
  })),
}) } });
document.fonts.ready.then(() => {
  render();
  const stopWatching = watchReadingLayout([document.body], () => {
    if (rendering || !leaves.length) return;
    const nextSignature = layoutSignature(leaves[0].querySelector<HTMLElement>('article')!);
    if (nextSignature === signature) return;
    const original = originals[current], bookmark = progress.get(original.entryId, language, original.id);
    signature = nextSignature;
    if (bookmark) restoreSourceAnchor(leaves[current].querySelector<HTMLElement>('article')!, bookmark.anchor, rail.getBoundingClientRect().top, leaves[current]);
    syncPaper(); persist();
  });
  window.addEventListener('pagehide', event => { if (!event.persisted) stopWatching(); });
});
