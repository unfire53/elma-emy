import type { APIRoute } from 'astro';
import { readingCatalog } from '../../../../content/reading/repository';
export const getStaticPaths = () => readingCatalog.entries.map(entry => ({ params: { id: entry.id }, props: { entry } }));
export const GET: APIRoute = ({ props }) => new Response(JSON.stringify({ schemaVersion: 1, entry: props.entry }), {
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
});
