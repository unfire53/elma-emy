import { getEntry, getOriginalBlocks } from './catalog.ts';
import { languageFrom, type Language, type ReadingCatalog, type Section, type SourceAnchor } from './model.ts';

export interface ReadingState { section: Section; entryId: string; language: Language; originalId: string | null; anchor: SourceAnchor }
export type ReadingAction = { type: 'entry'; entryId: string } | { type: 'original'; originalId: string }
  | { type: 'language'; language: Language } | { type: 'seek'; anchor: SourceAnchor }
  | { type: 'next' | 'previous' };
export function anchorAtStart(catalog: ReadingCatalog, entryId: string, language: Language, originalId: string | null = null): SourceAnchor {
  const entry = getEntry(catalog, entryId);
  if (originalId && !entry.originalIds.includes(originalId)) throw new Error('Original does not belong to this entry');
  const blocks = originalId ? getOriginalBlocks(catalog, originalId, language) : entry.documents[language].blocks;
  const first = blocks[0];
  return { entryId, language, originalId, blockId: first?.id || null, offset: first ? first.start - first.sourceStart : 0 };
}
export function resolveAnchor(catalog: ReadingCatalog, anchor: SourceAnchor): SourceAnchor {
  const entry = getEntry(catalog, anchor.entryId), document = entry.documents[anchor.language];
  if (!document || !Number.isInteger(anchor.offset) || anchor.offset < 0) throw new Error('Invalid source anchor');
  if (anchor.originalId && !entry.originalIds.includes(anchor.originalId)) throw new Error('Anchor original belongs to another entry');
  if (!anchor.blockId) {
    const original = catalog.originals.find(original => original.id === anchor.originalId);
    if (original?.blank) return { ...anchor, offset: 0 };
    return anchorAtStart(catalog, entry.id, anchor.language, anchor.originalId);
  }
  const block = document.blocks.find(block => block.id === anchor.blockId);
  if (!block) throw new Error(`Unknown paragraph identity: ${anchor.blockId}`);
  let offset = Math.min(anchor.offset, block.text.length);
  // Never restore in the middle of a UTF-16 surrogate pair.
  if (offset > 0 && offset < block.text.length && /[\uDC00-\uDFFF]/.test(block.text[offset])) offset--;
  const absolute = block.start + offset;
  const original = catalog.originals.find(original => original.entryId === entry.id && !original.blank
    && original.ranges[anchor.language].start <= absolute && original.ranges[anchor.language].end > absolute)
    || catalog.originals.find(original => original.id === anchor.originalId);
  return { ...anchor, offset, originalId: original?.id || null };
}
export function createReadingState(catalog: ReadingCatalog, section: Section, language: Language = 'zh-CN'): ReadingState {
  const entry = catalog.entries.find(entry => entry.section === section);
  if (!entry) throw new Error(`Empty collection: ${section}`);
  const originalId = entry.originalIds[0] || null;
  return { section, entryId: entry.id, language, originalId, anchor: anchorAtStart(catalog, entry.id, language, originalId) };
}
export function reduceReadingState(catalog: ReadingCatalog, state: ReadingState, action: ReadingAction): ReadingState {
  let entryId = state.entryId, language = state.language, originalId = state.originalId;
  if (action.type === 'seek') {
    const anchor = resolveAnchor(catalog, action.anchor), entry = getEntry(catalog, anchor.entryId);
    return { section: entry.section, entryId: entry.id, language: anchor.language, originalId: anchor.originalId, anchor };
  }
  if (action.type === 'entry') { entryId = action.entryId; originalId = getEntry(catalog, entryId).originalIds[0] || null; }
  if (action.type === 'original') {
    const original = catalog.originals.find(original => original.id === action.originalId);
    if (!original) throw new Error(`Unknown original: ${action.originalId}`);
    entryId = original.entryId; originalId = original.id;
  }
  if (action.type === 'language') language = languageFrom(action.language);
  if (action.type === 'next' || action.type === 'previous') {
    const entry = getEntry(catalog, entryId), direction = action.type === 'next' ? 1 : -1;
    const index = originalId ? entry.originalIds.indexOf(originalId) : -1;
    if (originalId && entry.originalIds[index + direction]) originalId = entry.originalIds[index + direction];
    else {
      const entries = catalog.entries.filter(entry => entry.section === state.section), next = entries[entries.findIndex(entry => entry.id === entryId) + direction];
      if (!next) return state;
      entryId = next.id; originalId = direction > 0 ? next.originalIds[0] || null : next.originalIds.at(-1) || null;
    }
  }
  const entry = getEntry(catalog, entryId), anchor = anchorAtStart(catalog, entryId, language, originalId);
  return { section: entry.section, entryId, language, originalId, anchor };
}
