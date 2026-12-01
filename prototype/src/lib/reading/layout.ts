import type { Language, SourceAnchor, TextSpan } from './model.ts';

export class LayoutCapacityError extends Error {
  constructor() { super('The supplied layout cannot fit one text grapheme; increase its usable area.'); this.name = 'LayoutCapacityError'; }
}
/** The caller supplies measurement. The core knows nothing about pixels/fonts. */
export function paginateBlocks<T extends TextSpan>(blocks: readonly T[], language: Language, fits: (candidate: readonly T[]) => boolean): T[][] {
  const pages: T[][] = []; let page: T[] = [];
  const segmenter = new Intl.Segmenter(language, { granularity: 'grapheme' });
  for (const block of blocks) {
    let rest = { ...block };
    while (rest.text) {
      if (fits([...page, rest])) { page.push(rest); break; }
      const points = Array.from(segmenter.segment(rest.text), part => part.segment);
      let lo = 0, hi = points.length;
      while (lo < hi) {
        const middle = Math.ceil((lo + hi) / 2), text = points.slice(0, middle).join('');
        if (fits([...page, { ...rest, text, end: rest.start + text.length }])) lo = middle; else hi = middle - 1;
      }
      if (!lo) {
        if (!page.length) throw new LayoutCapacityError();
        pages.push(page); page = []; continue;
      }
      let text = points.slice(0, lo).join('');
      const breaks = [...text.matchAll(language === 'en' ? /\s+/g : /[。！？\n]/g)];
      const preferred = breaks.at(-1);
      if (preferred && preferred.index! > text.length * .55) text = text.slice(0, preferred.index! + preferred[0].length);
      const end = rest.start + text.length;
      page.push({ ...rest, text, end }); pages.push(page); page = [];
      rest = { ...rest, text: rest.text.slice(text.length), start: end };
    }
  }
  if (page.length || !pages.length) pages.push(page);
  assertPagination(blocks, pages);
  return pages;
}
/** Refuse truncated, duplicated, mutated or reordered layout output. */
export function assertPagination<T extends TextSpan>(source: readonly T[], pages: readonly (readonly T[])[]): void {
  const fragments = pages.flat(); let cursor = 0;
  for (const block of source) {
    if (!block.text) continue;
    let position = block.start;
    while (position < block.end) {
      const fragment = fragments[cursor++];
      if (!fragment || fragment.id !== block.id || fragment.start !== position || fragment.end <= position || fragment.end > block.end
        || fragment.sourceStart !== block.sourceStart || fragment.text !== block.text.slice(position - block.start, fragment.end - block.start)) {
        throw new Error(`Layout lost, changed or reordered source text: ${block.id} at ${position}`);
      }
      position = fragment.end;
    }
  }
  if (cursor !== fragments.length) throw new Error('Layout contains additional or duplicated text');
}
export interface LayoutOriginal { readonly id: string; readonly spread: string; readonly side: 'left' | 'right' }
export interface ReadingPiece<T extends LayoutOriginal> { original: T; blocks: TextSpan[]; part: number; parts: number }
export interface ReadingFrame<T extends LayoutOriginal> { pieces: (ReadingPiece<T> | null)[]; spread: string; part: number; parts: number }
export function composeFrames<T extends LayoutOriginal>(originals: readonly T[], paginate: (original: T) => TextSpan[][], sides: 1 | 2): ReadingFrame<T>[] {
  const frames: ReadingFrame<T>[] = [], groups = new Map<string, T[]>();
  for (const original of originals) groups.set(original.spread, [...(groups.get(original.spread) || []), original]);
  for (const [spread, sources] of groups) {
    if (sources.length > sides || new Set(sources.map(source => source.side)).size !== sources.length) throw new Error(`Conflicting original sides: ${spread}`);
    const ordered = sides === 1 ? sources : [...sources].sort((a, b) => Number(a.side === 'right') - Number(b.side === 'right'));
    const pages = ordered.map(original => paginate(original));
    if (pages.some(pages => !pages.length)) throw new Error(`A blank original must still yield one empty page: ${spread}`);
    const parts = pages.reduce((sum, pages) => sum + pages.length, 0) - pages.length + 1;
    for (let part = 0; part < parts; part++) {
      const pieces: (ReadingPiece<T> | null)[] = Array.from({ length: sides }, () => null);
      ordered.forEach((original, index) => {
        const sourcePart = index === 0 ? part : part - (pages[0].length - 1);
        pieces[sides === 1 || original.side === 'left' ? 0 : 1] = { original, blocks: pages[index][sourcePart] || [], part: sourcePart, parts: pages[index].length };
      });
      frames.push({ pieces, spread, part, parts });
    }
  }
  return frames;
}
export function locateFrame<T extends LayoutOriginal>(frames: readonly ReadingFrame<T>[], anchor: SourceAnchor): { frame: number; side: number } | null {
  let originalFallback: { frame: number; side: number } | null = null;
  let boundaryFallback: { frame: number; side: number } | null = null;
  for (let frame = 0; frame < frames.length; frame++) for (let side = 0; side < frames[frame].pieces.length; side++) {
    const piece = frames[frame].pieces[side];
    if (!piece || piece.part < 0 || piece.part >= piece.parts) continue;
    if (piece.original.id === anchor.originalId && !originalFallback) originalFallback = { frame, side };
    for (const block of piece.blocks) {
      const offset = block.sourceStart + anchor.offset;
      if (block.id !== anchor.blockId) continue;
      if (offset >= block.start && offset < block.end) return { frame, side };
      if (offset === block.end) boundaryFallback = { frame, side };
    }
  }
  return boundaryFallback || originalFallback;
}
