import type { APIRoute } from 'astro';
import { readingCatalog } from '../../../../content/reading/repository';
import { getOriginalBlocks, languages } from '../../../../lib/reading/index';
export const getStaticPaths = () => readingCatalog.originals.map(original => ({ params: { id: original.id }, props: { original } }));
export const GET: APIRoute = ({ props }) => new Response(JSON.stringify({ schemaVersion: 1, original: props.original,
  languages: Object.fromEntries(languages.map(language => [language, getOriginalBlocks(readingCatalog, props.original.id, language)])),
}), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
