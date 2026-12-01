import { languageFrom, languages, type Language, type SourceAnchor } from './model.ts';

export interface ReadingBookmark {
  readonly schemaVersion: 2;
  readonly anchor: SourceAnchor;
  readonly documentRevision: string;
}
export interface StoragePort { getItem(key: string): string | null; setItem(key: string, value: string): void }
interface ProgressData { schemaVersion: 2; last: ReadingBookmark | null; positions: Record<string, ReadingBookmark> }
const positionKey = (entry: string, language: Language, original?: string | null) => `${entry}|${language}${original ? `|${original}` : ''}`;
export function parseBookmark(value: unknown): ReadingBookmark | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<ReadingBookmark>, a = v.anchor;
  if (v.schemaVersion !== 2 || !a || typeof a.entryId !== 'string' || !a.entryId || !languages.includes(a.language) || typeof v.documentRevision !== 'string'
    || !Number.isInteger(a.offset) || a.offset < 0 || (a.blockId !== null && typeof a.blockId !== 'string')
    || (a.originalId !== null && typeof a.originalId !== 'string')) return null;
  return { schemaVersion: 2, documentRevision: v.documentRevision,
    anchor: { entryId: a.entryId, language: languageFrom(a.language), originalId: a.originalId, blockId: a.blockId, offset: a.offset } };
}
/** A storage port may be localStorage, memory, a file or a future service. */
export function createProgressStore(storage: StoragePort, key: string) {
  let data: ProgressData = { schemaVersion: 2, last: null, positions: {} };
  try {
    const raw = JSON.parse(storage.getItem(key) || 'null');
    if (raw?.schemaVersion === 2 && raw.positions && typeof raw.positions === 'object') {
      data.last = parseBookmark(raw.last);
      for (const [key, value] of Object.entries(raw.positions)) {
        const bookmark = parseBookmark(value);
        if (bookmark && (key === positionKey(bookmark.anchor.entryId, bookmark.anchor.language)
          || key === positionKey(bookmark.anchor.entryId, bookmark.anchor.language, bookmark.anchor.originalId))) data.positions[key] = bookmark;
      }
    }
  } catch { /* Bad/missing storage must not block reading. */ }
  return {
    last: () => data.last,
    get: (entryId: string, language: Language, original?: string | null) => data.positions[positionKey(entryId, language, original)] || null,
    save(bookmark: ReadingBookmark) {
      const valid = parseBookmark(bookmark); if (!valid) throw new Error('Invalid semantic reading bookmark');
      data.positions[positionKey(valid.anchor.entryId, valid.anchor.language)] = valid; data.last = valid;
      if (valid.anchor.originalId) data.positions[positionKey(valid.anchor.entryId, valid.anchor.language, valid.anchor.originalId)] = valid;
      try { storage.setItem(key, JSON.stringify(data)); } catch { /* Keep session progress in memory when persistence is unavailable. */ }
    },
  };
}
