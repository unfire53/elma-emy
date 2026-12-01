// This package has no browser, CSS, Three, font, or paper dependency.
export const languages = ['zh-CN', 'ja', 'en'] as const;
export type Language = typeof languages[number];
export type Section = 'letters' | 'elma';
export interface TextSpan {
  readonly id: string;
  readonly text: string;
  /** UTF-16 positions in the canonical entry text; end is exclusive. */
  readonly start: number;
  readonly end: number;
  /** Start of the unsplit canonical paragraph, including on continuation spans. */
  readonly sourceStart: number;
}
export interface SourceBody {
  paragraphs?: string[]; text?: string; translator?: string; translatorCredits?: string[];
  editor?: string; supplementaryTranslator?: string; edition?: string; sourceUrl?: string;
  source?: { sourceUrl: string; credits?: string[]; [key: string]: unknown };
  sourceNotes?: string[]; sourceCaptions?: string[];
  notes?: { note: string }[]; issues?: { note: string }[]; editorialNotes?: { note: string }[];
  [key: string]: unknown;
}
export interface SourceEntry {
  id: string; order: number; date: string | null; label?: string; kind?: string; sourceUrl?: string;
  zhCN: SourceBody; ja: SourceBody; en: SourceBody; [key: string]: unknown;
}
export interface TextDocument {
  readonly language: Language;
  readonly revision: string;
  readonly text: string;
  readonly blocks: readonly TextSpan[];
  readonly credit: string;
  readonly notes: readonly string[];
  readonly captions: readonly string[];
  readonly metadata: Readonly<Record<string, unknown>>;
}
export interface ReadingEntry {
  readonly id: string; readonly section: Section; readonly order: number;
  readonly kind: string; readonly label: string; readonly date: string | null;
  readonly documents: Readonly<Record<Language, TextDocument>>;
  readonly originalIds: readonly string[];
  readonly originalMapping: 'verified' | 'pending';
  readonly sources: readonly { label: string; url: string }[];
  readonly metadata: Readonly<Record<string, unknown>>;
}
export interface OriginalPage {
  readonly id: string; readonly entryId: string; readonly section: Section;
  readonly label: string; readonly date: string | null; readonly pageNumber: string;
  readonly side: 'left' | 'right'; readonly spread: string; readonly scanId: string;
  readonly quiet: boolean; readonly blank: boolean; readonly faded: boolean;
  readonly ranges: Readonly<Record<Language, { start: number; end: number }>>;
}
export interface ReadingCatalog {
  readonly schemaVersion: 1;
  readonly revision: string;
  readonly entries: readonly ReadingEntry[];
  readonly originals: readonly OriginalPage[];
}
export interface OriginalPagePlan {
  id: string; page: string; side: 'left' | 'right'; scan: string; quiet?: boolean; blank?: boolean; faded?: boolean;
  before?: Record<Language, string>;
}
export interface IdentityRecord { revision: string; blocks: { id: string; fingerprint: string }[] }
export type IdentityRegistry = Record<string, Record<Language, IdentityRecord>>;
export interface SourceAnchor {
  readonly entryId: string; readonly language: Language; readonly originalId: string | null;
  readonly blockId: string | null;
  /** UTF-16 offset within the canonical paragraph, independent of any layout. */
  readonly offset: number;
}
export function languageFrom(value: unknown): Language { return value === 'ja' || value === 'en' ? value : 'zh-CN'; }
export function fingerprint(text: string): string {
  // A deterministic change detector, not an authenticity/security hash.
  let a = 2166136261, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 16777619); b = Math.imul(b ^ text.charCodeAt(i), 2246822519); }
  return `text-v1-${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value); for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
