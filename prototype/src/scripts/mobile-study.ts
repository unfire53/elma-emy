import type { Reading, Section } from '../data/readings';

const readings = JSON.parse(document.querySelector('#mobile-content')!.textContent!) as Record<Section, Reading>;
const rail = document.querySelector<HTMLElement>('.mobile-pages')!;
const menu = document.querySelector<HTMLDialogElement>('.mobile-menu')!;
const scan = document.querySelector<HTMLDialogElement>('.mobile-scan')!;
const previous = document.querySelector<HTMLButtonElement>('[data-prev]')!;
const next = document.querySelector<HTMLButtonElement>('[data-next]')!;
const counter = document.querySelector<HTMLOutputElement>('[data-counter]')!;
let section: Section = new URL(location.href).searchParams.get('section') === 'elma' ? 'elma' : 'letters';
let current = 0;
let lastWidth = innerWidth;
let leaves: HTMLElement[] = [];
let timer: ReturnType<typeof setTimeout>;
const positions: Record<Section, { current: number; offsets: number[] }> = {
  letters: { current: 0, offsets: [] }, elma: { current: 0, offsets: [] },
};

function sync() {
  counter.textContent = `原件 ${current + 1} / ${leaves.length}`;
  previous.disabled = current === 0;
  next.disabled = current === leaves.length - 1;
  // Prevent keyboard focus from entering a neighbouring offscreen original.
  leaves.forEach((leaf, index) => { leaf.inert = index !== current; });
  syncPaper();
}
function syncPaper() {
  document.documentElement.style.setProperty('--paper-offset', `${leaves[current]?.scrollTop || 0}px`);
}
function show(index: number) {
  current = Math.max(0, Math.min(index, leaves.length - 1));
  rail.scrollTo({ left: current * rail.clientWidth, top: 0, behavior: 'instant' });
  sync();
}
function gestureLock() {
  const selection = getSelection();
  const locked = (visualViewport?.scale || 1) > 1.02 || Boolean(selection && !selection.isCollapsed);
  // Lock only horizontal switching; native vertical reading and zoom stay available.
  rail.style.overflowX = locked ? 'hidden' : '';
}
function render() {
  rail.replaceChildren(); leaves = [];
  rail.dataset.section = section;
  readings[section].pages.forEach((original, source) => {
    const leaf = document.createElement('section');
    leaf.className = 'mobile-leaf'; leaf.tabIndex = 0;
    leaf.setAttribute('aria-label', `${readings[section].title}原件${source + 1}`);
    const page = document.createElement('article');
    page.className = 'mobile-page'; page.dataset.kind = section;
    page.dataset.source = String(source); page.dataset.original = original.id;
    page.dataset.quiet = String(Boolean(original.quiet));
    const heading = document.createElement('header'); heading.className = 'page-heading';
    const date = document.createElement('span'); date.textContent = original.date || readings[section].title;
    const identity = document.createElement('span'); identity.textContent = `原件 ${source + 1}`;
    heading.append(date, identity); page.append(heading);
    if (original.title) {
      const title = document.createElement('h1'); title.className = 'page-title';
      title.textContent = original.title; page.append(title);
    }
    const copy = document.createElement('div'); copy.className = 'page-copy';
    for (const paragraph of original.paragraphs) {
      const p = document.createElement('p'); p.dataset.block = paragraph.id;
      p.textContent = paragraph.text; copy.append(p);
    }
    const bottom = document.createElement('footer'); bottom.className = 'page-bottom';
    bottom.textContent = String(source + 1).padStart(2, '0');
    page.append(copy, bottom); leaf.append(page); rail.append(leaf); leaves.push(leaf);
    leaf.scrollTop = positions[section].offsets[source] || 0;
    leaf.addEventListener('scroll', () => { if (source === current) syncPaper(); }, { passive: true });
  });
  document.querySelector('[data-section-title]')!.textContent = readings[section].title;
  menu.querySelectorAll<HTMLButtonElement>('[data-section]').forEach(button => {
    button.setAttribute('aria-current', button.dataset.section === section ? 'page' : 'false');
  });
  const url = new URL(location.href); url.searchParams.set('section', section);
  history.replaceState(null, '', url);
  show(positions[section].current); gestureLock();
  document.documentElement.dataset.mobileReady = 'true';
}
previous.addEventListener('click', () => show(current - 1));
next.addEventListener('click', () => show(current + 1));
document.querySelector('[data-menu-open]')!.addEventListener('click', () => menu.showModal());
document.querySelector('[data-menu-close]')!.addEventListener('click', () => menu.close());
menu.querySelectorAll<HTMLButtonElement>('[data-section]').forEach(button => button.addEventListener('click', () => {
  positions[section] = { current, offsets: leaves.map(leaf => leaf.scrollTop) };
  section = button.dataset.section as Section; menu.close(); render();
}));
document.querySelector('[data-scan-open]')!.addEventListener('click', () => {
  menu.close(); scan.querySelector('img')!.src = readings[section].reference; scan.showModal();
});
document.querySelector('[data-scan-close]')!.addEventListener('click', () => scan.close());
rail.addEventListener('scroll', () => {
  clearTimeout(timer); timer = setTimeout(() => {
    current = Math.max(0, Math.min(Math.round(rail.scrollLeft / rail.clientWidth), leaves.length - 1));
    sync();
  }, 100);
}, { passive: true });
document.addEventListener('selectionchange', gestureLock);
visualViewport?.addEventListener('resize', gestureLock);
window.addEventListener('resize', () => {
  if ((visualViewport?.scale || 1) > 1.02 || lastWidth === innerWidth) return;
  lastWidth = innerWidth;
  // Reflow existing originals without rebuilding paragraphs or changing identity.
  show(current);
});
Object.assign(window, { __mobileStudy: { inspect: () => ({
  section, current,
  pages: leaves.map(leaf => {
    const page = leaf.querySelector<HTMLElement>('.mobile-page')!;
    return {
      source: page.dataset.source, original: page.dataset.original,
      width: page.offsetWidth, height: page.offsetHeight,
      viewportHeight: leaf.clientHeight, scrollTop: leaf.scrollTop,
      text: page.querySelector('.page-copy')!.textContent,
      overflow: page.scrollWidth > page.clientWidth,
    };
  }),
}) } });
document.fonts.ready.then(render);
