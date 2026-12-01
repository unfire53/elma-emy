// Build-time source adapter. Only this layer knows where research files live.
import letters from '../../../../content-research/moonlight/letters.trilingual.json';
import elma from '../../../../content-research/elma/prose.trilingual.json';
import identities from './block-identities.json';
import { originalMappings } from './original-mappings.ts';
import { createCatalog, type IdentityRegistry, type SourceEntry } from '../../lib/reading/index.ts';

export const readingCatalog = createCatalog({
  sources: [{ section: 'letters', entries: letters.letters as SourceEntry[] }, { section: 'elma', entries: elma.entries as SourceEntry[] }],
  identities: identities as IdentityRegistry, mappings: originalMappings,
  labels: { '08-31-opening': '8/31 · 开篇信', '08-31-closing': '8/31 · 收尾信', '06-26': '6/26 · 维斯比' },
});
export function catalogIndex() {
  return { schemaVersion: readingCatalog.schemaVersion, revision: readingCatalog.revision,
    entryCount: readingCatalog.entries.length, documentCount: readingCatalog.entries.length * 3,
    verifiedOriginalEntryCount: readingCatalog.entries.filter(entry => entry.originalMapping === 'verified').length,
    entries: readingCatalog.entries.map(({ documents, metadata: _metadata, ...entry }) => ({ ...entry,
      revisions: Object.fromEntries(Object.entries(documents).map(([language, document]) => [language, document.revision])),
      url: `/api/reading/entries/${encodeURIComponent(entry.id)}.json`,
    })),
  };
}
