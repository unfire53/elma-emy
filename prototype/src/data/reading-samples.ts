// Presentation adapter for the existing six-sample reader. All canonical text,
// provenance, identities and original boundaries come from the content core.
import { readingCatalog } from '../content/reading/repository';
import { getOriginalBlocks, languages, type Language, type Section, type TextSpan } from '../lib/reading/index';

export type SampleLanguage = Language;
export type SampleSection = Section;
export type SampleBlock = TextSpan;
export interface SampleOriginal {
  id: string; entryId: string; section: SampleSection; label: string; date: string | null;
  pageNumber: string; side: 'left' | 'right'; spread: string; scan: string;
  quiet: boolean; blank: boolean; faded: boolean;
  languages: Record<SampleLanguage, SampleBlock[]>;
}
export interface SampleEntry {
  id: string; section: SampleSection; label: string; order: number; originalIds: string[];
  credits: Record<SampleLanguage, string>; sources: { label: string; url: string }[];
  notes: Record<SampleLanguage, string[]>; revisions: Record<SampleLanguage, string>;
}
export interface SampleCollection { entries: SampleEntry[]; originals: SampleOriginal[] }
export const sampleCollection: SampleCollection = { entries: [], originals: [] };
for (const entry of readingCatalog.entries.filter(entry => entry.originalMapping === 'verified')) {
  sampleCollection.entries.push({
    id: entry.id, section: entry.section, label: entry.label, order: entry.order,
    originalIds: [...entry.originalIds], sources: [...entry.sources],
    credits: Object.fromEntries(languages.map(language => [language, entry.documents[language].credit])) as Record<Language, string>,
    notes: Object.fromEntries(languages.map(language => [language, [...entry.documents[language].notes]])) as Record<Language, string[]>,
    revisions: Object.fromEntries(languages.map(language => [language, entry.documents[language].revision])) as Record<Language, string>,
  });
}
for (const original of readingCatalog.originals) {
  const { ranges: _ranges, scanId, ...identity } = original;
  sampleCollection.originals.push({ ...identity, scan: `/assets/reading-samples/${scanId}.webp`,
    languages: Object.fromEntries(languages.map(language => [language, getOriginalBlocks(readingCatalog, original.id, language)])) as Record<Language, TextSpan[]>,
  });
}
