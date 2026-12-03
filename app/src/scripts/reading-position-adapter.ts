// DOM geometry belongs to the renderer adapter; stored progress is a source anchor.
import { fingerprint, type SourceAnchor, type StoragePort } from '../lib/reading/index';
import type { SampleLanguage, SampleOriginal } from '../data/reading-samples';

export const browserStorage: StoragePort = {
  getItem(key) { try { return localStorage.getItem(key); } catch { return null; } },
  setItem(key, value) { try { localStorage.setItem(key, value); } catch { /* In-memory progress still works. */ } },
};
export function layoutSignature(article: HTMLElement): string {
  const copy = article.querySelector<HTMLElement>('[data-sample-copy]')!;
  const probe = document.createElement('p'), tail = document.createElement('p');
  const metric = document.createElement('span');
  metric.textContent = '漢字かなabc WMWM iii 0123456789';
  metric.style.cssText = 'position:absolute;display:inline-block;width:max-content;white-space:pre;font:inherit;';
  probe.append(metric);
  // Always measure a non-final paragraph. Otherwise :last-child margins would
  // change the signature merely because a fragment has one or several blocks.
  copy.append(probe, tail);
  const nodes = [article, copy, probe];
  const properties = ['width', 'height', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'font-family', 'font-size', 'font-weight',
    'font-style', 'line-height', 'letter-spacing', 'word-spacing', 'white-space', 'margin-top', 'margin-bottom', 'text-indent'];
  // Text/copy height varies per fragment; only the paper's height defines capacity.
  const signature = fingerprint(JSON.stringify([metric.offsetWidth, metric.offsetHeight, nodes.map((node, index) => {
    const style = getComputedStyle(node);
    return properties.filter(property => (index === 0 || (property !== 'height' && property !== 'width'))
      && !(article.classList.contains('mobile-page') && property === 'height')).map(property => style.getPropertyValue(property));
  })]));
  probe.remove(); tail.remove(); return signature;
}
export function captureSourceAnchor(article: HTMLElement, original: SampleOriginal, language: SampleLanguage, top = 0, visible = true): SourceAnchor {
  const paragraphs = [...article.querySelectorAll<HTMLElement>('[data-block]')];
  const textRects = (p: HTMLElement) => {
    const range = document.createRange(); range.selectNodeContents(p); return [...range.getClientRects()];
  };
  const paragraph = visible ? paragraphs.find(p => textRects(p).some(rect => rect.bottom > top && rect.top < innerHeight)) || paragraphs.at(-1) : paragraphs[0];
  if (!paragraph) return { entryId: original.entryId, language, originalId: original.id, blockId: null, offset: 0 };
  let offset = 0;
  if (visible && paragraph.firstChild?.nodeType === Node.TEXT_NODE) {
    // Range geometry follows the same native canvas projection as selection.
    // Paragraph boxes include leading/blank margins, so measure characters.
    const text = paragraph.firstChild, range = document.createRange();
    let lo = 0, hi = text.textContent!.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2); range.setStart(text, mid); range.setEnd(text, Math.min(mid + 1, text.textContent!.length));
      if (range.getBoundingClientRect().bottom > top) hi = mid; else lo = mid + 1;
    }
    offset = lo;
  }
  return { entryId: original.entryId, language, originalId: original.id, blockId: paragraph.dataset.block!,
    offset: Number(paragraph.dataset.start) - Number(paragraph.dataset.blockStart) + offset };
}
export function restoreSourceAnchor(article: HTMLElement, anchor: SourceAnchor, top: number, scroller?: HTMLElement): boolean {
  const paragraph = [...article.querySelectorAll<HTMLElement>('[data-block]')].find(p => {
    const absolute = Number(p.dataset.blockStart) + anchor.offset;
    return p.dataset.block === anchor.blockId && absolute >= Number(p.dataset.start) && absolute <= Number(p.dataset.end);
  });
  if (!paragraph?.firstChild) return false;
  const offset = Math.max(0, Math.min(paragraph.textContent!.length, Number(paragraph.dataset.blockStart) + anchor.offset - Number(paragraph.dataset.start)));
  const range = document.createRange(); range.setStart(paragraph.firstChild, offset); range.setEnd(paragraph.firstChild, Math.min(offset + 1, paragraph.textContent!.length));
  const delta = range.getBoundingClientRect().top - top;
  if (scroller) scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + delta), behavior: 'instant' });
  else window.scrollTo({ top: Math.max(0, scrollY + delta), behavior: 'instant' });
  return true;
}
export function watchReadingLayout(articles: readonly HTMLElement[], changed: () => void) {
  let pending = false;
  const schedule = () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; changed(); }); };
  const mutations = new MutationObserver(schedule);
  for (const node of [document.documentElement, document.body, ...articles]) mutations.observe(node, { attributes: true, attributeFilter: ['style', 'class'] });
  mutations.observe(document.head, { childList: true, subtree: true, characterData: true });
  const resize = new ResizeObserver(schedule); articles.forEach(article => resize.observe(article));
  document.fonts.addEventListener('loadingdone', schedule);
  document.head.addEventListener('load', schedule, true);
  window.addEventListener('reading-layout-change', schedule);
  return () => { mutations.disconnect(); resize.disconnect(); document.fonts.removeEventListener('loadingdone', schedule);
    document.head.removeEventListener('load', schedule, true); window.removeEventListener('reading-layout-change', schedule); };
}
