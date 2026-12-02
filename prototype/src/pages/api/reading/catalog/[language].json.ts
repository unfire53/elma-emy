import { readingCatalog } from '../../../../content/reading/repository';
import type { Language } from '../../../../lib/reading';

export function getStaticPaths() {
  return ['zh-CN', 'ja', 'en'].map(language => ({ params: { language } }));
}

export function GET({ params }: { params: { language: Language } }) {
  const entries = readingCatalog.entries.map(entry => ({
    ...entry, documents: { [params.language]: entry.documents[params.language] },
  }));
  const originals = readingCatalog.originals.map(original => ({
    ...original, ranges: { [params.language]: original.ranges[params.language] },
  }));
  return Response.json({ ...readingCatalog, entries, originals });
}
