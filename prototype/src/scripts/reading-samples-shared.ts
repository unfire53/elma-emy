import type { SampleBlock, SampleCollection, SampleEntry, SampleLanguage, SampleOriginal, SampleSection } from '../data/reading-samples';
export type { SampleBlock, SampleCollection, SampleEntry, SampleLanguage, SampleOriginal, SampleSection };
export const collection = JSON.parse(document.querySelector('#sample-content')!.textContent!) as SampleCollection;
export const menu = document.querySelector<HTMLDialogElement>('.sample-menu')!;
export const scan = document.querySelector<HTMLDialogElement>('.sample-scan')!;
export const languageControl = document.querySelector<HTMLSelectElement>('[data-sample-language]')!;
export interface SamplePosition { leaf: string; language: SampleLanguage; part: number; view: 'overview' | 'reading'; side: number; scroll: number; layoutSignature?: string }
export function readSaved<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || 'null') as T | null; } catch { return null; }
}
export function saveValue(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Reading also works without storage. */ }
}
export function languageFrom(value: unknown): SampleLanguage { return value === 'ja' || value === 'en' ? value : 'zh-CN'; }
export function createParagraph(block: SampleBlock, faded = false) {
  const p = document.createElement('p');
  p.textContent = block.text; p.dataset.block = block.id;
  p.dataset.start = String(block.start); p.dataset.end = String(block.end);
  p.dataset.blockStart = String(block.sourceStart);
  if (faded) p.classList.add('sample-fade');
  return p;
}
export function fillCopy(copy: HTMLElement, blocks: SampleBlock[], faded: boolean) {
  copy.replaceChildren(...blocks.map((block, index) => createParagraph(block, faded && index === blocks.length - 1)));
}
export function setPaper(article: HTMLElement, original: SampleOriginal, language: SampleLanguage, blocks: SampleBlock[], footer: string) {
  article.lang = language;
  article.dataset.original = original.id; article.dataset.entry = original.entryId;
  article.setAttribute('aria-label', `${original.label} · 原件 ${original.pageNumber}`);
  article.classList.toggle('diary-quiet', original.quiet);
  article.querySelector('[data-sample-heading]')!.textContent = original.section === 'letters' ? original.date : original.label;
  const number = article.querySelector('[data-sample-page-number]'); if (number) number.textContent = original.pageNumber;
  fillCopy(article.querySelector<HTMLElement>('[data-sample-copy]')!, blocks, original.faded);
  article.querySelector('[data-sample-paper-footer]')!.textContent = footer;
}
export function connectMenu(options: {
  section: SampleSection; current: () => SampleOriginal; language: () => SampleLanguage;
  navigate: (entry: SampleEntry) => void; changeLanguage: (language: SampleLanguage) => void;
}) {
  const directory = document.querySelector('[data-sample-directory]')!;
  const entries = collection.entries.filter(entry => entry.section === options.section);
  for (const entry of entries) {
    const button = document.createElement('button'); button.textContent = entry.label;
    button.dataset.sampleEntry = entry.id;
    button.addEventListener('click', () => { menu.close(); options.navigate(entry); });
    directory.append(button);
  }
  document.querySelector('[data-sample-menu-open]')!.addEventListener('click', () => menu.showModal());
  document.querySelector('[data-sample-menu-close]')!.addEventListener('click', () => menu.close());
  languageControl.addEventListener('change', () => {
    menu.close(); options.changeLanguage(languageFrom(languageControl.value));
  });
  document.querySelectorAll('[data-sample-scan-open]').forEach(button => button.addEventListener('click', () => {
    const original = options.current(); menu.close();
    const image = scan.querySelector('img')!;
    image.src = original.scan;
    image.alt = `${original.label}，原件 ${original.pageNumber} 对应的官方扫描`;
    scan.querySelector('[data-sample-scan-caption]')!.textContent = `${original.label} · ${original.section === 'elma' ? `原件 ${original.pageNumber}，${original.side === 'left' ? '左' : '右'}页` : '原稿'}。阅读版保留全文，换行按屏幕重排。`;
    scan.showModal();
  }));
  document.querySelector('[data-sample-scan-close]')!.addEventListener('click', () => scan.close());
  const zoom = document.querySelector('[data-sample-scan-zoom]')!;
  zoom.addEventListener('click', () => {
    const enlarged = scan.classList.toggle('is-zoomed'); zoom.textContent = enlarged ? '适合窗口' : '放大原图';
  });
  scan.addEventListener('close', () => { scan.classList.remove('is-zoomed'); zoom.textContent = '放大原图'; });
  for (const dialog of [menu, scan]) dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  return function syncMenu() {
    const original = options.current();
    const entry = entries.find(entry => entry.id === original.entryId)!;
    const language = options.language();
    languageControl.value = language;
    directory.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
      if (button.dataset.sampleEntry === entry.id) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const source = document.querySelector('[data-sample-source]')!;
    source.replaceChildren();
    const add = (text: string) => { const p = document.createElement('p'); p.textContent = text; source.append(p); };
    add('原作：n-buna／ヨルシカ'); add(entry.credits[language]);
    if (language === 'en') add('当前英文为校订阅读版，原译文另行存档。');
    for (const note of entry.notes[language]) add(note);
    if (original.blank) add('此页为原件中的整页留白，按原序保留。');
    for (const item of entry.sources) {
      const p = document.createElement('p'), a = document.createElement('a');
      a.textContent = item.label; a.href = item.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.append(a); source.append(p);
    }
  };
}
