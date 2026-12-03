import type { APIRoute } from 'astro';
import { readingCatalog } from '../../../../../content/reading/repository';
import { exportEntry, languages } from '../../../../../lib/reading/index';
export const getStaticPaths = () => readingCatalog.entries.flatMap(entry => languages.map(language => ({
  params: { id: entry.id, language }, props: { text: exportEntry(readingCatalog, entry.id, language) },
})));
export const GET: APIRoute = ({ props }) => new Response(props.text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
